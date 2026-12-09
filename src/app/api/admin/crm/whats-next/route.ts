import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "@/server/db/pool";
import { requireAdminApiSession } from "@/server/admin/auth";
import { colombiaToday } from "@/server/admin/crmApi";
import { getCrmWhatsNext } from "@/server/db/repositories/crm";

/** "Qué sigue" — CRM · Presentaciones' landing view. Admin session only. */
export async function GET(request: NextRequest) {
  const denied = requireAdminApiSession(request);
  if (denied) return denied;

  const data = await getCrmWhatsNext(getPool(), colombiaToday());
  return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
}
