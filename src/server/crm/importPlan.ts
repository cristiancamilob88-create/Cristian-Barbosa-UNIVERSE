import type { CrmContactPatch, CrmEventKind, CrmSector, CrmStatus } from "@/lib/crm";
import type { CrmImportContact, CrmImportEvent } from "@/server/db/repositories/crm";

/**
 * CRM · Presentaciones import — the pure half (no database, no files):
 * CSV text of the Google Sheet's tabs in, a de-duplicated plan out.
 * scripts/crm/import.ts reads the files and src/server/crm/importApply.ts
 * writes the plan. See docs/CRM_PRESENTACIONES.md, "Importación".
 *
 * De-duplication rules:
 * - A contact is one institution in one city: key = entity + city,
 *   normalized (accents, case, spacing). Several rows for the same
 *   institution (e.g. Sabaneta: the bounced send and its resend) merge
 *   into ONE contact.
 * - An event's key = contact + kind + date (+ radicado for a radicado),
 *   so the same send written in Seguimiento AND in Historial is one
 *   event, and re-running the import updates instead of duplicating.
 */

export type ImportTab = "seguimiento" | "prospectos" | "borradores" | "historial";
export const IMPORT_TABS: ImportTab[] = ["seguimiento", "prospectos", "borradores", "historial"];

export interface ImportWarning {
  tab: ImportTab;
  row: number; // 1-based data row (the header is row 0)
  message: string;
}

export interface ImportPlan {
  contacts: CrmImportContact[];
  events: CrmImportEvent[];
  warnings: ImportWarning[];
  /** Counts that make the initial cut checkable (27 contacted, 28 sends, 14 prospects, 6 drafts). */
  summary: {
    contactedContacts: number;
    sends: number;
    prospects: number;
    drafts: number;
    rowsRead: Record<ImportTab, number>;
    unknownColumns: Record<ImportTab, string[]>;
  };
}

// ------------------------------------------------------------------ CSV

/** RFC 4180 CSV (quotes, escaped quotes, newlines inside quotes); "," or ";" detected from the header. */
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

// ------------------------------------------------------------- columns

export function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type Field =
  | "entity" | "sector" | "entityType" | "person" | "role" | "email" | "phone" | "address"
  | "country" | "department" | "city" | "status" | "sentDate" | "response" | "radicado"
  | "gmail" | "nextAction" | "nextActionDate" | "tentativeDate" | "confirmedDate" | "notes"
  | "eventKind" | "eventDate" | "eventDetail";

/** Header names the Sheet may use, normalized (see normalize()). */
const ALIASES: Record<Field, string[]> = {
  entity: ["entidad", "institucion", "organizacion", "nombre entidad", "nombre de la entidad", "empresa", "alcaldia", "cliente"],
  sector: ["sector", "publico privado", "tipo de sector"],
  entityType: ["tipo", "tipo entidad", "tipo de entidad", "categoria"],
  person: ["contacto", "persona", "nombre contacto", "nombre del contacto", "destinatario", "persona contacto"],
  role: ["cargo", "rol", "dependencia"],
  email: ["correo", "email", "e mail", "correo electronico", "mail"],
  phone: ["telefono", "celular", "whatsapp", "tel"],
  address: ["direccion", "direccion envio", "direccion de envio", "direccion exacta", "direccion exacta de envio"],
  country: ["pais"],
  department: ["departamento", "depto", "estado provincia"],
  city: ["ciudad", "municipio", "localidad"],
  status: ["estado", "estatus", "status"],
  sentDate: ["fecha envio", "fecha de envio", "enviado", "fecha enviado", "envio"],
  response: ["respuesta", "resumen respuesta", "respuesta recibida"],
  radicado: ["radicado", "numero radicado", "no radicado", "n radicado", "numero de radicado"],
  gmail: ["gmail", "enlace gmail", "link gmail", "hilo", "hilo gmail", "enlace", "link"],
  nextAction: ["proxima accion", "siguiente paso", "proximo paso", "accion"],
  nextActionDate: ["fecha proxima accion", "fecha siguiente paso", "fecha seguimiento", "proximo seguimiento", "fecha de seguimiento"],
  tentativeDate: ["fecha tentativa"],
  confirmedDate: ["fecha confirmada", "fecha del show", "fecha show"],
  notes: ["notas", "observaciones", "comentarios", "nota"],
  eventKind: ["tipo evento", "evento", "tipo de evento", "movimiento"],
  eventDate: ["fecha", "fecha evento", "fecha del evento"],
  eventDetail: ["detalle", "descripcion", "resumen", "nota del evento"],
};

function mapHeader(header: string[], tab: ImportTab): { index: Partial<Record<Field, number>>; unknown: string[] } {
  const index: Partial<Record<Field, number>> = {};
  const unknown: string[] = [];
  header.forEach((raw, i) => {
    const name = normalize(raw);
    if (!name) return;
    // In Historial, a bare "fecha" is the event date; elsewhere it's the send date.
    const field = (Object.keys(ALIASES) as Field[]).find((f) => {
      if (tab !== "historial" && (f === "eventKind" || f === "eventDate" || f === "eventDetail")) return false;
      if (tab === "historial" && f === "sentDate") return false;
      return ALIASES[f].includes(name);
    });
    const resolved = !field && tab !== "historial" && name === "fecha" ? "sentDate" : field;
    if (resolved && index[resolved] === undefined) index[resolved] = i;
    else unknown.push(raw.trim());
  });
  return { index, unknown };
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

function statusFrom(text: string, tab: ImportTab): CrmStatus | null {
  const t = normalize(text);
  if (tab === "prospectos" && !t) return "prospecto";
  if (tab === "borradores" && !t) return "borrador";
  if (!t) return null;
  if (t.includes("descart") || t.includes("no interes") || t.includes("rechaz")) return "descartado";
  if (t.includes("confirm") || t.includes("contrat")) return "confirmado";
  if (t.includes("tentativ")) return "fecha_tentativa";
  if (t.includes("rebot")) return "rebote";
  if (t.includes("respond") || t.includes("respuesta")) return "respuesta";
  if (t.includes("convers") || t.includes("negoci")) return "en_conversacion";
  if (t.includes("borrador")) return "borrador";
  if (t.includes("prospect") || t.includes("sin contact")) return "prospecto";
  if (t.includes("envi") || t.includes("radicad")) return "enviado";
  return null;
}

const PUBLIC_HINTS = /\b(alcaldia|gobernacion|secretaria|municipio|concejo|asamblea|instituto|inder|ie|institucion educativa|colegio oficial|universidad nacional|universidad de antioquia|policia|ejercito|hospital|ese|caja de compensacion)\b/;

function sectorFrom(text: string, entity: string): { sector: CrmSector; inferred: boolean } {
  const t = normalize(text);
  if (t.includes("priv")) return { sector: "privado", inferred: false };
  if (t.includes("publ") || t.includes("ofic")) return { sector: "publico", inferred: false };
  return { sector: PUBLIC_HINTS.test(normalize(entity)) ? "publico" : "privado", inferred: true };
}

function eventKindFrom(text: string): Exclude<CrmEventKind, "cambio_estado"> | null {
  const t = normalize(text);
  if (t.includes("reenv")) return "reenvio";
  if (t.includes("rebot")) return "rebote";
  if (t.includes("radicad")) return "radicado";
  if (t.includes("respu") || t.includes("respond")) return "respuesta";
  if (t.includes("llam")) return "llamada";
  if (t.includes("envi")) return "envio";
  if (t.includes("nota") || t.includes("observ")) return "nota";
  return null;
}

export function contactKey(entity: string, city: string): string {
  return `${normalize(entity)}|${normalize(city)}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ----------------------------------------------------------------- plan

interface Draft {
  key: string;
  sourceTab: CrmImportContact["sourceTab"];
  fields: CrmContactPatch & { entityName: string };
  sends: { date: string; row: number; bounced: boolean }[];
}

/** Builds the plan from each tab's CSV text (a missing tab = not imported). */
export function buildImportPlan(csv: Partial<Record<ImportTab, string>>): ImportPlan {
  const warnings: ImportWarning[] = [];
  const rowsRead = { seguimiento: 0, prospectos: 0, borradores: 0, historial: 0 };
  const unknownColumns: Record<ImportTab, string[]> = { seguimiento: [], prospectos: [], borradores: [], historial: [] };
  const drafts = new Map<string, Draft>();
  const events = new Map<string, CrmImportEvent>();
  const warn = (tab: ImportTab, row: number, message: string) => warnings.push({ tab, row, message });

  const addEvent = (e: Omit<CrmImportEvent, "externalKey">) => {
    const externalKey = [e.contactExternalKey, e.kind, e.occurredOn, e.kind === "radicado" ? normalize(e.radicado ?? "") : ""].join("|");
    const existing = events.get(externalKey);
    // Same event seen twice (Seguimiento + Historial): keep the richer values.
    events.set(externalKey, {
      externalKey,
      ...e,
      summary: e.summary ?? existing?.summary ?? null,
      gmailUrl: e.gmailUrl ?? existing?.gmailUrl ?? null,
      radicado: e.radicado ?? existing?.radicado ?? null,
    });
  };

  // Contacts: Seguimiento first, then Borradores, then Prospectos, so a
  // contact present in several tabs keeps its most advanced status.
  for (const tab of ["seguimiento", "borradores", "prospectos"] as const) {
    const text = csv[tab];
    if (!text) continue;
    const [header, ...rows] = parseCsv(text);
    if (!header) continue;
    const { index, unknown } = mapHeader(header, tab);
    unknownColumns[tab] = unknown;
    if (index.entity === undefined) {
      warn(tab, 0, "No encontré la columna de la entidad/institución: no se importa esta pestaña.");
      continue;
    }
    rows.forEach((cells, i) => {
      const rowNo = i + 1;
      rowsRead[tab]++;
      const get = (f: Field) => (index[f] === undefined ? "" : (cells[index[f]!] ?? "").trim());
      const entity = get("entity");
      if (!entity) {
        warn(tab, rowNo, "Fila sin entidad: se omite.");
        return;
      }
      const city = get("city");
      const key = contactKey(entity, city);
      const prev = drafts.get(key);
      const optional = (f: Field) => get(f) || undefined;
      const date = (f: Field, label: string) => {
        const raw = get(f);
        if (!raw) return undefined;
        const parsed = parseDate(raw);
        if (!parsed) warn(tab, rowNo, `${label} no es una fecha válida («${raw}»): se deja vacía.`);
        return parsed ?? undefined;
      };

      const sector = sectorFrom(get("sector"), entity);
      if (sector.inferred && !prev) warn(tab, rowNo, `Sector inferido como ${sector.sector} para «${entity}»: revísalo.`);
      const status = statusFrom(get("status"), tab);
      if (get("status") && !status) warn(tab, rowNo, `Estado no reconocido («${get("status")}»): se usa el de la pestaña.`);

      let email = optional("email");
      if (email && !EMAIL.test(email)) {
        warn(tab, rowNo, "Correo con formato inválido: se omite.");
        email = undefined;
      }
      let gmailUrl = optional("gmail");
      if (gmailUrl && !gmailUrl.startsWith("https://mail.google.com/")) {
        warn(tab, rowNo, "El enlace no es de Gmail: se omite.");
        gmailUrl = undefined;
      }

      const fields: Draft["fields"] = {
        entityName: entity,
        sector: sector.sector,
        entityType: optional("entityType"),
        personName: optional("person"),
        personRole: optional("role"),
        email,
        phone: optional("phone"),
        shippingAddress: optional("address"),
        country: optional("country") ?? "Colombia",
        department: optional("department"),
        city: city || undefined,
        status: status ?? (tab === "seguimiento" ? "enviado" : tab === "borradores" ? "borrador" : "prospecto"),
        tentativeDate: date("tentativeDate", "Fecha tentativa"),
        confirmedDate: date("confirmedDate", "Fecha confirmada"),
        responseSummary: optional("response"),
        radicado: optional("radicado"),
        gmailUrl,
        nextAction: optional("nextAction"),
        nextActionDate: date("nextActionDate", "Fecha de próxima acción"),
        notes: optional("notes"),
      };

      if (fields.confirmedDate && fields.status !== "confirmado") {
        warn(tab, rowNo, "Tiene fecha confirmada pero el estado no es «Confirmado»: se guarda como fecha tentativa.");
        fields.tentativeDate = fields.tentativeDate ?? fields.confirmedDate;
        fields.confirmedDate = undefined;
      }

      const sendDate = tab === "seguimiento" ? date("sentDate", "Fecha de envío") : undefined;
      if (tab === "seguimiento" && !sendDate) warn(tab, rowNo, `«${entity}» no tiene fecha de envío.`);

      if (!prev) {
        drafts.set(key, { key, sourceTab: tab, fields, sends: sendDate ? [{ date: sendDate, row: rowNo, bounced: status === "rebote" }] : [] });
        return;
      }
      if (prev.sourceTab !== tab && tab !== "seguimiento") {
        // Already known from a more advanced tab: only fill blanks.
        for (const [k, v] of Object.entries(fields) as [keyof Draft["fields"], unknown][]) {
          if (v !== undefined && prev.fields[k] === undefined) (prev.fields as Record<string, unknown>)[k] = v;
        }
        return;
      }
      // A second Seguimiento row for the same institution (e.g. a resend):
      // later non-empty values win, every send is kept.
      for (const [k, v] of Object.entries(fields) as [keyof Draft["fields"], unknown][]) {
        if (v !== undefined) (prev.fields as Record<string, unknown>)[k] = v;
      }
      if (sendDate) prev.sends.push({ date: sendDate, row: rowNo, bounced: status === "rebote" });
    });
  }

  // Sends from Seguimiento: the first is an "envío", the rest "reenvío".
  for (const draft of drafts.values()) {
    draft.sends.sort((a, b) => a.date.localeCompare(b.date));
    draft.sends.forEach((send, i) => {
      addEvent({
        contactExternalKey: draft.key,
        kind: i === 0 ? "envio" : "reenvio",
        occurredOn: send.date,
        summary: null,
        gmailUrl: i === draft.sends.length - 1 ? draft.fields.gmailUrl ?? null : null,
        radicado: null,
      });
      // That send bounced (its row's status says so): log the bounce too.
      if (send.bounced) {
        addEvent({ contactExternalKey: draft.key, kind: "rebote", occurredOn: send.date, summary: null, gmailUrl: null, radicado: null });
      }
    });
    if (draft.fields.radicado && draft.sends.length > 0) {
      addEvent({
        contactExternalKey: draft.key,
        kind: "radicado",
        occurredOn: draft.sends[draft.sends.length - 1].date,
        summary: null,
        gmailUrl: null,
        radicado: draft.fields.radicado,
      });
    }
  }

  // Historial: one event per row, attached by entity (+ city when given).
  const historial = csv.historial;
  if (historial) {
    const [header, ...rows] = parseCsv(historial);
    const { index, unknown } = header ? mapHeader(header, "historial") : { index: {}, unknown: [] };
    unknownColumns.historial = unknown;
    if (header && index.entity === undefined) warn("historial", 0, "No encontré la columna de la entidad: no se importa el historial.");
    else if (header) {
      rows.forEach((cells, i) => {
        const rowNo = i + 1;
        rowsRead.historial++;
        const get = (f: Field) => (index[f] === undefined ? "" : (cells[index[f]!] ?? "").trim());
        const entity = get("entity");
        const city = get("city");
        let key = contactKey(entity, city);
        if (!drafts.has(key)) {
          // No city in Historial: match the one contact with that entity name.
          const byName = [...drafts.values()].filter((d) => normalize(d.fields.entityName) === normalize(entity));
          if (byName.length === 1) key = byName[0].key;
          else {
            warn("historial", rowNo, byName.length > 1
              ? `«${entity}» existe en varias ciudades: agrega la ciudad en el historial.`
              : `«${entity}» no está en Seguimiento, Prospectos ni Borradores: se omite.`);
            return;
          }
        }
        const kind = eventKindFrom(get("eventKind"));
        const occurredOn = parseDate(get("eventDate"));
        if (!kind || !occurredOn) {
          warn("historial", rowNo, `Evento sin tipo o fecha reconocible («${get("eventKind")}», «${get("eventDate")}»): se omite.`);
          return;
        }
        let gmailUrl: string | null = get("gmail") || null;
        if (gmailUrl && !gmailUrl.startsWith("https://mail.google.com/")) gmailUrl = null;
        addEvent({
          contactExternalKey: key,
          kind,
          occurredOn,
          summary: get("eventDetail") || get("response") || get("notes") || null,
          gmailUrl,
          radicado: get("radicado") || null,
        });
      });
    }
  }

  const contacts: CrmImportContact[] = [...drafts.values()].map((d) => ({
    externalKey: d.key,
    sourceTab: d.sourceTab as CrmImportContact["sourceTab"],
    fields: d.fields,
  }));
  const eventList = [...events.values()];
  const contacted = new Set(eventList.filter((e) => e.kind === "envio" || e.kind === "reenvio").map((e) => e.contactExternalKey));

  return {
    contacts,
    events: eventList,
    warnings,
    summary: {
      contactedContacts: contacted.size,
      sends: eventList.filter((e) => e.kind === "envio" || e.kind === "reenvio").length,
      prospects: contacts.filter((c) => c.fields.status === "prospecto").length,
      drafts: contacts.filter((c) => c.fields.status === "borrador").length,
      rowsRead,
      unknownColumns,
    },
  };
}
