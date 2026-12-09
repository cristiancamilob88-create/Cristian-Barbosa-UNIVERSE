import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getPool } from "@/server/db/pool";
import { withTransaction } from "@/server/db/transaction";
import { requireAdminApiMutation, requireAdminApiSession } from "@/server/admin/auth";
import { isCheckViolation, parseJsonBody } from "@/server/admin/crmApi";
import { createCrmContact, listCrmContacts, listCrmPlaces } from "@/server/db/repositories/crm";
import { CRM_SECTORS, CRM_STATUSES, confirmedDateError, crmContactCreateSchema } from "@/lib/crm";

const filtersSchema = z.object({
  country: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  entity: z.string().trim().max(100).optional(),
  sector: z.enum(CRM_SECTORS).optional(),
  status: z.enum(CRM_STATUSES).optional(),
});

/** List with filters (país, ciudad, entidad, sector, estado) + the filter options. Admin session only. */
export async function GET(request: NextRequest) {
  const denied = requireAdminApiSession(request);
  if (denied) return denied;

  const raw = Object.fromEntries([...request.nextUrl.searchParams].filter(([, v]) => v !== ""));
  const filters = filtersSchema.safeParse(raw);
  if (!filters.success) {
    return NextResponse.json({ ok: false, error: "Filtro inválido." }, { status: 400 });
  }

  const pool = getPool();
  const contacts = await listCrmContacts(pool, filters.data);
  const places = await listCrmPlaces(pool);
  return NextResponse.json({ ok: true, data: { contacts, places } }, { headers: { "Cache-Control": "no-store" } });
}

/** "Registrar un nuevo seguimiento": a contact created from the panel. */
export async function POST(request: NextRequest) {
  const denied = requireAdminApiMutation(request);
  if (denied) return denied;

  const body = await parseJsonBody(request, crmContactCreateSchema);
  if (!body.ok) return body.response;
  const conflict = confirmedDateError(body.data.status ?? "prospecto", body.data.confirmedDate);
  if (conflict) return NextResponse.json({ ok: false, error: conflict }, { status: 400 });

  try {
    const contact = await withTransaction((client) => createCrmContact(client, body.data));
    return NextResponse.json({ ok: true, data: contact }, { status: 201 });
  } catch (err) {
    if (isCheckViolation(err)) return NextResponse.json({ ok: false, error: "Datos inválidos." }, { status: 400 });
    throw err;
  }
}
