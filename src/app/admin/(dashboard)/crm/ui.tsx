"use client";

import Link from "next/link";
import { CRM_SECTOR_LABEL, CRM_STATUS_LABEL, type CrmContact, type CrmStatus } from "@/lib/crm";

/** Pieces shared by the CRM · Presentaciones screens. */

const STATUS_TONE: Record<CrmStatus, string> = {
  prospecto: "border-steel-dim/60 text-steel",
  borrador: "border-steel-dim/60 text-steel",
  enviado: "border-tide/60 text-tide",
  rebote: "border-rust/70 text-rust",
  respuesta: "border-ember/70 text-ember",
  en_conversacion: "border-tide/60 text-tide",
  fecha_tentativa: "border-[#ffc857]/60 text-[#ffc857]",
  confirmado: "border-[#7bd88f]/70 text-[#7bd88f]",
  descartado: "border-steel-dim/40 text-steel-dim",
};

export function StatusBadge({ status }: { status: CrmStatus }) {
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs ${STATUS_TONE[status]}`}>{CRM_STATUS_LABEL[status]}</span>
  );
}

/** "2026-12-20" → "20 dic 2026", read as a calendar date (no timezone shift). */
export function formatDay(day: string | null): string {
  if (!day) return "—";
  const [y, m, d] = day.split("-").map(Number);
  const month = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"].at(m - 1);
  return `${d} ${month} ${y}`;
}

export function ContactRow({ contact, today }: { contact: CrmContact; today?: string }) {
  const overdue = Boolean(today && contact.nextActionDate && contact.nextActionDate < today && contact.status !== "descartado");
  return (
    <li>
      <Link
        href={`/admin/crm/${contact.id}`}
        className="flex flex-col gap-2 rounded border border-steel-dim/40 bg-ink-raised px-4 py-3 transition-colors hover:border-ember sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="flex flex-col gap-1">
          <span className="font-semibold text-chalk">{contact.entityName}</span>
          <span className="text-xs text-steel">
            {[contact.city, contact.country].filter(Boolean).join(", ")} · {CRM_SECTOR_LABEL[contact.sector]}
            {contact.personName ? ` · ${contact.personName}` : ""}
            {contact.email ? ` · ${contact.email}` : ""}
          </span>
        </span>
        <span className="flex flex-col items-start gap-1 sm:items-end">
          <span className="flex items-center gap-2">
            {contact.sheetStatus && <span className="text-xs text-steel">«{contact.sheetStatus}»</span>}
            <StatusBadge status={contact.status} />
          </span>
          {contact.status === "confirmado" && contact.confirmedDate ? (
            <span className="text-xs text-[#7bd88f]">Fecha confirmada: {formatDay(contact.confirmedDate)}</span>
          ) : contact.nextAction || contact.nextActionDate ? (
            <span className={`text-xs ${overdue ? "font-semibold text-rust" : "text-steel"}`}>
              {overdue ? "Vencida: " : ""}
              {contact.nextAction ?? "Próxima acción"} · {formatDay(contact.nextActionDate)}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

export const inputClass =
  "w-full rounded border border-steel-dim/50 bg-ink px-3 py-2 text-sm text-chalk placeholder:text-steel-dim focus:border-ember focus:outline-none";
export const labelClass = "flex flex-col gap-1 text-xs text-steel";
export const buttonClass =
  "rounded bg-ember px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-chalk disabled:cursor-not-allowed disabled:opacity-60";
