import "server-only";
import type { Pool, PoolClient } from "pg";
import type {
  CrmContact,
  CrmContactCreate,
  CrmContactPatch,
  CrmEvent,
  CrmEventCreate,
  CrmEventKind,
  CrmFilters,
  CrmStatus,
  CrmWhatsNext,
} from "@/lib/crm";

/**
 * CRM · Presentaciones — every SQL statement for crm_contact/crm_event
 * (migration 0021). Called only from /api/admin/crm/* (admin session
 * required) and from the private import script. See
 * docs/CRM_PRESENTACIONES.md.
 *
 * Each function takes either a Pool or a PoolClient and fires its
 * queries one after another — never a single PoolClient shared across a
 * Promise.all (docs/ANALYTICS_ENGINE.md, "Testing").
 */

type Db = Pool | PoolClient;

const CONTACT_COLUMNS = `
  id, external_key, entity_name, sector, entity_type, person_name, person_role, email, phone,
  shipping_address, country, department, city, status, sheet_status,
  to_char(tentative_date, 'YYYY-MM-DD') as tentative_date,
  to_char(confirmed_date, 'YYYY-MM-DD') as confirmed_date,
  response_summary, radicado, gmail_url, next_action,
  to_char(next_action_date, 'YYYY-MM-DD') as next_action_date,
  notes, source_tab, updated_at`;

interface ContactRow {
  id: string;
  external_key: string;
  entity_name: string;
  sector: CrmContact["sector"];
  entity_type: string | null;
  person_name: string | null;
  person_role: string | null;
  email: string | null;
  phone: string | null;
  shipping_address: string | null;
  country: string;
  department: string | null;
  city: string | null;
  status: CrmStatus;
  sheet_status: string | null;
  tentative_date: string | null;
  confirmed_date: string | null;
  response_summary: string | null;
  radicado: string | null;
  gmail_url: string | null;
  next_action: string | null;
  next_action_date: string | null;
  notes: string | null;
  source_tab: string | null;
  updated_at: Date | string;
}

function toContact(row: ContactRow): CrmContact {
  return {
    id: row.id,
    externalKey: row.external_key,
    entityName: row.entity_name,
    sector: row.sector,
    entityType: row.entity_type,
    personName: row.person_name,
    personRole: row.person_role,
    email: row.email,
    phone: row.phone,
    shippingAddress: row.shipping_address,
    country: row.country,
    department: row.department,
    city: row.city,
    status: row.status,
    sheetStatus: row.sheet_status,
    tentativeDate: row.tentative_date,
    confirmedDate: row.confirmed_date,
    responseSummary: row.response_summary,
    radicado: row.radicado,
    gmailUrl: row.gmail_url,
    nextAction: row.next_action,
    nextActionDate: row.next_action_date,
    notes: row.notes,
    sourceTab: row.source_tab,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

interface EventRow {
  id: string;
  contact_id: string;
  kind: CrmEventKind;
  occurred_on: string;
  email: string | null;
  summary: string | null;
  gmail_url: string | null;
  radicado: string | null;
}

function toEvent(row: EventRow): CrmEvent {
  return {
    id: row.id,
    contactId: row.contact_id,
    kind: row.kind,
    occurredOn: row.occurred_on,
    email: row.email,
    summary: row.summary,
    gmailUrl: row.gmail_url,
    radicado: row.radicado,
  };
}

/** camelCase patch field → column. The only columns a patch may touch. */
const PATCH_COLUMNS: Record<keyof CrmContactPatch, string> = {
  entityName: "entity_name",
  sector: "sector",
  entityType: "entity_type",
  personName: "person_name",
  personRole: "person_role",
  email: "email",
  phone: "phone",
  shippingAddress: "shipping_address",
  country: "country",
  department: "department",
  city: "city",
  status: "status",
  tentativeDate: "tentative_date",
  confirmedDate: "confirmed_date",
  responseSummary: "response_summary",
  radicado: "radicado",
  gmailUrl: "gmail_url",
  nextAction: "next_action",
  nextActionDate: "next_action_date",
  notes: "notes",
};

// ---------------------------------------------------------------- reads

export async function listCrmContacts(db: Db, filters: CrmFilters = {}): Promise<CrmContact[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  // Each condition reads its one parameter as `$n` (possibly twice).
  const add = (sql: (n: string) => string, value: unknown) => {
    params.push(value);
    where.push(sql(`$${params.length}`));
  };
  if (filters.country) add((n) => `lower(country) = lower(${n})`, filters.country);
  if (filters.city) add((n) => `lower(city) = lower(${n})`, filters.city);
  if (filters.sector) add((n) => `sector = ${n}`, filters.sector);
  if (filters.status) add((n) => `status = ${n}`, filters.status);
  if (filters.entity) {
    const escaped = filters.entity.replace(/[\\%_]/g, "\\$&");
    add((n) => `(entity_name ilike ${n} or person_name ilike ${n})`, `%${escaped}%`);
  }
  const clause = where.join(" and ");

  const { rows } = await db.query<ContactRow>(
    `select ${CONTACT_COLUMNS} from crm_contact
     ${clause ? `where ${clause}` : ""}
     order by next_action_date asc nulls last, entity_name asc`,
    params,
  );
  return rows.map(toContact);
}

/** The distinct countries and cities, for the filter dropdowns. */
export async function listCrmPlaces(db: Db): Promise<{ countries: string[]; cities: string[] }> {
  const { rows } = await db.query<{ country: string; city: string | null }>(
    "select distinct country, city from crm_contact order by country, city",
  );
  return {
    countries: [...new Set(rows.map((r) => r.country))],
    cities: [...new Set(rows.map((r) => r.city).filter((c): c is string => Boolean(c)))].sort(),
  };
}

export async function getCrmContact(db: Db, id: string): Promise<{ contact: CrmContact; events: CrmEvent[] } | null> {
  const contact = await db.query<ContactRow>(`select ${CONTACT_COLUMNS} from crm_contact where id = $1`, [id]);
  if (!contact.rows[0]) return null;
  const events = await db.query<EventRow>(
    `select id, contact_id, kind, to_char(occurred_on, 'YYYY-MM-DD') as occurred_on, email, summary, gmail_url, radicado
     from crm_event where contact_id = $1
     -- Newest first; on the same day, the later step of a send first (radicado → reenvío → rebote → envío).
     order by occurred_on desc,
       array_position(array['envio','rebote','reenvio','respuesta','radicado'], kind) desc nulls first,
       created_at desc`,
    [id],
  );
  return { contact: toContact(contact.rows[0]), events: events.rows.map(toEvent) };
}

/**
 * "Qué sigue": what needs doing, as of `today` (a Colombia date,
 * YYYY-MM-DD). Discarded contacts never show. A tentative date is not
 * in `confirmed` — only status 'confirmado' with a confirmed date is.
 */
export async function getCrmWhatsNext(db: Db, today: string, upcomingDays = 14): Promise<CrmWhatsNext> {
  const select = (where: string, order: string, params: unknown[]) =>
    db.query<ContactRow>(`select ${CONTACT_COLUMNS} from crm_contact where ${where} order by ${order}`, params);

  const overdue = await select(
    "status <> 'descartado' and next_action_date < $1::date",
    "next_action_date asc, entity_name asc",
    [today],
  );
  const upcoming = await select(
    "status <> 'descartado' and next_action_date >= $1::date and next_action_date <= $1::date + $2::int",
    "next_action_date asc, entity_name asc",
    [today, upcomingDays],
  );
  const pendingResponses = await select("status = 'respuesta'", "next_action_date asc nulls first, entity_name asc", []);
  const drafts = await select("status = 'borrador'", "country asc, entity_name asc", []);
  const confirmed = await select(
    "status = 'confirmado' and confirmed_date >= $1::date",
    "confirmed_date asc",
    [today],
  );
  return {
    today,
    overdue: overdue.rows.map(toContact),
    upcoming: upcoming.rows.map(toContact),
    pendingResponses: pendingResponses.rows.map(toContact),
    drafts: drafts.rows.map(toContact),
    confirmed: confirmed.rows.map(toContact),
  };
}

// --------------------------------------------------------------- writes

/** A contact created in the panel ("registrar un nuevo seguimiento"). */
export async function createCrmContact(client: PoolClient, input: CrmContactCreate): Promise<CrmContact> {
  const entries = Object.entries(input).filter(([, v]) => v !== undefined) as [keyof CrmContactPatch, unknown][];
  const columns = ["external_key", "source_tab", ...entries.map(([k]) => PATCH_COLUMNS[k])];
  const values = [`manual:${crypto.randomUUID()}`, "manual", ...entries.map(([, v]) => v)];
  const { rows } = await client.query<ContactRow>(
    `insert into crm_contact (${columns.join(", ")})
     values (${values.map((_, i) => `$${i + 1}`).join(", ")})
     returning ${CONTACT_COLUMNS}`,
    values,
  );
  return toContact(rows[0]);
}

/**
 * Applies a validated patch. A status change is also written to the
 * history (`cambio_estado`), in the same transaction, so the timeline
 * shows when each contact moved. Returns null when the id doesn't exist.
 */
export async function updateCrmContact(
  client: PoolClient,
  id: string,
  patch: CrmContactPatch,
  today: string,
): Promise<CrmContact | null> {
  const before = await client.query<{ status: CrmStatus }>("select status from crm_contact where id = $1 for update", [id]);
  if (!before.rows[0]) return null;

  const entries = Object.entries(patch).filter(([, v]) => v !== undefined) as [keyof CrmContactPatch, unknown][];
  if (entries.length > 0) {
    const sets = entries.map(([k], i) => `${PATCH_COLUMNS[k]} = $${i + 2}`);
    await client.query(`update crm_contact set ${sets.join(", ")}, updated_at = now() where id = $1`, [
      id,
      ...entries.map(([, v]) => v),
    ]);
  }

  if (patch.status && patch.status !== before.rows[0].status) {
    await client.query(
      `insert into crm_event (contact_id, kind, occurred_on, summary) values ($1, 'cambio_estado', $2, $3)`,
      [id, today, `${before.rows[0].status} → ${patch.status}`],
    );
  }

  const after = await getCrmContact(client, id);
  return after?.contact ?? null;
}

export async function addCrmEvent(client: PoolClient, contactId: string, input: CrmEventCreate): Promise<CrmEvent> {
  const { rows } = await client.query<EventRow>(
    `insert into crm_event (contact_id, kind, occurred_on, email, summary, gmail_url, radicado)
     values ($1, $2, $3, $7, $4, $5, $6)
     returning id, contact_id, kind, to_char(occurred_on, 'YYYY-MM-DD') as occurred_on, email, summary, gmail_url, radicado`,
    [contactId, input.kind, input.occurredOn, input.summary ?? null, input.gmailUrl ?? null, input.radicado ?? null, input.email ?? null],
  );
  await client.query("update crm_contact set updated_at = now() where id = $1", [contactId]);
  return toEvent(rows[0]);
}

// --------------------------------------------------------------- import

/** One contact as the importer prepares it (scripts/crm/import.mjs mirrors this shape). */
export interface CrmImportContact {
  externalKey: string;
  sourceTab: "seguimiento" | "prospectos" | "borradores";
  fields: CrmContactPatch & { entityName: string; sheetStatus?: string };
}

export interface CrmImportEvent {
  externalKey: string;
  contactExternalKey: string;
  kind: Exclude<CrmEventKind, "cambio_estado">;
  occurredOn: string;
  email: string | null;
  summary: string | null;
  gmailUrl: string | null;
  radicado: string | null;
}

/** Import-only columns on top of the panel's patch columns. */
const IMPORT_COLUMNS: Record<keyof CrmImportContact["fields"], string> = { ...PATCH_COLUMNS, sheetStatus: "sheet_status" };

/**
 * Inserts or updates one imported contact by its external key — the
 * reason a repeated import never duplicates. Returns whether it was new.
 * On an existing contact it only fills empty fields, so a re-import never
 * undoes what was edited in the panel; `overwrite` makes the Sheet win.
 */
export async function upsertCrmContactByKey(
  client: PoolClient,
  item: CrmImportContact,
  { overwrite = false }: { overwrite?: boolean } = {},
): Promise<"inserted" | "updated"> {
  const entries = Object.entries(item.fields).filter(([, v]) => v !== undefined) as [keyof CrmImportContact["fields"], unknown][];
  const columns = ["external_key", "source_tab", ...entries.map(([k]) => IMPORT_COLUMNS[k])];
  const values = [item.externalKey, item.sourceTab, ...entries.map(([, v]) => v)];
  // status/sector/country are never empty, so "fill blanks" keeps the panel's value.
  const updates = columns
    .slice(1)
    .map((c) => (overwrite ? `${c} = excluded.${c}` : `${c} = coalesce(crm_contact.${c}, excluded.${c})`));
  const { rows } = await client.query<{ inserted: boolean }>(
    `insert into crm_contact (${columns.join(", ")})
     values (${values.map((_, i) => `$${i + 1}`).join(", ")})
     on conflict (external_key) do update set ${updates.join(", ")}, updated_at = now()
     returning (xmax = 0) as inserted`,
    values,
  );
  return rows[0].inserted ? "inserted" : "updated";
}

export async function upsertCrmEventByKey(client: PoolClient, item: CrmImportEvent): Promise<"inserted" | "updated" | "orphan"> {
  const contact = await client.query<{ id: string }>("select id from crm_contact where external_key = $1", [item.contactExternalKey]);
  if (!contact.rows[0]) return "orphan";
  const { rows } = await client.query<{ inserted: boolean }>(
    `insert into crm_event (external_key, contact_id, kind, occurred_on, email, summary, gmail_url, radicado)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (external_key) do update set
       contact_id = excluded.contact_id, kind = excluded.kind, occurred_on = excluded.occurred_on, email = excluded.email,
       summary = excluded.summary, gmail_url = excluded.gmail_url, radicado = excluded.radicado
     returning (xmax = 0) as inserted`,
    [item.externalKey, contact.rows[0].id, item.kind, item.occurredOn, item.email, item.summary, item.gmailUrl, item.radicado],
  );
  return rows[0].inserted ? "inserted" : "updated";
}
