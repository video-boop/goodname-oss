-- Footprint reports: one combined snapshot of everything Goodname knows is out there about a client,
-- with a plain-language summary and the top things to do. Kept so the client can see change over time.
create table footprint_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  created_at timestamptz not null default now(),
  requested_by text not null default 'operator',   -- operator or client (from the board)
  level text not null check (level in ('low','medium','high')),
  summary text not null,
  actions jsonb not null default '[]'::jsonb,       -- [{title, why}]
  data jsonb not null default '{}'::jsonb           -- the sections and counts the summary was written from
);
create index footprint_reports_client_idx on footprint_reports(client_id, created_at desc);
alter table footprint_reports enable row level security;
create policy "footprint by agency" on footprint_reports for all
  using (client_id in (select id from clients where agency_id = my_agency_id()))
  with check (client_id in (select id from clients where agency_id = my_agency_id()));
