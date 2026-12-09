import type { CrmContact, CrmContactCreate, CrmContactPatch, CrmEvent, CrmEventCreate, CrmFilters, CrmWhatsNext } from "./crm";

/**
 * Browser-side calls to /api/admin/crm/* (CRM · Presentaciones). Same
 * posture as src/lib/adminContacts.ts: the httpOnly admin cookie goes
 * along automatically (same-origin), nothing is cached, and errors
 * surface as a message the panel can show.
 */

export class AdminCrmApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "AdminCrmApiError";
    this.status = status;
  }
}

async function call<T>(path: string, init?: { method: string; body: unknown }): Promise<T> {
  const res = await fetch(path, {
    cache: "no-store",
    method: init?.method ?? "GET",
    headers: init ? { "Content-Type": "application/json" } : undefined,
    body: init ? JSON.stringify(init.body) : undefined,
  });
  let body: { ok?: boolean; error?: string; data?: T } = {};
  try {
    body = await res.json();
  } catch {
    // !res.ok below still produces a useful error
  }
  if (!res.ok || body.ok !== true) {
    throw new AdminCrmApiError(res.status, body.error ?? `La solicitud falló (${res.status}).`);
  }
  return body.data as T;
}

export const fetchWhatsNext = () => call<CrmWhatsNext>("/api/admin/crm/whats-next");

export function fetchCrmContacts(filters: CrmFilters) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
  return call<{ contacts: CrmContact[]; places: { countries: string[]; cities: string[] } }>(`/api/admin/crm/contacts?${query}`);
}

export const fetchCrmContact = (id: string) =>
  call<{ contact: CrmContact; events: CrmEvent[] }>(`/api/admin/crm/contacts/${encodeURIComponent(id)}`);

export const createCrmContact = (input: CrmContactCreate) =>
  call<CrmContact>("/api/admin/crm/contacts", { method: "POST", body: input });

export const updateCrmContact = (id: string, patch: CrmContactPatch) =>
  call<CrmContact>(`/api/admin/crm/contacts/${encodeURIComponent(id)}`, { method: "PATCH", body: patch });

export const addCrmEvent = (id: string, event: CrmEventCreate) =>
  call<CrmEvent>(`/api/admin/crm/contacts/${encodeURIComponent(id)}/events`, { method: "POST", body: event });

export function errorMessage(err: unknown): string {
  return err instanceof AdminCrmApiError ? err.message : "Error inesperado. Intenta de nuevo.";
}
