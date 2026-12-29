-- Job queue for goodname-workers, the Docker services that run tools Vercel can't: long browser runs (broker removals) and Python tools (Maigret).
--
-- Goodname puts a job here with everything the tool needs in `payload`. A worker claims it, runs it, and writes
-- `result`. Goodname then reads the result back into alerts or broker_listings through its normal pipeline and
-- marks the job ingested. Workers never read clients, assets or alerts directly.
--
-- Workers log in as goodname_worker, which can do exactly three things: claim a job, heartbeat it, finish it.

create table worker_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('maigret','broker_scan','broker_remove','ping')),
  client_id uuid references clients(id) on delete cascade,
  asset_id uuid references assets(id) on delete cascade,
  payload jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued','running','done','failed','needs_human','ingested')),
  result jsonb,
  error text,
  attempts int not null default 0,
  worker text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  heartbeat_at timestamptz,
  finished_at timestamptz
);
create index worker_jobs_queue_idx on worker_jobs(kind, created_at) where status = 'queued';
create index worker_jobs_asset_idx on worker_jobs(asset_id, kind, status);
create index worker_jobs_done_idx on worker_jobs(status) where status in ('done','failed','needs_human');

alter table worker_jobs enable row level security;
-- Operators can see their own clients' jobs (status on screen). Only the service role writes.
create policy "worker jobs by agency" on worker_jobs for select
  using (client_id in (select id from clients where agency_id = my_agency_id()));

-- Claim the oldest queued job of the given kinds. A running job whose worker went quiet for 20 minutes goes back
-- in the queue (up to 3 attempts), so a crashed or restarted container doesn't strand work.
create or replace function worker_claim(p_kinds text[], p_worker text)
returns setof worker_jobs
language plpgsql security definer set search_path = public as $$
begin
  update worker_jobs set status = case when attempts >= 3 then 'failed' else 'queued' end,
    error = case when attempts >= 3 then 'worker stopped responding 3 times' else error end
  where status = 'running' and heartbeat_at < now() - interval '20 minutes';

  return query
  update worker_jobs j set status = 'running', worker = left(p_worker, 80), attempts = j.attempts + 1,
    started_at = now(), heartbeat_at = now()
  where j.id = (
    select id from worker_jobs where status = 'queued' and kind = any(p_kinds)
    order by created_at for update skip locked limit 1
  )
  returning j.*;
end $$;

create or replace function worker_heartbeat(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update worker_jobs set heartbeat_at = now() where id = p_id and status = 'running';
$$;

-- Results are capped at 2 MB so a misbehaving tool can't fill the database.
create or replace function worker_finish(p_id uuid, p_status text, p_result jsonb, p_error text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('done','failed','needs_human') then raise exception 'bad status %', p_status; end if;
  if p_result is not null and pg_column_size(p_result) > 2000000 then
    p_result := jsonb_build_object('truncated', true); p_error := coalesce(p_error, 'result too large');
  end if;
  update worker_jobs set status = p_status, result = p_result, error = left(p_error, 2000), finished_at = now()
  where id = p_id and status = 'running';
end $$;

revoke all on function worker_claim(text[], text) from public, anon, authenticated;
revoke all on function worker_heartbeat(uuid) from public, anon, authenticated;
revoke all on function worker_finish(uuid, text, jsonb, text) from public, anon, authenticated;

-- The workers' login. No password here: it is set once, outside the repo, and lives only in the server's
-- Docker settings. Until then the role can't log in at all.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'goodname_worker') then
    create role goodname_worker login noinherit connection limit 6;
  end if;
end $$;
grant usage on schema public to goodname_worker;
grant execute on function worker_claim(text[], text) to goodname_worker;
grant execute on function worker_heartbeat(uuid) to goodname_worker;
grant execute on function worker_finish(uuid, text, jsonb, text) to goodname_worker;
