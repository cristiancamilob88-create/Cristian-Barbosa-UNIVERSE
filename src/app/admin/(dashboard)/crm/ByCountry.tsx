"use client";

import { useEffect, useMemo, useState } from "react";
import { ErrorBlock, EmptyBlock, LoadingBlock } from "@/components/admin/states";
import { errorMessage, fetchCrmContacts } from "@/lib/adminCrm";
import { CRM_SECTOR_LABEL, CRM_SECTORS, type CrmContact, type CrmSector } from "@/lib/crm";
import { ContactRow } from "./ui";

/**
 * "Por país" (Cristian, 2026-12-09: "abro Colombia, están estas
 * ciudades… abro México…"): one block per country, and inside it the
 * cities with their institutions and where each one stands. Built for
 * the outreach to grow country by country, public sector first.
 */
export function ByCountry() {
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; contacts: CrmContact[] }>({
    status: "loading",
  });
  const [country, setCountry] = useState<string | null>(null);
  const [sector, setSector] = useState<CrmSector | "">("");

  useEffect(() => {
    let cancelled = false;
    fetchCrmContacts({})
      .then((data) => !cancelled && setState({ status: "ready", contacts: data.contacts }))
      .catch((err) => !cancelled && setState({ status: "error", message: errorMessage(err) }));
    return () => {
      cancelled = true;
    };
  }, []);

  const countries = useMemo(() => {
    if (state.status !== "ready") return [];
    const map = new Map<string, CrmContact[]>();
    for (const c of state.contacts) {
      if (sector && c.sector !== sector) continue;
      map.set(c.country, [...(map.get(c.country) ?? []), c]);
    }
    return [...map.entries()]
      .map(([name, contacts]) => ({
        name,
        contacts,
        written: contacts.filter((c) => !["prospecto", "borrador"].includes(c.status)).length,
        ourMove: contacts.filter((c) => c.status === "respuesta" || c.status === "borrador").length,
        cities: new Set(contacts.map((c) => c.city ?? "Sin ciudad")).size,
      }))
      .sort((a, b) => b.contacts.length - a.contacts.length || a.name.localeCompare(b.name));
  }, [state, sector]);

  if (state.status === "loading") return <LoadingBlock />;
  if (state.status === "error") return <ErrorBlock message={state.message} />;
  if (state.contacts.length === 0) return <EmptyBlock message="Todavía no hay contactos." />;

  const selected = countries.find((c) => c.name === country) ?? null;
  const cities = selected
    ? [...selected.contacts.reduce((map, c) => map.set(c.city ?? "Sin ciudad", [...(map.get(c.city ?? "Sin ciudad") ?? []), c]), new Map<string, CrmContact[]>())]
        .sort((a, b) => a[0].localeCompare(b[0]))
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-steel">Sector:</span>
        {(["", ...CRM_SECTORS] as const).map((s) => (
          <button
            key={s || "todos"}
            type="button"
            onClick={() => setSector(s)}
            aria-pressed={sector === s}
            className={`rounded px-3 py-1 ${sector === s ? "bg-chalk text-ink" : "text-steel hover:text-chalk"}`}
          >
            {s ? CRM_SECTOR_LABEL[s] : "Todos"}
          </button>
        ))}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {countries.map((c) => (
          <li key={c.name}>
            <button
              type="button"
              onClick={() => setCountry(country === c.name ? null : c.name)}
              aria-expanded={country === c.name}
              className={`flex w-full flex-col items-start gap-1 rounded border px-4 py-3 text-left transition-colors ${
                country === c.name ? "border-ember bg-ink-raised" : "border-steel-dim/40 bg-ink-raised hover:border-ember"
              }`}
            >
              <span className="font-display text-lg font-black uppercase tracking-tight text-chalk">CRM {c.name}</span>
              <span className="text-xs text-steel">
                {c.contacts.length} instituciones · {c.cities} {c.cities === 1 ? "ciudad" : "ciudades"} · {c.written} contactadas
              </span>
              {c.ourMove > 0 && <span className="text-xs text-ember">{c.ourMove} esperan una acción nuestra</span>}
            </button>
          </li>
        ))}
      </ul>

      {selected && (
        <section className="flex flex-col gap-6">
          <h2 className="font-display text-2xl font-black uppercase tracking-tight text-chalk">CRM {selected.name}</h2>
          {cities.map(([city, contacts]) => (
            <div key={city} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-chalk">
                {city} <span className="text-steel">({contacts.length})</span>
              </h3>
              <ul className="flex flex-col gap-2">
                {contacts.map((c) => (
                  <ContactRow key={c.id} contact={c} />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
