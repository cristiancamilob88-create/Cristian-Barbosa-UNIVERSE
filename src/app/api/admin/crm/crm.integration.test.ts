import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeTestPool, getTestPool } from "@/server/db/testHelpers.integration";
import { createSessionToken, ADMIN_SESSION_COOKIE } from "@/server/auth/session";
import { buildImportPlan } from "@/server/crm/importPlan";
import { applyImportPlan } from "@/server/crm/importApply";
import { GET as whatsNext } from "./whats-next/route";
import { GET as listContacts, POST as createContact } from "./contacts/route";
import { GET as getContact, PATCH as patchContact } from "./contacts/[id]/route";
import { POST as addEvent } from "./contacts/[id]/events/route";

// CRM · Presentaciones — the access rules and the import's idempotency,
// against a real (disposable) Postgres with migration 0021. Fictional
// data only.

const SECRET = "crm-test-secret-" + "x".repeat(24);
const ORIGIN = "https://cristianbarbosa.test";

function request(path: string, init: { method?: string; body?: unknown; token?: string | null; origin?: string | null } = {}) {
  const headers: Record<string, string> = {};
  if (init.token) headers.cookie = `${ADMIN_SESSION_COOKIE}=${init.token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.origin !== null && init.method && init.method !== "GET") headers.origin = init.origin ?? ORIGIN;
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function seedContact(): Promise<string> {
  const { rows } = await getTestPool().query<{ id: string }>(
    `insert into crm_contact (external_key, entity_name, city, status, next_action, next_action_date)
     values ('test|alcaldia prueba', 'Alcaldía de Prueba', 'Envigado', 'enviado', 'Llamar', current_date - 2) returning id`,
  );
  return rows[0].id;
}

describe("CRM · Presentaciones API", () => {
  const originalSecret = process.env.ADMIN_SESSION_SECRET;
  let admin: string;

  beforeEach(async () => {
    process.env.ADMIN_SESSION_SECRET = SECRET;
    admin = createSessionToken(SECRET);
    await getTestPool().query("truncate table crm_event, crm_contact cascade");
  });
  afterEach(() => {
    if (originalSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = originalSecret;
  });
  afterAll(closeTestPool);

  it("refuses every read and write without the admin session", async () => {
    const id = await seedContact();
    expect((await whatsNext(request("/api/admin/crm/whats-next"))).status).toBe(401);
    expect((await listContacts(request("/api/admin/crm/contacts"))).status).toBe(401);
    expect((await getContact(request(`/api/admin/crm/contacts/${id}`), params(id))).status).toBe(401);
    expect((await patchContact(request(`/api/admin/crm/contacts/${id}`, { method: "PATCH", body: { status: "descartado" } }), params(id))).status).toBe(401);
    expect((await addEvent(request(`/api/admin/crm/contacts/${id}/events`, { method: "POST", body: { kind: "nota", occurredOn: "2026-12-01" } }), params(id))).status).toBe(401);
    expect((await createContact(request("/api/admin/crm/contacts", { method: "POST", body: { entityName: "X" } }))).status).toBe(401);

    // A forged or expired cookie is no better than none.
    const expired = createSessionToken(SECRET, Date.now() - 13 * 60 * 60 * 1000);
    expect((await listContacts(request("/api/admin/crm/contacts", { token: expired }))).status).toBe(401);
    expect((await listContacts(request("/api/admin/crm/contacts", { token: createSessionToken("otro-secreto-" + "y".repeat(30)) }))).status).toBe(401);

    const { rows } = await getTestPool().query("select status from crm_contact where id = $1", [id]);
    expect(rows[0].status).toBe("enviado"); // nothing was written
  });

  it("fails closed (503) when the admin secret isn't configured", async () => {
    delete process.env.ADMIN_SESSION_SECRET;
    expect((await listContacts(request("/api/admin/crm/contacts", { token: admin }))).status).toBe(503);
  });

  it("blocks a write sent from another site, even with the admin cookie", async () => {
    const id = await seedContact();
    const forged = request(`/api/admin/crm/contacts/${id}`, { method: "PATCH", body: { status: "descartado" }, token: admin, origin: "https://evil.example" });
    expect((await patchContact(forged, params(id))).status).toBe(403);
  });

  it("lets the admin read Qué sigue, filter, edit and log history", async () => {
    const id = await seedContact();

    const next = await (await whatsNext(request("/api/admin/crm/whats-next", { token: admin }))).json();
    expect(next.data.overdue.map((c: { id: string }) => c.id)).toContain(id);

    const filtered = await (await listContacts(request("/api/admin/crm/contacts?city=envigado&sector=publico", { token: admin }))).json();
    expect(filtered.data.contacts).toHaveLength(1);
    expect(filtered.data.places.cities).toEqual(["Envigado"]);

    const patched = await patchContact(
      request(`/api/admin/crm/contacts/${id}`, {
        method: "PATCH",
        token: admin,
        body: { status: "respuesta", nextAction: "Enviar cotización", nextActionDate: "2026-12-20", radicado: "CR-TEST-1" },
      }),
      params(id),
    );
    expect(patched.status).toBe(200);
    expect((await patched.json()).data).toMatchObject({ status: "respuesta", nextActionDate: "2026-12-20", radicado: "CR-TEST-1" });

    const event = await addEvent(
      request(`/api/admin/crm/contacts/${id}/events`, {
        method: "POST",
        token: admin,
        body: { kind: "rebote", occurredOn: "2026-12-02", summary: "Buzón lleno" },
      }),
      params(id),
    );
    expect(event.status).toBe(201);

    const card = await (await getContact(request(`/api/admin/crm/contacts/${id}`, { token: admin }), params(id))).json();
    expect(card.data.events.map((e: { kind: string }) => e.kind).sort()).toEqual(["cambio_estado", "rebote"]);
  });

  it("never lets a tentative date pass as a hire", async () => {
    const id = await seedContact();
    const res = await patchContact(
      request(`/api/admin/crm/contacts/${id}`, { method: "PATCH", token: admin, body: { status: "fecha_tentativa", confirmedDate: "2027-01-10" } }),
      params(id),
    );
    expect(res.status).toBe(400);
  });

  it("rejects a non-Gmail link", async () => {
    const id = await seedContact();
    const res = await patchContact(
      request(`/api/admin/crm/contacts/${id}`, { method: "PATCH", token: admin, body: { gmailUrl: "javascript:alert(1)" } }),
      params(id),
    );
    expect(res.status).toBe(400);
  });
});

describe("CRM database lockout (Supabase API roles)", () => {
  afterAll(closeTestPool);

  it("gives the anon and authenticated roles no access to the CRM tables", async () => {
    const client = await getTestPool().connect();
    try {
      for (const role of ["anon", "authenticated"]) {
        await client.query("begin");
        await client.query(`set local role ${role}`);
        await expect(client.query("select * from crm_contact")).rejects.toThrow(/permission denied/);
        await client.query("rollback");
      }
    } finally {
      client.release();
    }
  });
});

describe("CRM import", () => {
  afterAll(closeTestPool);

  it("simulates without writing, and a repeated import duplicates nothing", async () => {
    const pool = getTestPool();
    await pool.query("truncate table crm_event, crm_contact cascade");
    const G = "https://mail.google.com/mail/u/?authuser=x#all/";
    const plan = buildImportPlan({
      seguimiento: [
        ",País,Ciudad,Institución,Sector,Estado,Correo de envío,Contacto o radicado,Fecha de envío,Hilo enviado",
        `,Colombia,Sabaneta,Alcaldía de Sabaneta,Pública,Radicado,contactenos@ficticia.test,CR2026069235,06/12/2026,${G}reenvio`,
        `,Colombia,Envigado,Colegio Prueba,Privada,Enviado,colegio@ficticia.test,,06/12/2026,${G}envio2`,
      ].join("\n"),
      prospectos: "Institución,Ciudad,Estado\nAlcaldía de Girardota,Girardota,Sin enviar",
      historial: [
        ",Fecha,País,Ciudad,Movimiento,Correo,Detalle,Fuente",
        `,06/12/2026,Colombia,Sabaneta,Rebote,original@ficticia.test,Devuelto,${G}rebote`,
        `,06/12/2026,Colombia,Sabaneta,Reenvío,contactenos@ficticia.test,Mismo prospecto,${G}reenvio`,
        `,09/12/2026,Colombia,Sabaneta,Radicado,notificaciones@ficticia.test,CR2026069235,${G}radicado`,
      ].join("\n"),
    });

    const dry = await applyImportPlan(pool, plan, { dryRun: true });
    expect(dry.contacts.inserted).toBe(3);
    expect((await pool.query("select count(*)::int as n from crm_contact")).rows[0].n).toBe(0);

    const first = await applyImportPlan(pool, plan, { dryRun: false });
    const second = await applyImportPlan(pool, plan, { dryRun: false });
    expect(first.contacts).toEqual({ inserted: 3, updated: 0 });
    expect(second.contacts).toEqual({ inserted: 0, updated: 3 });
    expect(second.events.inserted).toBe(0);

    const counts = await pool.query(
      "select (select count(*)::int from crm_contact) as contacts, (select count(*)::int from crm_event) as events",
    );
    expect(counts.rows[0]).toEqual({ contacts: 3, events: plan.events.length });

    const sabaneta = await pool.query(
      `select c.radicado, array_agg(e.kind order by e.kind) as kinds
       from crm_contact c join crm_event e on e.contact_id = c.id
       where c.entity_name = 'Alcaldía de Sabaneta' group by c.id`,
    );
    expect(sabaneta.rows).toHaveLength(1);
    expect(sabaneta.rows[0]).toEqual({ radicado: "CR2026069235", kinds: ["envio", "radicado", "rebote", "reenvio"] });
  });

  it("a re-import never undoes an edit made in the panel (unless overwrite)", async () => {
    const pool = getTestPool();
    await pool.query("truncate table crm_event, crm_contact cascade");
    const plan = buildImportPlan({ seguimiento: "Institución,Ciudad,Fecha de envío,Estado\nColegio Prueba,Envigado,2026-11-05,Enviado" });
    await applyImportPlan(pool, plan, { dryRun: false });
    await pool.query("update crm_contact set status = 'respuesta', next_action = 'Enviar cotización'");

    await applyImportPlan(pool, plan, { dryRun: false });
    expect((await pool.query("select status, next_action from crm_contact")).rows[0]).toEqual({
      status: "respuesta",
      next_action: "Enviar cotización",
    });

    await applyImportPlan(pool, plan, { dryRun: false, overwrite: true });
    expect((await pool.query("select status from crm_contact")).rows[0].status).toBe("enviado");
  });
});
