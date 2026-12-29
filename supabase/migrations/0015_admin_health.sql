-- Platform admin health: the pg_cron schedule lives in the cron schema, which the API does not expose, so this
-- function reads it for the admin page. Service role only.
create or replace function admin_cron_status()
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'jobname', j.jobname, 'schedule', j.schedule, 'active', j.active,
    'last_start', r.start_time, 'last_status', r.status, 'last_message', left(r.return_message, 200)
  ) order by j.jobname), '[]'::jsonb)
  from cron.job j
  left join lateral (
    select start_time, status, return_message from cron.job_run_details d
    where d.jobid = j.jobid order by start_time desc limit 1
  ) r on true;
$$;
revoke all on function admin_cron_status() from public, anon, authenticated;
