import type { CrmSector, CrmStatus } from "@/lib/crm";
import type { CrmImportContact, CrmImportEvent } from "@/server/db/repositories/crm";

/**
 * CRM · Presentaciones import — the pure half (no database, no files):
 * CSV text of the Google Sheet's four tabs in, a de-duplicated plan out.
 * scripts/crm/import.ts reads the files and src/server/crm/importApply.ts
 * writes the plan. See docs/CRM_PRESENTACIONES.md, "Importación".
 *
 * Shaped on the real Sheet ("CRM DIAMANTE | Prospección cultural",
 * 2026-12-09): title rows above the header (the header is found, not
 * assumed to be row 1), a leading empty column, Historial keyed by
 * country + city (no institution column), and Borradores holding unsent
 * EMAILS for existing contacts — not new contacts.
 *
 * De-duplication rules:
 * - A contact is one institution in one city: key = entity + city,
 *   normalized (accents, case, spacing).
 * - The same Gmail thread is one event: a Seguimiento send or reply whose
 *   thread already appears in Historial isn't added twice. That is how
 *   Sabaneta's Seguimiento row (which IS the resend) and its Historial
 *   "Reenvío" become one event, while the original send — known only
 *   from the bounce — is added as the "envío" that bounced.
 * - Every event has a stable key, so re-running the import updates
 *   instead of inserting again.
 */

export type ImportTab = "seguimiento" | "prospectos" | "borradores" | "historial";
export const IMPORT_TABS: ImportTab[] = ["seguimiento", "prospectos", "borradores", "historial"];

export interface ImportWarning {
  tab: ImportTab;
  row: number; // 1-based data row under the header (0 = the tab itself)
  message: string;
}

export interface ImportPlan {
  contacts: CrmImportContact[];
  events: CrmImportEvent[];
  warnings: ImportWarning[];
  summary: {
    /** Institutions with at least one email actually sent. */
    contactedContacts: number;
    /** Emails actually sent: first sends + resends (a bounced email counts: it was sent). */
    sends: number;
    /** Institutions from Prospectos never written to. */
    prospects: number;
    /** Draft emails waiting to be approved and sent. */
    drafts: number;
    rowsRead: Record<ImportTab, number>;
    unknownColumns: Record<ImportTab, string[]>;
    /** How each status written in the Sheet was read. */
    statusMapping: Record<string, CrmStatus>;
  };
}

// ------------------------------------------------------------------ CSV

/** RFC 4180 CSV (quotes, escaped quotes, newlines inside quotes); "," or ";" detected from the first line. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ------------------------------------------------------------- columns

type Field =
  | "entity" | "sector" | "entityType" | "person" | "contactOrRadicado" | "role" | "email" | "phone"
  | "address" | "country" | "department" | "city" | "status" | "sentDate" | "responseDate" | "response"
  | "radicado" | "gmail" | "replyUrl" | "draftRef" | "nextAction" | "nextActionDate" | "tentativeDate"
  | "confirmedDate" | "notes" | "batch" | "language" | "officialSource"
  | "eventKind" | "eventDate" | "eventDetail" | "eventSource"
  | "draftNumber" | "draftDestination" | "draftTo" | "draftCc" | "draftSubject" | "draftText";

const COMMON: Partial<Record<Field, string[]>> = {
  entity: ["entidad", "institucion", "organizacion", "nombre entidad", "nombre de la entidad", "empresa", "cliente"],
  sector: ["sector", "publico privado", "tipo de sector"],
  entityType: ["tipo", "tipo entidad", "tipo de entidad", "categoria"],
  person: ["contacto", "persona", "nombre contacto", "nombre del contacto", "destinatario", "persona contacto"],
  contactOrRadicado: ["contacto o radicado"],
  role: ["cargo", "rol", "dependencia"],
  email: ["correo", "email", "e mail", "correo electronico", "correo de envio", "correo canal", "mail"],
  phone: ["telefono", "celular", "whatsapp"],
  address: ["direccion", "direccion envio", "direccion de envio", "direccion exacta", "direccion exacta de envio"],
  country: ["pais", "pais territorio"],
  department: ["departamento", "depto"],
  city: ["ciudad", "municipio", "localidad"],
  status: ["estado", "estatus", "status"],
  nextAction: ["proximo paso", "proxima accion", "siguiente paso"],
  nextActionDate: ["fecha proxima accion", "fecha proximo paso", "fecha siguiente paso", "fecha de seguimiento", "fecha seguimiento"],
  tentativeDate: ["fecha tentativa"],
  confirmedDate: ["fecha confirmada", "fecha del show"],
  notes: ["notas", "observaciones", "comentarios"],
};

/** Header names per tab, normalized. A tab only knows its own extra columns. */
const ALIASES: Record<ImportTab, Partial<Record<Field, string[]>>> = {
  seguimiento: {
    ...COMMON,
    sentDate: ["fecha de envio", "fecha envio", "enviado", "fecha"],
    responseDate: ["ultima respuesta", "fecha respuesta", "fecha de respuesta"],
    response: ["respuesta", "resumen respuesta"],
    radicado: ["radicado", "numero de radicado", "numero radicado"],
    gmail: ["hilo enviado", "gmail", "enlace gmail", "hilo"],
    replyUrl: ["respuesta prueba", "enlace respuesta", "hilo respuesta"],
    draftRef: ["borrador"],
  },
  prospectos: {
    ...COMMON,
    draftRef: ["borrador"],
    batch: ["tanda"],
    language: ["idioma"],
    officialSource: ["fuente oficial", "fuente"],
  },
  borradores: {
    status: ["estado"],
    draftNumber: ["n", "no", "numero"],
    draftDestination: ["destino"],
    draftTo: ["para"],
    draftCc: ["copia", "cc"],
    draftSubject: ["asunto"],
    draftText: ["texto exacto", "texto", "cuerpo"],
  },
  historial: {
    entity: COMMON.entity,
    country: COMMON.country,
    city: COMMON.city,
    email: COMMON.email,
    radicado: ["radicado", "numero de radicado"],
    eventKind: ["movimiento", "tipo evento", "tipo de evento", "evento"],
    eventDate: ["fecha", "fecha evento"],
    eventDetail: ["detalle", "descripcion", "resumen"],
    eventSource: ["fuente", "enlace", "gmail", "hilo"],
  },
};

/** The column that identifies a tab's header row. */
const HEADER_KEY: Record<ImportTab, Field[]> = {
  seguimiento: ["entity"],
  prospectos: ["entity"],
  borradores: ["draftTo", "draftSubject"],
  historial: ["eventKind"],
};

interface Table {
  index: Partial<Record<Field, number>>;
  rows: string[][];
  unknown: string[];
}

/** Finds the header (the first row with the tab's key column — the Sheet has title rows above it). */
function readTable(text: string, tab: ImportTab): Table | null {
  const all = parseCsv(text);
  const aliases = ALIASES[tab];
  const fieldOf = (cell: string) =>
    (Object.keys(aliases) as Field[]).find((f) => aliases[f]!.includes(normalize(cell)));
  const headerAt = all.findIndex((row) => HEADER_KEY[tab].some((key) => row.some((cell) => fieldOf(cell) === key)));
  if (headerAt < 0) return null;
  const index: Partial<Record<Field, number>> = {};
  const unknown: string[] = [];
  all[headerAt].forEach((cell, i) => {
    if (!cell.trim()) return;
    const field = fieldOf(cell);
    if (field && index[field] === undefined) index[field] = i;
    else unknown.push(cell.trim());
  });
  return { index, rows: all.slice(headerAt + 1), unknown };
}

// --------------------------------------------------------------- values

const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7,
  agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

/** YYYY-MM-DD, DD/MM/YYYY (or -), and "12 de octubre de 2026". Null when it isn't a date. */
export function parseDate(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const valid = (y: number, m: number, d: number) => {
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return valid(+m[3], +m[2], +m[1]);
  m = normalize(v).match(/^(\d{1,2}) de ([a-z]+)(?: de)? (\d{4})$/);
  if (m && MONTHS[m[2]]) return valid(+m[3], MONTHS[m[2]], +m[1]);
  return null;
}

/**
 * The Sheet's status words → the panel's statuses. Order matters ("sin
 * enviar" before "envi", "respuesta automática" before "respuesta").
 * The original words are kept too, in `sheetStatus`.
 */
export function statusFrom(text: string, tab: ImportTab): CrmStatus | null {
  const t = normalize(text);
  if (!t) return tab === "prospectos" ? "prospecto" : null;
  if (t.includes("descart") || t.includes("no interes") || t.includes("rechaz")) return "descartado";
  if (t.includes("confirm") || t.includes("contrat")) return "confirmado";
  if (t.includes("tentativ")) return "fecha_tentativa";
  if (t.includes("borrador")) return "borrador";
  if (t.includes("sin enviar") || t.includes("sin contact") || t.includes("prospect")) return "prospecto";
  if (t.includes("rebot")) return "rebote";
  if (t.includes("automatic")) return "enviado"; // an auto-acknowledgement is not an answer
  if (t.includes("respuesta util") || t.includes("respond") || t === "respuesta") return "respuesta";
  if (t.includes("derivad") || t.includes("acuse") || t.includes("convers") || t.includes("negoci")) return "en_conversacion";
  if (t.includes("radicad") || t.includes("envi")) return "enviado";
  return null;
}

const PUBLIC_HINTS = /\b(alcaldia|gobernacion|secretaria|municipio|municipalidad|intendencia|concejo|instituto|inder|institucion educativa|ministerio|policia|ejercito|hospital)\b/;

function sectorFrom(text: string, entity: string): { sector: CrmSector; inferred: boolean } {
  const t = normalize(text);
  if (t.includes("priv")) return { sector: "privado", inferred: false };
  if (t.includes("publ") || t.includes("ofic")) return { sector: "publico", inferred: false };
  return { sector: PUBLIC_HINTS.test(normalize(entity)) ? "publico" : "privado", inferred: true };
}

function eventKindFrom(text: string): CrmImportEvent["kind"] | null {
  const t = normalize(text);
  if (t.includes("reenv")) return "reenvio";
  if (t.includes("rebot")) return "rebote";
  if (t.includes("radicad")) return "radicado";
  if (t.includes("borrador")) return "borrador";
  if (t.includes("respu") || t.includes("respond")) return "respuesta";
  if (t.includes("llam")) return "llamada";
  if (t.includes("envi")) return "envio";
  if (t.includes("nota") || t.includes("observ")) return "nota";
  return null;
}

/** A filing number (CR2026069235, EXT-QUILLA-2026-0278569, R2026126000700), not a person's name. */
export function looksLikeRadicado(value: string): boolean {
  const v = value.trim();
  return !/\s/.test(v) && (v.match(/\d/g)?.length ?? 0) >= 6;
}

/** The Gmail thread id at the end of a Gmail link, so the same thread is recognized twice. */
function threadId(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.match(/#[a-z]+\/([A-Za-z0-9]+)\s*$/)?.[1] ?? null;
}

export function contactKey(entity: string, city: string): string {
  return `${normalize(entity)}|${normalize(city)}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isGmail = (url: string) => url.startsWith("https://mail.google.com/");

// ----------------------------------------------------------------- plan

interface Draft {
  key: string;
  sourceTab: CrmImportContact["sourceTab"];
  fields: CrmImportContact["fields"];
  draftRef: string | null;
  send: { date: string; email: string | null; link: string | null } | null;
  reply: { date: string; link: string | null; radicado: string | null; summary: string } | null;
}

/**
 * Builds the plan from each tab's CSV text (a missing tab = not imported).
 * `asOf` dates the draft emails, which carry no date in the Sheet.
 */
export function buildImportPlan(csv: Partial<Record<ImportTab, string>>, asOf = "1970-01-01"): ImportPlan {
  const warnings: ImportWarning[] = [];
  const rowsRead = { seguimiento: 0, prospectos: 0, borradores: 0, historial: 0 };
  const unknownColumns: Record<ImportTab, string[]> = { seguimiento: [], prospectos: [], borradores: [], historial: [] };
  const statusMapping: Record<string, CrmStatus> = {};
  const contacts = new Map<string, Draft>();
  const events = new Map<string, CrmImportEvent>();
  const warn = (tab: ImportTab, row: number, message: string) => warnings.push({ tab, row, message });

  const addEvent = (discriminator: string, e: Omit<CrmImportEvent, "externalKey">) => {
    const externalKey = [e.contactExternalKey, e.kind, discriminator].join("|");
    events.set(externalKey, { externalKey, ...e });
  };

  const tables: Partial<Record<ImportTab, Table>> = {};
  for (const tab of IMPORT_TABS) {
    const text = csv[tab];
    if (!text) continue;
    const table = readTable(text, tab);
    if (!table) {
      warn(tab, 0, "No encontré la fila de encabezados de esta pestaña: no se importa.");
      continue;
    }
    tables[tab] = table;
    unknownColumns[tab] = table.unknown;
  }

  // 1. Contacts: Seguimiento (already written to), then Prospectos.
  for (const tab of ["seguimiento", "prospectos"] as const) {
    const table = tables[tab];
    if (!table) continue;
    table.rows.forEach((cells, i) => {
      const rowNo = i + 1;
      const get = (f: Field) => (table.index[f] === undefined ? "" : (cells[table.index[f]!] ?? "").trim());
      const entity = get("entity");
      if (!entity) {
        if (cells.some((c) => c.trim())) warn(tab, rowNo, "Fila sin institución: se omite.");
        return;
      }
      rowsRead[tab]++;
      const city = get("city");
      const key = contactKey(entity, city);
      const optional = (f: Field) => get(f) || undefined;
      const date = (f: Field, label: string) => {
        const raw = get(f);
        if (!raw) return undefined;
        const parsed = parseDate(raw);
        if (!parsed) warn(tab, rowNo, `${entity}: ${label} no es una fecha válida («${raw}»).`);
        return parsed ?? undefined;
      };

      const sheetStatus = get("status");
      const status = statusFrom(sheetStatus, tab);
      if (sheetStatus) {
        if (status) statusMapping[sheetStatus] = status;
        else warn(tab, rowNo, `${entity}: no reconozco el estado «${sheetStatus}».`);
      }
      const sector = sectorFrom(get("sector"), entity);
      if (sector.inferred) warn(tab, rowNo, `${entity}: sector inferido como ${sector.sector}.`);

      let email = optional("email");
      if (email && !EMAIL.test(email)) {
        warn(tab, rowNo, `${entity}: el correo no tiene formato válido; se guarda en notas.`);
        email = undefined;
      }
      const gmail = optional("gmail");
      if (gmail && !isGmail(gmail)) warn(tab, rowNo, `${entity}: el enlace del hilo no es de Gmail; se omite.`);

      // "Contacto o radicado": a filing number, a person/office, or "Acuse automático".
      const contactOrRadicado = get("contactOrRadicado");
      const radicado = optional("radicado") ?? (contactOrRadicado && looksLikeRadicado(contactOrRadicado) ? contactOrRadicado : undefined);
      const person =
        optional("person") ??
        (contactOrRadicado && !looksLikeRadicado(contactOrRadicado) && !normalize(contactOrRadicado).includes("automatic")
          ? contactOrRadicado
          : undefined);

      const extras = [
        get("batch") && `Tanda ${get("batch")}`,
        get("language") && `Idioma: ${get("language")}`,
        get("officialSource") && `Fuente oficial: ${get("officialSource")}`,
        get("email") && !email && `Canal: ${get("email")}`,
        get("notes"),
      ].filter(Boolean);

      const responseDate = date("responseDate", "Última respuesta");
      const fields: Draft["fields"] = {
        entityName: entity,
        sector: sector.sector,
        entityType: optional("entityType"),
        personName: person,
        personRole: optional("role"),
        email,
        phone: optional("phone"),
        shippingAddress: optional("address"),
        country: optional("country") ?? "Colombia",
        department: optional("department"),
        city: city || undefined,
        status: status ?? (tab === "seguimiento" ? "enviado" : "prospecto"),
        sheetStatus: sheetStatus || undefined,
        tentativeDate: date("tentativeDate", "Fecha tentativa"),
        confirmedDate: date("confirmedDate", "Fecha confirmada"),
        responseSummary: responseDate ? `${sheetStatus || "Respuesta"} (${responseDate.split("-").reverse().join("/")})` : optional("response"),
        radicado,
        gmailUrl: gmail && isGmail(gmail) ? gmail : undefined,
        nextAction: optional("nextAction"),
        nextActionDate: date("nextActionDate", "Fecha de próxima acción"),
        notes: extras.length ? extras.join(" · ") : undefined,
      };
      if (fields.confirmedDate && fields.status !== "confirmado") {
        warn(tab, rowNo, `${entity}: tiene fecha confirmada pero no está confirmado; se guarda como tentativa.`);
        fields.tentativeDate = fields.tentativeDate ?? fields.confirmedDate;
        fields.confirmedDate = undefined;
      }

      const sendDate = tab === "seguimiento" ? date("sentDate", "Fecha de envío") : undefined;
      if (tab === "seguimiento" && !sendDate) warn(tab, rowNo, `${entity}: no tiene fecha de envío.`);
      const replyLink = get("replyUrl");

      if (contacts.has(key)) {
        warn(tab, rowNo, `${entity} (${city}) aparece dos veces: se une en un solo contacto.`);
        const prev = contacts.get(key)!;
        for (const [k, v] of Object.entries(fields)) if (v !== undefined && (prev.fields as Record<string, unknown>)[k] === undefined) (prev.fields as Record<string, unknown>)[k] = v;
        return;
      }
      contacts.set(key, {
        key,
        sourceTab: tab,
        fields,
        draftRef: get("draftRef") ? normalize(get("draftRef")).replace(/\D/g, "") || null : null,
        send: sendDate ? { date: sendDate, email: email ?? null, link: gmail && isGmail(gmail) ? gmail : null } : null,
        reply: responseDate
          ? {
              date: responseDate,
              link: replyLink && isGmail(replyLink) ? replyLink : null,
              radicado: radicado ?? null,
              summary: [sheetStatus, person && `Contacto: ${person}`].filter(Boolean).join(" · ") || "Respuesta",
            }
          : null,
      });
    });
  }

  // 2. Historial: rows attach by institution + city, or by country + city when there's no institution column.
  const historial = tables.historial;
  const historyThreads = new Map<string, Set<string>>(); // contact → Gmail thread ids already in Historial
  if (historial) {
    historial.rows.forEach((cells, i) => {
      const rowNo = i + 1;
      const get = (f: Field) => (historial.index[f] === undefined ? "" : (cells[historial.index[f]!] ?? "").trim());
      if (!cells.some((c) => c.trim())) return;
      rowsRead.historial++;
      const entity = get("entity");
      const city = get("city");
      const country = get("country");
      let key: string | null = entity ? contactKey(entity, city) : null;
      if (!key || !contacts.has(key)) {
        const candidates = [...contacts.values()].filter(
          (c) =>
            normalize(c.fields.city ?? "") === normalize(city) &&
            (!country || normalize(c.fields.country ?? "") === normalize(country)) &&
            (!entity || normalize(c.fields.entityName) === normalize(entity)),
        );
        if (candidates.length !== 1) {
          warn("historial", rowNo, candidates.length > 1
            ? `${city}: hay ${candidates.length} instituciones en esa ciudad; agrega la institución.`
            : `${entity || city}: no está en Seguimiento ni en Prospectos; se omite.`);
          return;
        }
        key = candidates[0].key;
      }
      const kind = eventKindFrom(get("eventKind"));
      const occurredOn = parseDate(get("eventDate"));
      if (!kind || !occurredOn) {
        warn("historial", rowNo, `Movimiento sin tipo o fecha reconocible («${get("eventKind")}», «${get("eventDate")}»): se omite.`);
        return;
      }
      const detail = get("eventDetail");
      const source = get("eventSource");
      const link = source && isGmail(source) ? source : null;
      const radicado = get("radicado") || (kind === "radicado" && looksLikeRadicado(detail) ? detail : "") || null;
      const thread = threadId(link);
      if (thread) {
        const set = historyThreads.get(key) ?? new Set<string>();
        set.add(thread);
        historyThreads.set(key, set);
      }
      addEvent(thread ?? `${occurredOn}|${normalize(get("email"))}|${rowNo}`, {
        contactExternalKey: key,
        kind,
        occurredOn,
        email: get("email") || null,
        summary: kind === "radicado" && radicado === detail ? null : detail || null,
        gmailUrl: link,
        radicado,
      });
      if (radicado) {
        const contact = contacts.get(key)!;
        contact.fields.radicado = contact.fields.radicado ?? radicado;
      }
    });
  }

  // 3. Sends and replies from Seguimiento, unless Historial already has that same Gmail thread.
  for (const contact of contacts.values()) {
    const seen = historyThreads.get(contact.key) ?? new Set<string>();
    const contactEvents = () => [...events.values()].filter((e) => e.contactExternalKey === contact.key);

    if (contact.send) {
      const thread = threadId(contact.send.link);
      if (!thread || !seen.has(thread)) {
        addEvent(thread ?? contact.send.date, {
          contactExternalKey: contact.key,
          kind: "envio",
          occurredOn: contact.send.date,
          email: contact.send.email,
          summary: null,
          gmailUrl: contact.send.link,
          radicado: null,
        });
      }
    }
    // A bounce in Historial means an email was sent before it: if that
    // first send isn't recorded anywhere, add it (to the bounced address).
    for (const bounce of contactEvents().filter((e) => e.kind === "rebote")) {
      const hasEarlierSend = contactEvents().some((e) => e.kind === "envio" && e.occurredOn <= bounce.occurredOn);
      if (!hasEarlierSend) {
        addEvent(`original|${bounce.occurredOn}|${normalize(bounce.email ?? "")}`, {
          contactExternalKey: contact.key,
          kind: "envio",
          occurredOn: bounce.occurredOn,
          email: bounce.email,
          summary: "Envío original (rebotó)",
          gmailUrl: null,
          radicado: null,
        });
      }
    }
    if (contact.reply) {
      const thread = threadId(contact.reply.link);
      if (!thread || !seen.has(thread)) {
        const isRadicado = Boolean(contact.reply.radicado);
        addEvent(thread ?? contact.reply.date, {
          contactExternalKey: contact.key,
          kind: isRadicado ? "radicado" : "respuesta",
          occurredOn: contact.reply.date,
          email: null,
          summary: contact.reply.summary,
          gmailUrl: contact.reply.link,
          radicado: contact.reply.radicado,
        });
      }
    }
  }

  // 4. Borradores: unsent emails, attached to their contact by draft number, else by address.
  let drafts = 0;
  const borradores = tables.borradores;
  if (borradores) {
    borradores.rows.forEach((cells, i) => {
      const rowNo = i + 1;
      const get = (f: Field) => (borradores.index[f] === undefined ? "" : (cells[borradores.index[f]!] ?? "").trim());
      if (!cells.some((c) => c.trim())) return;
      rowsRead.borradores++;
      const number = get("draftNumber").replace(/\D/g, "");
      const to = get("draftTo").toLowerCase();
      const cc = get("draftCc").toLowerCase();
      const byNumber = number ? [...contacts.values()].filter((c) => c.draftRef === number) : [];
      const byEmail = [...contacts.values()].filter((c) => {
        const e = (c.fields.email ?? "").toLowerCase();
        return e && (e === to || e === cc);
      });
      const match = byNumber.length === 1 ? byNumber[0] : byEmail.length === 1 ? byEmail[0] : null;
      if (!match) {
        warn("borradores", rowNo, `Borrador ${number || "?"} (${get("draftDestination")}): no sé a qué contacto pertenece; se omite.`);
        return;
      }
      const sent = statusFrom(get("status"), "borradores") === "enviado";
      if (sent) return; // already sent: it's in Seguimiento
      drafts++;
      const subject = get("draftSubject");
      const text = get("draftText");
      addEvent(number || normalize(subject), {
        contactExternalKey: match.key,
        kind: "borrador",
        occurredOn: asOf,
        email: [to, cc && `copia ${cc}`].filter(Boolean).join(" · ") || null,
        summary: [number && `Borrador ${number}`, subject && `Asunto: ${subject}`, text].filter(Boolean).join("\n\n") || null,
        gmailUrl: null,
        radicado: null,
      });
      // A pending draft for someone already contacted means the next move is ours.
      if (match.fields.status === "en_conversacion") match.fields.status = "respuesta";
      if (match.fields.status === "prospecto") match.fields.status = "borrador";
    });
  }

  const contactList: CrmImportContact[] = [...contacts.values()].map((d) => ({
    externalKey: d.key,
    sourceTab: d.sourceTab,
    fields: d.fields,
  }));
  const eventList = [...events.values()];
  const sendEvents = eventList.filter((e) => e.kind === "envio" || e.kind === "reenvio");
  const contacted = new Set(sendEvents.map((e) => e.contactExternalKey));

  return {
    contacts: contactList,
    events: eventList,
    warnings,
    summary: {
      contactedContacts: contacted.size,
      sends: sendEvents.length,
      prospects: contactList.filter((c) => c.sourceTab === "prospectos" && !contacted.has(c.externalKey)).length,
      drafts,
      rowsRead,
      unknownColumns,
      statusMapping,
    },
  };
}

