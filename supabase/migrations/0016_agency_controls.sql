-- Platform admin controls per workspace (agency): pause all scanning, cap the number of clients, a private note.
-- Its own table with RLS and no policies, so a workspace can't read its own switches or the admin's note.
-- Written only from /admin/accounts with the service role.
create table agency_admin (
  agency_id uuid primary key references agencies(id) on delete cascade,
  paused_at timestamptz,            -- null = running
  client_limit int,                 -- null = no cap
  note text,                        -- plan, contact, context; never shown to the workspace
  updated_at timestamptz not null default now()
);
alter table agency_admin enable row level security;
