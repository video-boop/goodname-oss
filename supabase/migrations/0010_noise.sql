-- Less noise: one row per page whichever engine found it, sites an operator never wants to see again,
-- and an audit log operators can actually write to.
alter table alerts add column if not exists sources text[] not null default '{}';
update alerts set sources = array[source] where sources = '{}';

create table suppressions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete cascade,   -- null = every client in the agency
  agency_id uuid not null references agencies(id) on delete cascade,
  kind text not null default 'host' check (kind in ('host','url_prefix')),
  value text not null,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (agency_id, client_id, kind, value)
);
alter table suppressions enable row level security;
create policy "suppressions by agency" on suppressions for all using (agency_id = my_agency_id()) with check (agency_id = my_agency_id());

-- Operators write audit rows through their own session; the old policy only allowed reads, so every write failed silently.
create policy "audit insert by agency" on audit_log for insert with check (client_id is null or client_id in (select id from clients where agency_id = my_agency_id()));
