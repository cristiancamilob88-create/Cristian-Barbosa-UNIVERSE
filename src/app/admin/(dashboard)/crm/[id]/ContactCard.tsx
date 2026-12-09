"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ErrorBlock, LoadingBlock } from "@/components/admin/states";
import { addCrmEvent, errorMessage, fetchCrmContact, updateCrmContact } from "@/lib/adminCrm";
import { CRM_EVENT_KINDS, CRM_EVENT_LABEL, CRM_SECTOR_LABEL, type CrmContact, type CrmEvent, type CrmEventCreate } from "@/lib/crm";
import { colombiaToday } from "@/config/upcomingShows";
import { ContactForm } from "../ContactForm";
import { StatusBadge, buttonClass, formatDay, inputClass, labelClass } from "../ui";

type Data = { contact: CrmContact; events: CrmEvent[] };

/** One contact: the card, editing, and its history (each send, reply, bounce, resend…). */
export function ContactCard({ id }: { id: string }) {
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: Data }>({
    status: "loading",
  });

  const load = useCallback(
    () =>
      fetchCrmContact(id)
        .then((data) => setState({ status: "ready", data }))
        .catch((err) => setState({ status: "error", message: errorMessage(err) })),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (state.status === "loading") return <LoadingBlock />;
  if (state.status === "error") return <ErrorBlock message={state.message} />;
  const { contact, events } = state.data;

  const facts: [string, string | null][] = [
    ["Institución", contact.entityName],
    ["Persona / contacto", [contact.personName, contact.personRole].filter(Boolean).join(" · ") || null],
    ["Correo", contact.email],
    ["Teléfono", contact.phone],
    ["Dirección exacta de envío", contact.shippingAddress],
    ["Lugar", [contact.city, contact.department, contact.country].filter(Boolean).join(", ")],
    ["Sector", CRM_SECTOR_LABEL[contact.sector]],
    ["Estado en la hoja", contact.sheetStatus],
    ["Fecha tentativa", contact.tentativeDate ? `${formatDay(contact.tentativeDate)} (no es contratación)` : null],
    ["Fecha confirmada", contact.confirmedDate ? formatDay(contact.confirmedDate) : null],
    ["Respuesta", contact.responseSummary],
    ["Radicado", contact.radicado],
    ["Próxima acción", contact.nextAction ? `${contact.nextAction} · ${formatDay(contact.nextActionDate)}` : null],
  ];

  return (
    <div className="flex flex-col gap-10">
      <Link href="/admin/crm" className="text-sm text-steel hover:text-chalk">
        ← Volver a Qué sigue
      </Link>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-2xl font-black uppercase tracking-tight text-chalk">{contact.entityName}</h2>
          <StatusBadge status={contact.status} />
        </div>
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-steel">{label}</dt>
              <dd className="text-sm text-chalk">{value || "—"}</dd>
            </div>
          ))}
          <div>
            <dt className="text-xs text-steel">Hilo en Gmail</dt>
            <dd className="text-sm">
              {contact.gmailUrl ? (
                <a href={contact.gmailUrl} target="_blank" rel="noopener noreferrer" className="text-ember underline underline-offset-4">
                  Abrir en Gmail ↗
                </a>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col gap-4">
        <h3 className="font-display text-lg font-black uppercase tracking-tight text-chalk">Historial</h3>
        <EventForm id={id} onAdded={load} />
        {events.length === 0 ? (
          <p className="text-sm text-steel-dim">Sin movimientos registrados.</p>
        ) : (
          <ol className="flex flex-col gap-2 border-l border-steel-dim/40 pl-4">
            {events.map((e) => (
              <li key={e.id} className="text-sm">
                <span className="text-steel">{formatDay(e.occurredOn)}</span> ·{" "}
                <span className="font-semibold text-chalk">{CRM_EVENT_LABEL[e.kind]}</span>
                {e.email ? <span className="text-chalk"> → {e.email}</span> : null}
                {e.summary ? <span className="whitespace-pre-line text-steel"> · {e.summary}</span> : null}
                {e.radicado ? <span className="text-steel"> · Radicado {e.radicado}</span> : null}
                {e.gmailUrl ? (
                  <>
                    {" "}
                    ·{" "}
                    <a href={e.gmailUrl} target="_blank" rel="noopener noreferrer" className="text-ember underline underline-offset-4">
                      Gmail ↗
                    </a>
                  </>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h3 className="font-display text-lg font-black uppercase tracking-tight text-chalk">Actualizar</h3>
        <ContactForm
          key={contact.updatedAt}
          contact={contact}
          submitLabel="Guardar cambios"
          onSubmit={async (patch) => {
            await updateCrmContact(id, patch).catch((err) => {
              throw new Error(errorMessage(err));
            });
            await load();
          }}
        />
      </section>
    </div>
  );
}

const MANUAL_KINDS = CRM_EVENT_KINDS.filter((k) => k !== "cambio_estado") as CrmEventCreate["kind"][];

function EventForm({ id, onAdded }: { id: string; onAdded: () => Promise<unknown> }) {
  const [kind, setKind] = useState<CrmEventCreate["kind"]>("envio");
  const [occurredOn, setOccurredOn] = useState(() => colombiaToday());
  const [summary, setSummary] = useState("");
  const [radicado, setRadicado] = useState("");
  const [email, setEmail] = useState("");
  const [gmailUrl, setGmailUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await addCrmEvent(id, {
        kind,
        occurredOn,
        summary: summary.trim() || null,
        radicado: radicado.trim() || null,
        gmailUrl: gmailUrl.trim() || null,
        email: email.trim() || null,
      });
      setSummary("");
      setEmail("");
      setRadicado("");
      setGmailUrl("");
      await onAdded();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded border border-steel-dim/40 bg-ink-raised p-4 sm:grid-cols-5">
      <label className={labelClass}>
        Movimiento
        <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as CrmEventCreate["kind"])}>
          {MANUAL_KINDS.map((k) => (
            <option key={k} value={k}>
              {CRM_EVENT_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Fecha
        <input className={inputClass} type="date" value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} required />
      </label>
      <label className={labelClass}>
        Correo usado
        <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="a quién se envió" />
      </label>
      <label className={`${labelClass} sm:col-span-2`}>
        Detalle
        <input className={inputClass} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Qué pasó" />
      </label>
      <label className={labelClass}>
        Radicado
        <input className={inputClass} value={radicado} onChange={(e) => setRadicado(e.target.value)} />
      </label>
      <label className={`${labelClass} sm:col-span-3`}>
        Enlace de Gmail
        <input className={inputClass} type="url" value={gmailUrl} onChange={(e) => setGmailUrl(e.target.value)} placeholder="https://mail.google.com/…" />
      </label>
      <div className="flex items-end">
        <button type="submit" className={buttonClass} disabled={busy}>
          {busy ? "Guardando…" : "Registrar"}
        </button>
      </div>
      {error && <p className="text-sm text-rust sm:col-span-5">{error}</p>}
    </form>
  );
}
