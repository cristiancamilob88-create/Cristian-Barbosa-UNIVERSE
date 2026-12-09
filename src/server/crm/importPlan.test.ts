import { describe, expect, it } from "vitest";
import { buildImportPlan, contactKey, parseCsv, parseDate } from "./importPlan";

// Fictional rows (no real people): shaped like the Sheet, including the
// Sabaneta case — a bounced send, its resend and a radicado, in two rows.
const SEGUIMIENTO = [
  "Entidad;Ciudad;Contacto;Correo;Dirección de envío;Fecha de envío;Estado;Radicado;Enlace Gmail;Próxima acción;Fecha próxima acción",
  "Alcaldía de Sabaneta;Sabaneta;Despacho;despacho@example.test;Cra 45 # 75 Sur;2026-11-03;Rebotó;;;Reenviar;2026-11-04",
  "Alcaldía de Sabaneta;Sabaneta;Despacho;contacto@example.test;Cra 45 # 75 Sur;2026-11-05;Reenviado y radicado;CR2026069235;https://mail.google.com/mail/u/0/#sent/abc;Llamar;2026-11-20",
  'Colegio Los Pinos;Envigado;"Rectoría, coordinación";rectoria@example.test;Calle 1;05/11/2026;Enviado;;;Esperar;',
  "Empresa Ficticia SAS;Medellín;Gerencia;gerencia@example.test;;12 de noviembre de 2026;Respondió;;;Enviar cotización;2026-11-15",
].join("\n");

const PROSPECTOS = ["Entidad,Ciudad,Sector", "Alcaldía de Girardota,Girardota,Público", "Gimnasio Fit,Bello,Privado"].join("\n");
const BORRADORES = ["Entidad,Ciudad,Estado", "Alcaldía de Caldas,Caldas,Borrador"].join("\n");
const HISTORIAL = [
  "Entidad,Ciudad,Tipo evento,Fecha,Detalle",
  "Alcaldía de Sabaneta,Sabaneta,Envío,2026-11-03,Primer envío", // same as Seguimiento → one event
  "Alcaldía de Sabaneta,,Respuesta,2026-11-18,Acusan recibo", // no city → matched by name
  "Entidad Que No Existe,Rionegro,Envío,2026-11-01,",
].join("\n");

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, newlines and a ; delimiter", () => {
    expect(parseCsv('a;b\n"x;1";"di ""hola""\nsegunda"\n')).toEqual([["a", "b"], ["x;1", 'di "hola"\nsegunda']]);
  });
});

describe("parseDate", () => {
  it("reads the formats the Sheet uses and rejects impossible dates", () => {
    expect(parseDate("2026-11-03")).toBe("2026-11-03");
    expect(parseDate("5/11/2026")).toBe("2026-11-05");
    expect(parseDate("12 de noviembre de 2026")).toBe("2026-11-12");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("pronto")).toBeNull();
  });
});

describe("buildImportPlan", () => {
  const plan = buildImportPlan({ seguimiento: SEGUIMIENTO, prospectos: PROSPECTOS, borradores: BORRADORES, historial: HISTORIAL });
  const sabanetaKey = contactKey("Alcaldía de Sabaneta", "Sabaneta");

  it("keeps Sabaneta as ONE contact with its bounce, resend and radicado", () => {
    const sabaneta = plan.contacts.filter((c) => c.externalKey === sabanetaKey);
    expect(sabaneta).toHaveLength(1);
    expect(sabaneta[0].fields).toMatchObject({ status: "enviado", radicado: "CR2026069235", nextActionDate: "2026-11-20" });

    const kinds = plan.events
      .filter((e) => e.contactExternalKey === sabanetaKey)
      .map((e) => `${e.kind} ${e.occurredOn}`)
      .sort();
    expect(kinds).toEqual([
      "envio 2026-11-03",
      "radicado 2026-11-05",
      "rebote 2026-11-03",
      "reenvio 2026-11-05",
      "respuesta 2026-11-18",
    ]);
  });

  it("counts the cut: contacted institutions, sends, prospects and drafts", () => {
    expect(plan.summary).toMatchObject({ contactedContacts: 3, sends: 4, prospects: 2, drafts: 1 });
    expect(plan.contacts).toHaveLength(6);
  });

  it("never duplicates an event described in two tabs", () => {
    const keys = plan.events.map((e) => e.externalKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("reports what it skipped instead of guessing", () => {
    expect(plan.warnings.some((w) => w.tab === "historial" && w.message.includes("Entidad Que No Existe"))).toBe(true);
    expect(plan.contacts.find((c) => c.fields.entityName === "Gimnasio Fit")?.fields.sector).toBe("privado");
  });

  it("gives the same plan twice (stable keys make the import repeatable)", () => {
    const again = buildImportPlan({ seguimiento: SEGUIMIENTO, prospectos: PROSPECTOS, borradores: BORRADORES, historial: HISTORIAL });
    expect(again.contacts.map((c) => c.externalKey)).toEqual(plan.contacts.map((c) => c.externalKey));
    expect(again.events.map((e) => e.externalKey)).toEqual(plan.events.map((e) => e.externalKey));
  });

  it("never treats a tentative date as a confirmed one", () => {
    const tentative = buildImportPlan({
      seguimiento: "Entidad,Ciudad,Fecha de envío,Estado,Fecha confirmada\nX,Y,2026-11-01,Fecha tentativa,2027-01-10",
    });
    expect(tentative.contacts[0].fields).toMatchObject({ status: "fecha_tentativa", tentativeDate: "2027-01-10" });
    expect(tentative.contacts[0].fields.confirmedDate).toBeUndefined();
  });
});
