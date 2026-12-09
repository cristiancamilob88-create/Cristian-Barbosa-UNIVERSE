import { z } from "zod";

/**
 * CRM · Presentaciones — the contract shared by the admin panel
 * (src/app/admin/(dashboard)/crm), its private API (/api/admin/crm/*)
 * and the repository (src/server/db/repositories/crm.ts). Labels,
 * statuses and validation live here once so the three can't drift.
 * No server-only import: the panel's client components use the labels.
 * See docs/CRM_PRESENTACIONES.md.
 */

export const CRM_STATUSES = [
  "prospecto",
  "borrador",
  "enviado",
  "rebote",
  "respuesta",
  "en_conversacion",
  "fecha_tentativa",
  "confirmado",
  "descartado",
] as const;
export type CrmStatus = (typeof CRM_STATUSES)[number];

export const CRM_STATUS_LABEL: Record<CrmStatus, string> = {
  prospecto: "Prospecto sin contactar",
  borrador: "Borrador sin enviar",
  enviado: "Enviado, esperando respuesta",
  rebote: "Rebotó",
  respuesta: "Respondió: nos toca actuar",
  en_conversacion: "En conversación",
  fecha_tentativa: "Fecha tentativa (no es contratación)",
  confirmado: "Confirmado",
  descartado: "Descartado",
};

export const CRM_EVENT_KINDS = ["envio", "respuesta", "rebote", "reenvio", "radicado", "llamada", "nota", "borrador", "cambio_estado"] as const;
export type CrmEventKind = (typeof CRM_EVENT_KINDS)[number];

export const CRM_EVENT_LABEL: Record<CrmEventKind, string> = {
  envio: "Envío",
  respuesta: "Respuesta",
  rebote: "Rebote",
  reenvio: "Reenvío",
  radicado: "Radicado",
  llamada: "Llamada",
  nota: "Nota",
  borrador: "Borrador sin enviar",
  cambio_estado: "Cambio de estado",
};

export const CRM_SECTORS = ["publico", "privado"] as const;
export type CrmSector = (typeof CRM_SECTORS)[number];
export const CRM_SECTOR_LABEL: Record<CrmSector, string> = { publico: "Público", privado: "Privado" };

export interface CrmContact {
  id: string;
  externalKey: string;
  entityName: string;
  sector: CrmSector;
  entityType: string | null;
  personName: string | null;
  personRole: string | null;
  email: string | null;
  phone: string | null;
  shippingAddress: string | null;
  country: string;
  department: string | null;
  city: string | null;
  status: CrmStatus;
  /** The Sheet's own words for the stage ("Derivado", "Acuse humano"…), set by the import. */
  sheetStatus: string | null;
  tentativeDate: string | null;
  confirmedDate: string | null;
  responseSummary: string | null;
  radicado: string | null;
  gmailUrl: string | null;
  nextAction: string | null;
  nextActionDate: string | null;
  notes: string | null;
  sourceTab: string | null;
  updatedAt: string;
}

export interface CrmEvent {
  id: string;
  contactId: string;
  kind: CrmEventKind;
  occurredOn: string;
  /** The address that email went to. */
  email: string | null;
  summary: string | null;
  gmailUrl: string | null;
  radicado: string | null;
}

export interface CrmWhatsNext {
  today: string;
  overdue: CrmContact[];
  upcoming: CrmContact[];
  pendingResponses: CrmContact[];
  /** Drafts written and waiting to be approved and sent by hand. */
  drafts: CrmContact[];
  confirmed: CrmContact[];
}

export interface CrmFilters {
  country?: string;
  city?: string;
  entity?: string;
  sector?: CrmSector;
  status?: CrmStatus;
}

// ---- Validation (used by the API routes; the DB re-checks the same rules) ----

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD).");
/** Only a Gmail link: never a javascript: or arbitrary URL rendered as a link in the panel. */
const gmailUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v.startsWith("https://mail.google.com/"), "El enlace debe ser de Gmail (https://mail.google.com/…).");
const text = (max: number) => z.string().trim().max(max);

export const crmContactPatchSchema = z
  .object({
    entityName: text(200).min(1),
    sector: z.enum(CRM_SECTORS),
    entityType: text(100).nullable(),
    personName: text(200).nullable(),
    personRole: text(200).nullable(),
    email: z.string().trim().email().max(200).nullable(),
    phone: text(50).nullable(),
    shippingAddress: text(500).nullable(),
    country: text(100).min(1),
    department: text(100).nullable(),
    city: text(100).nullable(),
    status: z.enum(CRM_STATUSES),
    tentativeDate: isoDate.nullable(),
    confirmedDate: isoDate.nullable(),
    responseSummary: text(2000).nullable(),
    radicado: text(100).nullable(),
    gmailUrl: gmailUrl.nullable(),
    nextAction: text(500).nullable(),
    nextActionDate: isoDate.nullable(),
    notes: text(4000).nullable(),
  })
  .partial()
  .strict();
export type CrmContactPatch = z.infer<typeof crmContactPatchSchema>;

export const crmContactCreateSchema = crmContactPatchSchema.required({ entityName: true });
export type CrmContactCreate = z.infer<typeof crmContactCreateSchema>;

export const crmEventCreateSchema = z
  .object({
    kind: z.enum(CRM_EVENT_KINDS).exclude(["cambio_estado"]),
    occurredOn: isoDate,
    email: z.string().trim().email().max(200).nullable().optional(),
    summary: text(2000).nullable().optional(),
    gmailUrl: gmailUrl.nullable().optional(),
    radicado: text(100).nullable().optional(),
  })
  .strict();
export type CrmEventCreate = z.infer<typeof crmEventCreateSchema>;

/**
 * A confirmed date only exists on a confirmed contact: a tentative date
 * is never a hire. Checked on the merged result of a patch, so changing
 * the status away from 'confirmado' must also clear the date.
 */
export function confirmedDateError(status: CrmStatus, confirmedDate: string | null | undefined): string | null {
  if (confirmedDate && status !== "confirmado") {
    return "Solo un contacto con estado «Confirmado» puede tener fecha confirmada. Una fecha tentativa va en «Fecha tentativa».";
  }
  return null;
}
