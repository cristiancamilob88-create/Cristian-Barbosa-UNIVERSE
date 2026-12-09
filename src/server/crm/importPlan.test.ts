import { describe, expect, it } from "vitest";
import { buildImportPlan, contactKey, looksLikeRadicado, parseCsv, parseDate, statusFrom } from "./importPlan";

// Fictional data shaped exactly like the real Sheet ("CRM DIAMANTE |
// Prospección cultural"): title rows above the header, a leading empty
// column, Historial keyed by country + city, Borradores as unsent emails.
const G = "https://mail.google.com/mail/u/?authuser=x#all/";
const TITLE = ',\n,x,Título de la pestaña\n,,Subtítulo\n,\n';

const SEGUIMIENTO =
  TITLE +
  [
    ",País,Ciudad,Institución,Sector,Tipo,Estado,Correo de envío,Contacto o radicado,Fecha de envío,Última respuesta,Próximo paso,Hilo enviado,Respuesta / prueba,Borrador",
    // Sabaneta: this row IS the resend (same thread as Historial's "Reenvío").
    `,Colombia,Sabaneta,Alcaldía Ficticia,Pública,Gobierno,Radicado,contacto@ficticia.test,CR0000000001,06/12/2026,09/12/2026,Esperar traslado,${G}reenvio1,${G}radicado1`,
    `,Colombia,Bogotá,Instituto Ficticio,Pública,Gobierno,Respuesta útil,info@instituto.test,Oficina de Equipamientos,06/12/2026,07/12/2026,Consultar requisitos,${G}envio2,${G}resp2,Borrador 01`,
    `,Colombia,Cali,Secretaría Ficticia,Pública,Gobierno,Respuesta automática,cali@ficticia.test,Acuse automático,06/12/2026,06/12/2026,Validar directorio,${G}envio3,${G}resp3`,
    `,México,Ciudad de México,Programa Ficticio,Pública,Gobierno,Derivado,atencion@programa.test,Persona Ficticia,06/12/2026,07/12/2026,Retomar propuesta,${G}envio4,${G}resp4,Borrador 02`,
    `,Colombia,Envigado,Alcaldía de Prueba,Pública,Gobierno,Enviado,ciudadano@prueba.test,,06/12/2026,,Esperar respuesta,${G}envio5`,
  ].join("\n");

const PROSPECTOS =
  TITLE +
  [
    ",Tanda,País / territorio,Ciudad,Institución,Sector,Tipo,Estado,Correo / canal,Idioma,Próximo paso,Fuente oficial,Borrador",
    ",1,Argentina,Buenos Aires,Dirección Ficticia,Pública,Gobierno,Borrador,festival@ficticio.test,Español,Consultar 2027,https://example.test,Borrador 03",
    ",2,Uruguay,Montevideo,Intendencia Ficticia,Pública,Gobierno,Sin enviar,promo@ficticia.test,Español,Consultar circo,https://example.test",
  ].join("\n");

const BORRADORES =
  TITLE +
  [
    ",N.º,Destino,Para,Copia,Asunto,Texto exacto,Estado",
    ',01,Bogotá,info@instituto.test,,Consulta de registro,"Hola,\nprimera línea",Pendiente',
    ",02,CDMX,persona@programa.test,atencion@programa.test,Seguimiento,Texto 2,Pendiente",
    ",03,Buenos Aires,festival@ficticio.test,,Consulta 2027,Texto 3,Pendiente",
  ].join("\n");

const HISTORIAL =
  TITLE +
  [
    ",Fecha,País,Ciudad,Movimiento,Correo,Detalle,Fuente",
    `,06/12/2026,Colombia,Sabaneta,Rebote,original@ficticia.test,Dirección original devuelta,${G}rebote1`,
    `,06/12/2026,Colombia,Sabaneta,Reenvío,contacto@ficticia.test,Mismo prospecto,${G}reenvio1`,
    `,09/12/2026,Colombia,Sabaneta,Radicado,notificaciones@ficticia.test,CR0000000001,${G}radicado1`,
  ].join("\n");

const plan = buildImportPlan({ seguimiento: SEGUIMIENTO, prospectos: PROSPECTOS, borradores: BORRADORES, historial: HISTORIAL }, "2026-12-09");
const eventsOf = (entity: string, city: string) =>
  plan.events.filter((e) => e.contactExternalKey === contactKey(entity, city)).map((e) => `${e.kind} ${e.occurredOn} ${e.email ?? "-"}`).sort();

describe("helpers", () => {
  it("parses CSV with quotes, escaped quotes, newlines and ; or ,", () => {
    expect(parseCsv('a;b\n"x;1";"di ""hola""\nsegunda"\n')).toEqual([["a", "b"], ["x;1", 'di "hola"\nsegunda']]);
  });
  it("reads the Sheet's date formats and rejects impossible dates", () => {
    expect(parseDate("06/12/2026")).toBe("2026-12-06");
    expect(parseDate("2026-11-03")).toBe("2026-11-03");
    expect(parseDate("12 de noviembre de 2026")).toBe("2026-11-12");
    expect(parseDate("31/02/2026")).toBeNull();
  });
  it("tells a filing number from a person", () => {
    expect(looksLikeRadicado("CR2026069235")).toBe(true);
    expect(looksLikeRadicado("EXT-QUILLA-2026-0278569")).toBe(true);
    expect(looksLikeRadicado("Ameyalli Sánchez Meza")).toBe(false);
  });
  it("maps the Sheet's statuses (auto-replies are not answers)", () => {
    expect(statusFrom("Respuesta automática", "seguimiento")).toBe("enviado");
    expect(statusFrom("Respuesta útil", "seguimiento")).toBe("respuesta");
    expect(statusFrom("Sin enviar", "prospectos")).toBe("prospecto");
    expect(statusFrom("Derivado", "seguimiento")).toBe("en_conversacion");
  });
});

describe("buildImportPlan on the real Sheet's shape", () => {
  it("finds the header under the title rows and counts the cut", () => {
    expect(plan.summary.rowsRead).toEqual({ seguimiento: 5, prospectos: 2, borradores: 3, historial: 3 });
    // 5 institutions written to; 6 emails (Sabaneta: original that bounced + resend); 2 prospects; 3 drafts.
    expect(plan.summary).toMatchObject({ contactedContacts: 5, sends: 6, prospects: 2, drafts: 3 });
    expect(plan.warnings).toEqual([]);
  });

  it("keeps Sabaneta as ONE contact: original send, bounce, resend and radicado", () => {
    expect(plan.contacts.filter((c) => c.fields.city === "Sabaneta")).toHaveLength(1);
    expect(eventsOf("Alcaldía Ficticia", "Sabaneta")).toEqual([
      "envio 2026-12-06 original@ficticia.test",
      "radicado 2026-12-09 notificaciones@ficticia.test",
      "rebote 2026-12-06 original@ficticia.test",
      "reenvio 2026-12-06 contacto@ficticia.test",
    ]);
    const sabaneta = plan.contacts.find((c) => c.fields.city === "Sabaneta")!;
    expect(sabaneta.fields).toMatchObject({ radicado: "CR0000000001", email: "contacto@ficticia.test", sheetStatus: "Radicado" });
  });

  it("keeps the city, the email it was sent to and the stage for every contact", () => {
    const cali = plan.contacts.find((c) => c.fields.city === "Cali")!;
    expect(cali.fields).toMatchObject({ email: "cali@ficticia.test", status: "enviado", sheetStatus: "Respuesta automática" });
    expect(cali.fields.personName).toBeUndefined(); // "Acuse automático" is not a person
    expect(eventsOf("Secretaría Ficticia", "Cali")).toEqual([
      "envio 2026-12-06 cali@ficticia.test",
      "respuesta 2026-12-06 -",
    ]);
  });

  it("files drafts as unsent emails of existing contacts, and marks who owes the next move", () => {
    const programa = plan.contacts.find((c) => c.fields.entityName === "Programa Ficticio")!;
    expect(programa.fields.status).toBe("respuesta"); // derived + a pending follow-up draft
    expect(programa.fields.personName).toBe("Persona Ficticia");
    expect(plan.contacts.find((c) => c.fields.entityName === "Dirección Ficticia")!.fields.status).toBe("borrador");
    expect(plan.contacts.find((c) => c.fields.entityName === "Intendencia Ficticia")!.fields.status).toBe("prospecto");
    expect(plan.contacts).toHaveLength(7); // drafts never create contacts
  });

  it("has unique event keys and gives the same keys on a second run", () => {
    const keys = plan.events.map((e) => e.externalKey);
    expect(new Set(keys).size).toBe(keys.length);
    const again = buildImportPlan({ seguimiento: SEGUIMIENTO, prospectos: PROSPECTOS, borradores: BORRADORES, historial: HISTORIAL }, "2026-12-09");
    expect(again.events.map((e) => e.externalKey)).toEqual(keys);
  });

  it("never treats a tentative date as a confirmed one", () => {
    const tentative = buildImportPlan({
      seguimiento: "Institución,Ciudad,Fecha de envío,Estado,Fecha confirmada\nX,Y,2026-11-01,Fecha tentativa,2027-01-10",
    });
    expect(tentative.contacts[0].fields).toMatchObject({ status: "fecha_tentativa", tentativeDate: "2027-01-10" });
    expect(tentative.contacts[0].fields.confirmedDate).toBeUndefined();
  });
});
