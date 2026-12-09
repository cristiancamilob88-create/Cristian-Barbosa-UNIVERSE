-- 0021_crm_presentaciones.sql — CRM · Presentaciones (Cristian, 2026-12-09):
-- the follow-up of show proposals sent to alcaldías, colegios, empresas
-- and other institutions, until now kept in a Google Sheet (tabs
-- Seguimiento, Prospectos, Borradores, Historial). Supabase becomes the
-- source of truth once the import is validated; the Sheet stays a
-- read-only backup (no two-way sync). See docs/CRM_PRESENTACIONES.md.
--
-- Two tables, private like every business table here:
--   crm_contact  one institution + the person/office the proposal goes to
--   crm_event    the history of that contact: each send, reply, bounce,
--                resend, filing number (radicado), note or status change
--
-- Every read and write goes through server-only code (src/server/) behind
-- the admin session; RLS is on with NO policies and anon/authenticated
-- lose every privilege, so a leaked public key can never read them.
-- `external_key` makes the import idempotent: re-running it updates the
-- same rows instead of inserting duplicates.

create table crm_contact (
  id uuid primary key default gen_random_uuid(),
  -- Stable key from the import (or "manual:<uuid>" for rows created in
  -- the panel). Unique so a repeated import can never duplicate a contact.
  external_key text not null unique,

  entity_name text not null,
  sector text not null default 'publico' check (sector in ('publico', 'privado')),
  entity_type text,
  person_name text,
  person_role text,
  email text,
  phone text,
  shipping_address text,
  country text not null default 'Colombia',
  department text,
  city text,

  -- The Sheet's own wording for where the process stands ("Respuesta
  -- útil", "Derivado", "Acuse humano"…), kept verbatim next to the
  -- normalized status so no nuance is lost in the import.
  sheet_status text,
  status text not null default 'prospecto' check (status in (
    'prospecto',        -- identified, never contacted
    'borrador',         -- proposal drafted, not sent
    'enviado',          -- sent, waiting for an answer
    'rebote',           -- the email bounced; needs a fix and a resend
    'respuesta',        -- they answered; WE owe the next action
    'en_conversacion',  -- back-and-forth in progress
    'fecha_tentativa',  -- a date is being discussed — NOT a contract
    'confirmado',       -- date confirmed / show hired
    'descartado'        -- not going ahead
  )),

  -- A tentative date never counts as hired: confirmed_date is only set
  -- together with status 'confirmado' (enforced below).
  tentative_date date,
  confirmed_date date,
  response_summary text,
  radicado text,
  gmail_url text check (gmail_url is null or gmail_url like 'https://mail.google.com/%'),
  next_action text,
  next_action_date date,
  notes text,

  source_tab text check (source_tab in ('seguimiento', 'prospectos', 'borradores', 'manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint crm_contact_confirmed_needs_status
    check (confirmed_date is null or status = 'confirmado')
);

create index crm_contact_status_idx on crm_contact (status);
create index crm_contact_next_action_idx on crm_contact (next_action_date) where next_action_date is not null;
create index crm_contact_city_idx on crm_contact (country, city);

create table crm_event (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references crm_contact(id) on delete cascade,
  -- Unique when present, so re-importing the Historial tab never
  -- duplicates an event; events added in the panel leave it null.
  external_key text unique,
  kind text not null check (kind in (
    'envio', 'respuesta', 'rebote', 'reenvio', 'radicado', 'llamada', 'nota', 'borrador', 'cambio_estado'
  )),
  occurred_on date not null,
  -- The address this email went to (a send, a resend, a bounce…): the
  -- same institution can be written to at more than one address.
  email text,
  summary text,
  gmail_url text check (gmail_url is null or gmail_url like 'https://mail.google.com/%'),
  radicado text,
  created_at timestamptz not null default now()
);

create index crm_event_contact_idx on crm_event (contact_id, occurred_on desc);

alter table crm_contact enable row level security;
alter table crm_event enable row level security;

-- Supabase's API roles: no grants at all on these tables (RLS with no
-- policies already denies them; this removes the table privileges too).
-- Guarded so the migration also applies on a plain Postgres without them.
do $$
begin
  if exists (select from pg_roles where rolname = 'anon') then
    revoke all on crm_contact, crm_event from anon;
  end if;
  if exists (select from pg_roles where rolname = 'authenticated') then
    revoke all on crm_contact, crm_event from authenticated;
  end if;
end
$$;
