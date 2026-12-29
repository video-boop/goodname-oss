-- Certificate transparency watch: pg_cron queues a ct_watch job per active client domain every 15 minutes;
-- goodname-workers checks crt.sh; /api/cron/workers reads results in every 10 minutes. Plus a daily prune.
alter table worker_jobs drop constraint if exists worker_jobs_kind_check;
alter table worker_jobs add constraint worker_jobs_kind_check check (kind in ('maigret','openosint','ct_watch','broker_scan','broker_remove','ping'));

create or replace function schedule_ct_watch()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into worker_jobs (kind, client_id, asset_id, payload)
  select 'ct_watch', a.client_id, a.id, jsonb_build_object('domain', lower(a.value), 'hours', 24)
  from assets a join clients c on c.id = a.client_id
  where a.type = 'domain' and a.active and c.plan <> 'paused'
    and not exists (select 1 from worker_jobs j where j.asset_id = a.id and j.kind = 'ct_watch'
                    and (j.status in ('queued','running') or j.created_at > now() - interval '14 minutes'));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function schedule_ct_watch() from public, anon, authenticated;

create or replace function prune_worker_jobs()
returns void language sql security definer set search_path = public as $$
  delete from worker_jobs where status = 'ingested' and finished_at < now() - interval '30 days';
  delete from worker_jobs where kind = 'ct_watch' and status = 'ingested' and finished_at < now() - interval '2 days';
$$;
revoke all on function prune_worker_jobs() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('goodname-ct-watch', '*/15 * * * *', 'select schedule_ct_watch()');
select cron.schedule('goodname-prune-worker-jobs', '17 4 * * *', 'select prune_worker_jobs()');
