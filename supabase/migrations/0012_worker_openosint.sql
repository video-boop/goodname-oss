-- OpenOSINT checks (domain email-security grade and registry data, paste mentions, GitHub exposure) run by goodname-workers.
alter table worker_jobs drop constraint if exists worker_jobs_kind_check;
alter table worker_jobs add constraint worker_jobs_kind_check check (kind in ('maigret','openosint','broker_scan','broker_remove','ping'));
