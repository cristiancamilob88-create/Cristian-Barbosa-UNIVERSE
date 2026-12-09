"use client";

import { useState, type FormEvent } from "react";
import {
  CRM_SECTOR_LABEL,
  CRM_SECTORS,
  CRM_STATUS_LABEL,
  CRM_STATUSES,
  confirmedDateError,
  type CrmContact,
  type CrmContactPatch,
} from "@/lib/crm";
import { buttonClass, inputClass, labelClass } from "./ui";

type FieldKey = Exclude<keyof CrmContactPatch, "sector" | "status">;

const TEXT_FIELDS: { key: FieldKey; label: string; type?: "date" | "textarea" | "email" | "url"; wide?: boolean }[] = [
  { key: "entityName", label: "Institución" },
  { key: "entityType", label: "Tipo de entidad (alcaldía, colegio…)" },
  { key: "personName", label: "Persona / contacto" },
  { key: "personRole", label: "Cargo o dependencia" },
  { key: "email", label: "Correo", type: "email" },
  { key: "phone", label: "Teléfono" },
  { key: "shippingAddress", label: "Dirección exacta de envío", wide: true },
  { key: "country", label: "País" },
  { key: "department", label: "Departamento" },
  { key: "city", label: "Ciudad" },
  { key: "nextAction", label: "Próxima acción", wide: true },
  { key: "nextActionDate", label: "Fecha de la próxima acción", type: "date" },
  { key: "tentativeDate", label: "Fecha tentativa (no es contratación)", type: "date" },
  { key: "confirmedDate", label: "Fecha confirmada (solo si está confirmado)", type: "date" },
  { key: "radicado", label: "Radicado" },
  { key: "gmailUrl", label: "Enlace al hilo de Gmail", type: "url", wide: true },
  { key: "responseSummary", label: "Respuesta recibida", type: "textarea", wide: true },
  { key: "notes", label: "Notas", type: "textarea", wide: true },
];

/** Form values: every field as a string ("" = empty). */
type Values = Record<FieldKey, string> & { sector: string; status: string };

function valuesFrom(contact?: CrmContact): Values {
  const v = {} as Values;
  for (const f of TEXT_FIELDS) v[f.key] = (contact?.[f.key as keyof CrmContact] as string | null | undefined) ?? "";
  v.country = contact?.country ?? "Colombia";
  v.sector = contact?.sector ?? "publico";
  v.status = contact?.status ?? "prospecto";
  return v;
}

/** Only the fields that changed, with "" sent as null (cleared). */
function patchFrom(values: Values, contact?: CrmContact): CrmContactPatch {
  const initial = valuesFrom(contact);
  const patch: Record<string, string | null> = {};
  for (const key of Object.keys(values) as (keyof Values)[]) {
    if (contact && values[key] === initial[key]) continue;
    const value = values[key].trim();
    if (!contact && value === "") continue;
    patch[key] = value === "" ? null : value;
  }
  return patch as CrmContactPatch;
}

export function ContactForm({
  contact,
  submitLabel,
  onSubmit,
}: {
  contact?: CrmContact;
  submitLabel: string;
  onSubmit: (patch: CrmContactPatch) => Promise<void>;
}) {
  const [values, setValues] = useState<Values>(() => valuesFrom(contact));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const conflict = confirmedDateError(values.status as CrmContact["status"], values.confirmedDate || null);
    if (conflict) {
      setMessage({ tone: "error", text: conflict });
      return;
    }
    const patch = patchFrom(values, contact);
    if (Object.keys(patch).length === 0) {
      setMessage({ tone: "ok", text: "No hay cambios." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await onSubmit(patch);
      setMessage({ tone: "ok", text: "Guardado." });
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "No se pudo guardar." });
    } finally {
      setBusy(false);
    }
  }

  const set = (key: keyof Values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <label className={labelClass}>
        Estado
        <select className={inputClass} value={values.status} onChange={set("status")}>
          {CRM_STATUSES.map((s) => (
            <option key={s} value={s}>
              {CRM_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Sector
        <select className={inputClass} value={values.sector} onChange={set("sector")}>
          {CRM_SECTORS.map((s) => (
            <option key={s} value={s}>
              {CRM_SECTOR_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      {TEXT_FIELDS.map((f) => (
        <label key={f.key} className={`${labelClass} ${f.wide ? "sm:col-span-2" : ""}`}>
          {f.label}
          {f.type === "textarea" ? (
            <textarea className={inputClass} rows={3} value={values[f.key]} onChange={set(f.key)} />
          ) : (
            <input
              className={inputClass}
              type={f.type ?? "text"}
              value={values[f.key]}
              onChange={set(f.key)}
              required={f.key === "entityName"}
              placeholder={f.key === "gmailUrl" ? "https://mail.google.com/…" : undefined}
            />
          )}
        </label>
      ))}
      <div className="flex items-center gap-4 sm:col-span-2">
        <button type="submit" className={buttonClass} disabled={busy}>
          {busy ? "Guardando…" : submitLabel}
        </button>
        {message && <p className={`text-sm ${message.tone === "error" ? "text-rust" : "text-[#7bd88f]"}`}>{message.text}</p>}
      </div>
    </form>
  );
}
