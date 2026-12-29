-- Report & Protect: turns fraud findings into evidence packets for platforms and agencies (IC3, FTC, NCMEC,
-- TAKE IT DOWN notices) and links the same scammer across an agency's clients.
-- See docs/report-and-protect.md.

-- Identifiers pulled from alerts: handles, phone numbers, emails, crypto wallets, payment handles.
-- Scoped to the client (and through RLS to the agency). Never shared across agencies.
create table indicators (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  alert_id uuid not null references alerts(id) on delete cascade,
  kind text not null check (kind in ('handle','phone','email','wallet','payment','messaging','domain')),
  value text not null,           -- normalized: lowercase, digits only for phones, no leading @
  label text,                    -- display form, e.g. "BTC wallet", "Cash App"
  first_seen timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 years',   -- purged by the daily recheck job
  unique (alert_id, kind, value)
);
create index indicators_value_idx on indicators(kind, value);
create index indicators_client_idx on indicators(client_id);

alter table indicators enable row level security;
create policy "indicators by agency" on indicators for all
  using (client_id in (select id from clients where agency_id = my_agency_id()))
  with check (client_id in (select id from clients where agency_id = my_agency_id()));

-- TAKE IT DOWN Act: covered platforms must remove nonconsensual intimate imagery (real or AI-generated)
-- within 48 hours of a valid request. deadline_at is set when the request is marked filed.
alter table cases add column if not exists deadline_at timestamptz;
