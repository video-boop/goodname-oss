-- Sites Goodname searches on every scan for each client's names, handles, and brands.
alter table site_intel add column if not exists scan boolean not null default false;
update site_intel set scan = true where domain = 'sotwe.com';
