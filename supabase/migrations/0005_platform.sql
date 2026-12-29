-- Platform layer: invite-only sign up. Platform admins are set by the PLATFORM_ADMIN_EMAILS env var
-- (kept out of the database and the repo); invites they send live here. Service role only: no RLS policies.
create table invites (
  email text primary key,          -- lowercase
  invited_by uuid,                 -- auth.users id of the admin
  note text,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  agency_id uuid references agencies(id) on delete set null
);
alter table invites enable row level security;
