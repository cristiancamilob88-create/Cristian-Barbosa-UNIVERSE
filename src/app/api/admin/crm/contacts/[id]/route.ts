import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "@/server/db/pool";
import { withTransaction } from "@/server/db/transaction";
import { requireAdminApiMutation, requireAdminApiSession } from "@/server/admin/auth";
import { colombiaToday, isCheckViolation, isUuid, parseJsonBody } from "@/server/admin/crmApi";
import { getCrmContact, updateCrmContact } from "@/server/db/repositories/crm";
import { confirmedDateError, crmContactPatchSchema } from "@/lib/crm";

type Params = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ ok: false, error: "No existe." }, { status: 404 });

/** One contact's card + its full history. Admin session only. */
export async function GET(request: NextRequest, { params }: Params) {
  const denied = requireAdminApiSession(request);
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return notFound();

  const data = await getCrmContact(getPool(), id);
  if (!data) return notFound();
  return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
}

/** Update status, next step, dates, response, radicado… A status change is logged in the history. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const denied = requireAdminApiMutation(request);
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return notFound();

  const body = await parseJsonBody(request, crmContactPatchSchema);
  if (!body.ok) return body.response;

  try {
    const result = await withTransaction(async (client) => {
      const current = await getCrmContact(client, id);
      if (!current) return { kind: "missing" as const };
      const status = body.data.status ?? current.contact.status;
      const confirmedDate = body.data.confirmedDate !== undefined ? body.data.confirmedDate : current.contact.confirmedDate;
      const conflict = confirmedDateError(status, confirmedDate);
      if (conflict) return { kind: "conflict" as const, conflict };
      const contact = await updateCrmContact(client, id, body.data, colombiaToday());
      return { kind: "ok" as const, contact };
    });
    if (result.kind === "missing") return notFound();
    if (result.kind === "conflict") return NextResponse.json({ ok: false, error: result.conflict }, { status: 400 });
    return NextResponse.json({ ok: true, data: result.contact });
  } catch (err) {
    if (isCheckViolation(err)) return NextResponse.json({ ok: false, error: "Datos inválidos." }, { status: 400 });
    throw err;
  }
}
