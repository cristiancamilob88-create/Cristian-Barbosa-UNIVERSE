"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorBlock, EmptyBlock, LoadingBlock } from "@/components/admin/states";
import { errorMessage, fetchCrmContacts, fetchWhatsNext } from "@/lib/adminCrm";
import {
  CRM_SECTOR_LABEL,
  CRM_SECTORS,
  CRM_STATUS_LABEL,
  CRM_STATUSES,
  type CrmContact,
  type CrmFilters,
  type CrmWhatsNext,
} from "@/lib/crm";
import { ContactRow, inputClass, labelClass } from "./ui";
import { ByCountry } from "./ByCountry";

type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

/** CRM · Presentaciones — opens on "Qué sigue"; "Por país" groups by country → city; "Todos" lists everything with filters. */
export function CrmHome() {
  const [view, setView] = useState<"next" | "countries" | "all">("next");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["next", "Qué sigue"],
            ["countries", "Por país"],
            ["all", "Todos los contactos"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            aria-pressed={view === key}
            className={`rounded px-3 py-1.5 text-sm transition-colors ${view === key ? "bg-ember text-ink" : "text-steel hover:text-chalk"}`}
          >
            {label}
          </button>
        ))}
        <Link href="/admin/crm/nuevo" className="ml-auto rounded border border-steel-dim/50 px-3 py-1.5 text-sm text-chalk hover:border-ember">
          + Nuevo seguimiento
        </Link>
      </div>
      {view === "next" ? <WhatsNext /> : view === "countries" ? <ByCountry /> : <AllContacts />}
    </div>
  );
}

function WhatsNext() {
  const [state, setState] = useState<Load<CrmWhatsNext>>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    fetchWhatsNext()
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch((err) => !cancelled && setState({ status: "error", message: errorMessage(err) }));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "loading") return <LoadingBlock />;
  if (state.status === "error") return <ErrorBlock message={state.message} />;
  const { today, overdue, upcoming, pendingResponses, drafts, confirmed } = state.data;

  const section = (title: string, note: string, rows: CrmContact[], empty: string) => (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="font-display text-xl font-black uppercase tracking-tight text-chalk">
          {title} <span className="text-steel">({rows.length})</span>
        </h2>
        <p className="text-xs text-steel">{note}</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-steel-dim">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((c) => (
            <ContactRow key={c.id} contact={c} today={today} />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="flex flex-col gap-10">
      {section("Acciones vencidas", "La fecha de la próxima acción ya pasó.", overdue, "Nada vencido.")}
      {section("Respuestas pendientes de acción", "Respondieron y nos toca a nosotros.", pendingResponses, "No hay respuestas esperando acción.")}
      {section(
        "Borradores sin enviar",
        "Correos escritos que esperan tu aprobación para enviarlos a mano desde Gmail.",
        drafts,
        "No hay borradores pendientes.",
      )}
      {section("Próximas acciones", "En los próximos 14 días.", upcoming, "Nada programado para las próximas dos semanas.")}
      {section(
        "Fechas confirmadas",
        "Solo contratación confirmada. Una fecha tentativa no aparece aquí.",
        confirmed,
        "Todavía no hay fechas confirmadas.",
      )}
    </div>
  );
}

function AllContacts() {
  const [filters, setFilters] = useState<CrmFilters>({});
  const [entityInput, setEntityInput] = useState("");
  const [state, setState] = useState<Load<{ contacts: CrmContact[]; places: { countries: string[]; cities: string[] } }>>({
    status: "loading",
  });
  const [places, setPlaces] = useState<{ countries: string[]; cities: string[] }>({ countries: [], cities: [] });

  useEffect(() => {
    let cancelled = false;
    fetchCrmContacts(filters)
      .then((data) => {
        if (cancelled) return;
        setState({ status: "ready", data });
        setPlaces(data.places);
      })
      .catch((err) => !cancelled && setState({ status: "error", message: errorMessage(err) }));
    return () => {
      cancelled = true;
    };
  }, [filters]);

  // The entity search waits until typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setFilters((f) => ({ ...f, entity: entityInput.trim() || undefined })), 400);
    return () => clearTimeout(timer);
  }, [entityInput]);

  const select = (key: keyof CrmFilters, label: string, options: [string, string][]) => (
    <label className={labelClass}>
      {label}
      <select
        className={inputClass}
        value={filters[key] ?? ""}
        onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value || undefined }))}
      >
        <option value="">Todos</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {select("country", "País", places.countries.map((c) => [c, c]))}
        {select("city", "Ciudad", places.cities.map((c) => [c, c]))}
        <label className={labelClass}>
          Entidad o persona
          <input className={inputClass} value={entityInput} onChange={(e) => setEntityInput(e.target.value)} placeholder="Buscar…" />
        </label>
        {select("sector", "Sector", CRM_SECTORS.map((s) => [s, CRM_SECTOR_LABEL[s]]))}
        {select("status", "Estado", CRM_STATUSES.map((s) => [s, CRM_STATUS_LABEL[s]]))}
      </div>
      {state.status === "loading" && <LoadingBlock />}
      {state.status === "error" && <ErrorBlock message={state.message} />}
      {state.status === "ready" &&
        (state.data.contacts.length === 0 ? (
          <EmptyBlock message="Ningún contacto con esos filtros." />
        ) : (
          <>
            <p className="text-xs text-steel">{state.data.contacts.length} contactos</p>
            <ul className="flex flex-col gap-2">
              {state.data.contacts.map((c) => (
                <ContactRow key={c.id} contact={c} />
              ))}
            </ul>
          </>
        ))}
    </div>
  );
}
