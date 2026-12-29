-- Platform admins kept in the database, so one can be added without a Vercel redeploy.
-- Read alongside the PLATFORM_ADMIN_EMAILS env var. Service role only: no RLS policies.
-- Add one with: insert into platform_admins (email) values ('person@example.com');
create table platform_admins (
  email text primary key,          -- lowercase
  created_at timestamptz not null default now()
);
alter table platform_admins enable row level security;
