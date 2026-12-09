# CRM_PRESENTACIONES.md — CRM · Presentaciones

Added 2026-12-09 at Cristian's request: the follow-up of show proposals sent
to alcaldías, colegios, empresas and other institutions, until now kept in a
Google Sheet (tabs Seguimiento, Prospectos, Borradores, Historial). It lives
inside the existing private panel at `/admin/crm`, next to Estadísticas.

**Scope of v1:** read and update statuses and next steps from the panel, log
every send/reply/bounce/resend. Emails are still sent **by hand from Gmail**:
nothing here sends, reads or syncs mail. Supabase becomes the source of truth
once the import is validated; the Sheet stays as a backup, **no two-way sync**.

## Access and security

| Layer | What protects it |
| --- | --- |
| `/admin/crm/*` pages | `src/proxy.ts` (optimistic cookie check) + `requireAdminSession()` in the dashboard layout — same as every admin page. |
| `GET /api/admin/crm/*` | `requireAdminApiSession()`: valid admin session cookie only (no `ANALYTICS_API_TOKEN` fallback). 401 without it, 503 if `ADMIN_SESSION_SECRET` is unset. |
| `POST`/`PATCH /api/admin/crm/*` | `requireAdminApiMutation()`: the session check + same-origin (`Origin`/`Sec-Fetch-Site`) + `Content-Type: application/json`, on top of the cookie's `SameSite=Lax`. 403 for a cross-site request. |
| Tables `crm_contact`, `crm_event` | RLS enabled with **no policies**, and every privilege revoked from Supabase's `anon` and `authenticated` roles: the public API key can't read them. Only the server's own Postgres connection (`DATABASE_URL`) reaches them. |
| Data in the browser | The panel only receives what the admin API returns after the session check. Gmail links are validated to start with `https://mail.google.com/` (no `javascript:` links). |

Why reusing the admin session is sound: it's an HMAC-SHA256-signed, httpOnly,
`SameSite=Lax`, 12-hour cookie, compared in constant time, issued only after
the scrypt-hashed admin password and a login rate limit
(`src/server/auth/`, docs/COMMAND_CENTER.md §2). There is exactly one admin
credential — Cristian's. Known limit (unchanged): logging out deletes the
cookie in that browser, but a copied token stays valid until it expires (12 h);
rotating `ADMIN_SESSION_SECRET` invalidates every session at once.

## Schema (migration `0021_crm_presentaciones.sql`)

**`crm_contact`** — one institution in one city + the person/office addressed.

| Column | Notes |
| --- | --- |
| `external_key` | Unique. From the import: normalized `entidad|ciudad`. Created in the panel: `manual:<uuid>`. Makes the import idempotent. |
| `entity_name`, `entity_type`, `sector` | `sector` ∈ `publico`, `privado`. |
| `person_name`, `person_role`, `email`, `phone` | The contact. |
| `shipping_address` | Exact delivery address. |
| `country` (default Colombia), `department`, `city` | Filters. |
| `sheet_status` | The Sheet's own words for the stage ("Respuesta útil", "Derivado", "Acuse humano"…), kept verbatim beside the normalized `status`. |
| `status` | `prospecto`, `borrador`, `enviado`, `rebote`, `respuesta` (they answered — we act), `en_conversacion`, `fecha_tentativa`, `confirmado`, `descartado`. |
| `tentative_date`, `confirmed_date` | **A tentative date is not a hire**: a DB check only allows `confirmed_date` when `status = 'confirmado'`. |
| `response_summary`, `radicado`, `gmail_url` | `gmail_url` must start with `https://mail.google.com/`. |
| `next_action`, `next_action_date` | Drives "Qué sigue". |
| `notes`, `source_tab`, `created_at`, `updated_at` | |

**`crm_event`** — the history of a contact.

| Column | Notes |
| --- | --- |
| `contact_id` | → `crm_contact`, cascade delete. |
| `kind` | `envio`, `respuesta`, `rebote`, `reenvio`, `radicado`, `llamada`, `nota`, `borrador` (an email written but not sent), `cambio_estado` (written automatically when the status changes in the panel). |
| `email` | The address that email went to — one institution can be written to at several addresses (Sabaneta: the bounced one and the one that worked). |
| `occurred_on`, `summary`, `gmail_url`, `radicado` | |
| `external_key` | Unique when set (imported events); null for events logged in the panel. |

"Qué sigue" (`getCrmWhatsNext`, Colombia's date as "today"): overdue next
actions, next actions in the coming 14 days, contacts in `respuesta`, and
confirmed dates from today on. Discarded contacts never show.

Code: `src/lib/crm.ts` (statuses, labels, validation), repository
`src/server/db/repositories/crm.ts` (all SQL), API `src/app/api/admin/crm/*`,
screens `src/app/admin/(dashboard)/crm/*`.

## Import from the Google Sheet

1. In the Sheet: **Archivo → Descargar → Valores separados por comas (.csv)**,
   once per tab. Save them as `seguimiento.csv`, `prospectos.csv`,
   `borradores.csv`, `historial.csv` in a private folder — `.crm-import/` at
   the repo root is git-ignored for this. They hold personal data: never
   commit or share them.
2. Simulation (writes nothing — it runs everything inside a transaction and
   rolls it back):

   ```
   DATABASE_URL=… npm run crm:import -- .crm-import
   ```

   It prints: rows read per tab, columns it didn't recognize, the initial cut
   **expected → found** (27 contacted institutions, 28 sends, 14 prospects,
   6 drafts), the Sabaneta contact with its history, warnings by tab and row,
   and how many contacts/events would be new or updated. Output never shows
   emails, phones or addresses.
3. When the simulation matches, write it: add `--apply` (one transaction).

**The real Sheet** ("CRM DIAMANTE | Prospección cultural", read 2026-12-09):
title rows above the header (row 5), a leading empty column; Seguimiento has
one row per institution written to, Prospectos one per institution not yet
written to, Borradores the emails written but not sent (01–06, linked to
their contact by the "Borrador" column), and Historial the incidents keyed by
country + city (no institution column). "Contacto o radicado" holds either a
filing number (CR2026069235, EXT-QUILLA-…, R2026…) or a person/office; the
importer tells them apart. Status words map as: Respuesta útil → respuesta;
Enviado, Radicado, Respuesta automática → enviado (an auto-reply is not an
answer); Derivado, Acuse humano → en_conversacion; Borrador → borrador; Sin
enviar → prospecto. A contacted institution with a pending follow-up draft
becomes `respuesta` (the next move is ours). First simulation against it:
27 contacted, 28 emails sent, 14 prospects, 6 drafts — all as expected.

**How duplicates are avoided**
- A contact = institution + city, normalized (accents, case, spaces). Several
  rows for the same institution merge into one contact — e.g. Sabaneta: the
  bounced send and the resend stay under one contact, with `envio`, `rebote`,
  `reenvio` and `radicado` (CR2026069235) events.
- The same Gmail thread is one event: Sabaneta's Seguimiento row is the
  resend (same thread as Historial's "Reenvío"), so it isn't added twice; the
  original send, known only from the bounce, is added as the `envio` to the
  bounced address. Result: envío → rebote → reenvío → radicado, one contact.
- Every event has a stable key (contact + kind + Gmail thread, or date/number),
  so the same event written in two tabs is one event.
- Re-running the import never inserts again (only "updated"). On a contact that
  already exists it **only fills empty fields**, so it never undoes edits made
  in the panel; `--overwrite` makes the Sheet win (use only before the panel is
  in use).

Columns are matched by name with common Spanish variants (Entidad/Institución,
Ciudad/Municipio, Correo, Dirección de envío, Fecha de envío, Estado, Radicado,
Enlace Gmail, Próxima acción, Fecha próxima acción, Fecha tentativa, Fecha
confirmada…; in Historial: Entidad, Ciudad, Tipo evento, Fecha, Detalle). An
unrecognized column is reported, not guessed. Sector, when missing, is inferred
from the name (alcaldía, gobernación, secretaría… → público) and every inference
is listed as a warning to review.

## Registering a new follow-up (day to day)

1. Send the email from Gmail, as always.
2. In the panel: **CRM · Presentaciones → + Nuevo seguimiento** (or open the
   existing contact). Fill in the institution, person, exact address, city,
   status `enviado`, the next action and its date.
3. In the card's **Historial**, register the `Envío` with its date and the
   Gmail thread link.
4. When something happens, log it there: `Respuesta`, `Rebote`, `Reenvío`,
   `Radicado` (with the number), `Llamada`, `Nota`. Then update the status and
   the next action in **Actualizar** — logging an event does not change the
   status by itself; a status change is added to the history automatically.
5. A date being discussed goes in **Fecha tentativa** with status `Fecha
   tentativa`. Only when it's hired: status `Confirmado` + **Fecha confirmada**.

## Later (not built, needs Cristian's authorization)

A private, one-way update (e.g. reading new Gmail replies or a Sheet export on
a schedule) can reuse `applyImportPlan()` with the same keys. Nothing sends
email, and nothing writes back to the Sheet.

## Tests

- `src/server/crm/importPlan.test.ts` — CSV parsing, dates, merging, the
  Sabaneta case, no duplicate events, tentative ≠ confirmed (fictional data).
- `src/app/api/admin/crm/crm.integration.test.ts` — every route refuses a
  missing/expired/forged session; 503 without the secret; a cross-site write
  is blocked; the admin can read Qué sigue, filter, edit and log history; a
  tentative date can't be saved as confirmed; non-Gmail links are rejected;
  `anon`/`authenticated` get `permission denied`; simulation writes nothing; a
  repeated import inserts nothing; a re-import keeps panel edits.

## Production log

- **2026-12-09** — Cristian approved. Migration `0021_crm_presentaciones.sql`
  applied to the production Supabase project (RLS on, 0 policies, no
  privileges for `anon`/`authenticated` — verified). The Sheet was imported
  once through the Supabase connection (no production `DATABASE_URL` in this
  environment): the same plan `buildImportPlan()` builds, sent as one
  transaction with the same upsert rules, first proven on the local test
  database (twice, no duplicates). An MD5 fingerprint of every contact and
  event row matched between the local proof and production. Result: 41
  institutions, 42 history events; 27 contacted, 28 emails, 14 prospects, 6
  drafts; Sabaneta one contact (envío → rebote → reenvío → radicado
  CR2026069235). From here Supabase is the source of truth; the Sheet is the
  backup.
