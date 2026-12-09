import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { ZodType } from "zod";
import { colombiaToday } from "@/config/upcomingShows";

/**
 * Small helpers shared by the /api/admin/crm/* routes: read a JSON body
 * through a zod schema, and turn a database CHECK violation (e.g. a
 * confirmed date on a contact that isn't confirmed) into a 400 instead
 * of a 500. Error messages never echo stored data back.
 */
export async function parseJsonBody<T>(
  request: NextRequest,
  schema: ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, response: NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 }) };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join(" ");
    return { ok: false, response: NextResponse.json({ ok: false, error: message || "Datos inválidos." }, { status: 400 }) };
  }
  return { ok: true, data: parsed.data };
}

export function isCheckViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "23514";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export { colombiaToday };
