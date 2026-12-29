-- Data broker catalog: every people-search site and data broker Goodname knows how to remove someone from.
-- Shared across workspaces (it describes companies, not clients). Filled by src/lib/brokers.ts from the
-- California data broker registry (public record) and Goodname's own people-search list.
create table data_brokers (
  domain text primary key,                 -- main site, lowercase, no www
  name text not null,
  dba text,                                -- "doing business as" names from the registry
  other_domains text[] not null default '{}',
  category text not null default 'marketing' check (category in ('people_search','marketing','b2b','credit','other')),
  priority text not null default 'normal' check (priority in ('crucial','high','normal')),
  method text not null default 'form' check (method in ('form','email','account','phone','mail','other')),
  requires text[] not null default '{}',   -- email_confirm, listing_url, phone, id, paid
  optout_url text,
  search_url text,                         -- where to look yourself up first
  privacy_email text,
  privacy_url text,
  ca_registered boolean not null default false,  -- in the CPPA registry, so covered by a California DROP request
  sources text[] not null default '{}',    -- cppa, goodname, optery, incogni
  notes text,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index data_brokers_cat_idx on data_brokers(category, priority);
alter table data_brokers enable row level security;
create policy data_brokers_read on data_brokers for select to authenticated using (true);

-- Per-client status on each broker: found, removal requested, removed, came back.
create table broker_listings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  broker_domain text not null references data_brokers(domain) on update cascade,
  status text not null default 'unchecked' check (status in ('unchecked','not_found','found','requested','removed','reappeared')),
  listing_url text,
  requested_at timestamptz,
  removed_at timestamptz,
  recheck_at timestamptz,
  note text,
  updated_at timestamptz not null default now(),
  unique (client_id, broker_domain)
);
create index broker_listings_recheck_idx on broker_listings(recheck_at) where recheck_at is not null;
alter table broker_listings enable row level security;
create policy "broker listings by agency" on broker_listings for all
  using (client_id in (select id from clients where agency_id = my_agency_id()))
  with check (client_id in (select id from clients where agency_id = my_agency_id()));
