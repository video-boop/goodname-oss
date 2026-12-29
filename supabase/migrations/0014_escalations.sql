-- Escalations: findings that appear to involve child exploitation, trafficking, NCII or imminent danger.
-- Implements ESCALATION_POLICY.md (detect, report, purge). Metadata only: a URL, which tool found it, the rule
-- that fired, and the reporting record. Never images, page bodies, paste bodies or any other content.
--
-- Workers (goodname_worker) can insert through escalation_create and nothing else: they cannot read, change or
-- delete escalations. The app reads and updates them with the service role, on the platform admin page only.
-- No RLS policies, so nothing is visible to workspace operators or clients.

create table escalations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source_tool text not null check (source_tool in ('maigret','openosint','ct_watch','broker','ping','app','manual')),
  category text not null check (category in ('csam','minor_enticement','child_trafficking','human_trafficking',
                                             'ncii_minor','ncii_adult','imminent_danger','test')),
  url text,                                   -- metadata only, never content
  trigger_context text,                       -- which rule fired and on which field; never the matched content
  client_id uuid references clients(id) on delete set null,  -- set by the operator only when it targets a client
  job_id uuid references worker_jobs(id) on delete set null,
  status text not null default 'flagged' check (status in ('flagged','reported','closed')),
  report_ref text,                            -- CyberTipline / hotline confirmation number
  reported_at timestamptz,
  notified_at timestamptz,                    -- when the operator email went out
  notes text
);
create index escalations_open_idx on escalations(created_at) where status = 'flagged';
create index escalations_notify_idx on escalations(created_at) where notified_at is null;

alter table escalations enable row level security;
-- Intentionally no policies: anon and authenticated see nothing. Service role only.

-- Insert-only entry point for workers. Validates and trims; returns the new id.
create or replace function escalation_create(p_source_tool text, p_category text, p_url text,
                                             p_trigger_context text, p_job_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  -- A broken pattern file must not be able to flood the table.
  if (select count(*) from escalations where created_at > now() - interval '1 hour') >= 500 then
    raise exception 'escalation rate limit reached';
  end if;
  insert into escalations (source_tool, category, url, trigger_context, job_id)
  values (p_source_tool, p_category, left(p_url, 2000), left(p_trigger_context, 500),
          case when exists (select 1 from worker_jobs where id = p_job_id) then p_job_id end)
  returning id into new_id;
  return new_id;
end $$;

revoke all on function escalation_create(text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function escalation_create(text, text, text, text, uuid) to goodname_worker;

-- Retention (policy section 5): keep at least 1 year after reported_at. No automatic deletion yet.
