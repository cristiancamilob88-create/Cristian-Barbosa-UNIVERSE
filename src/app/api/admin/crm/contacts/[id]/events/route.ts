import { NextResponse, type NextRequest } from "next/server";
import { withTransaction } from "@/server/db/transaction";
import { requireAdminApiMutation } from "@/server/admin/auth";
import { isCheckViolation, isUuid, parseJsonBody } from "@/server/admin/crmApi";
import { addCrmEvent, getCrmContact } from "@/server/db/repositories/crm";
import { crmEventCreateSchema } from "@/lib/crm";

/** Log a send, reply, bounce, resend, radicado, call or note in a contact's history. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdminApiMutation(request);
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ ok: false, error: "No existe." }, { status: 404 });

  const body = await parseJsonBody(request, crmEventCreateSchema);
  if (!body.ok) return body.response;

  try {
    const event = await withTransaction(async (client) => {
      if (!(await getCrmContact(client, id))) return null;
      return addCrmEvent(client, id, body.data);
    });
    if (!event) return NextResponse.json({ ok: false, error: "No existe." }, { status: 404 });
    return NextResponse.json({ ok: true, data: event }, { status: 201 });
  } catch (err) {
    if (isCheckViolation(err)) return NextResponse.json({ ok: false, error: "Datos inválidos." }, { status: 400 });
    throw err;
  }
}
