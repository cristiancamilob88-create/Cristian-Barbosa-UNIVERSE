import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@/server/env";
import { ADMIN_SESSION_COOKIE, isValidAdminSessionToken } from "@/server/auth/session";

/**
 * Authorization for `/api/admin/*` — PII-bearing endpoints, distinct
 * from `requireAnalyticsAuth()` (`src/server/analytics/auth.ts`) on
 * purpose: session cookie ONLY, no `ANALYTICS_API_TOKEN` bearer-token
 * fallback. That token is meant for a future non-browser/automation
 * caller against aggregate data — real names/emails/phones shouldn't be
 * reachable by anything except Cristian's own logged-in browser.
 *
 * Fails closed the same way `requireAnalyticsAuth()` does: unconfigured
 * secret → 503, never an open table.
 */
export function requireAdminApiSession(request: NextRequest): NextResponse | null {
  const { ADMIN_SESSION_SECRET } = getServerEnv();
  if (!ADMIN_SESSION_SECRET) {
    return NextResponse.json({ ok: false, error: "Admin API is not configured." }, { status: 503 });
  }

  if (isValidAdminSessionToken(request.cookies.get(ADMIN_SESSION_COOKIE)?.value)) {
    return null;
  }

  return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
}

/**
 * For `/api/admin/*` routes that WRITE (CRM · Presentaciones, 0021):
 * the same session check, plus two cheap guards against a request
 * forged from another site. The session cookie is SameSite=Lax, which
 * already keeps it off cross-site POSTs; this adds, defense in depth:
 * - the request must come from this site (Origin, or Sec-Fetch-Site
 *   when a browser sends no Origin), and
 * - the body must be JSON, which a plain cross-site HTML form can't send
 *   without a CORS preflight this app never answers.
 */
export function requireAdminApiMutation(request: NextRequest): NextResponse | null {
  const denied = requireAdminApiSession(request);
  if (denied) return denied;

  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  const sameOrigin = origin ? origin === request.nextUrl.origin : fetchSite === null || fetchSite === "same-origin";
  if (!sameOrigin) {
    return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
  }

  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ ok: false, error: "Se esperaba JSON." }, { status: 415 });
  }
  return null;
}
