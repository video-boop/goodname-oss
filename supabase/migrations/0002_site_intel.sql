-- Site intelligence: known domains and what a hit on each one means.
-- Triage reads these (merged over the defaults in src/lib/sites.ts) so image matches on known
-- fake-profile sites are escalated even when the page never mentions the client by name.
-- Shared across agencies: it describes websites, not clients.

create table site_intel (
  domain text primary key,          -- registrable domain, lowercase, no www; subdomains match too
  label text not null,
  category text not null check (category in ('fake_profile_farm','profile_mirror','scam_report','reverse_search')),
  severity text not null check (severity in ('info','watch','action')),
  classification text not null check (classification in ('impersonation','image_match','scam','harmless')),
  instrument text not null default 'none' check (instrument in ('platform_impersonation','platform_report','host_abuse','none')),
  what_it_means text not null,
  how_to_act text not null,
  first_seen_case text,
  active boolean not null default true,
  added_by uuid,                    -- auth.users id of the operator who added it, null for seed rows
  created_at timestamptz not null default now()
);

alter table site_intel enable row level security;
-- Any signed-in operator can read the list. Writes go through the service role.
create policy site_intel_read on site_intel for select to authenticated using (true);

insert into site_intel (domain, label, category, severity, classification, instrument, what_it_means, how_to_act, first_seen_case) values
('mamba.ru', 'Mamba', 'fake_profile_farm', 'action', 'impersonation', 'platform_impersonation',
 'Mamba is a dating site where scam networks mass-post stolen photos as profiles in many cities and languages at once. A client photo here is almost certainly a fake profile.',
 'Capture the profile page, then report it through the profile''s complaint option on Mamba and ask the host to remove all profiles using the same photo.',
 'Default entry based on common impersonation patterns'),
('pixnoy.com', 'Pixnoy (formerly Pixwox)', 'profile_mirror', 'watch', 'image_match', 'none',
 'Pixnoy rehosts public Instagram profiles. It usually shows the client''s own account, but scammers harvest photos from mirrors like this. If the mirrored account is not the client''s, it is an impersonation account.',
 'Check whose Instagram account is mirrored. If it is the client''s, no action. If not, report that account to Instagram as impersonation.',
 'Default entry based on common impersonation patterns'),
('pixwox.com', 'Pixwox (now Pixnoy)', 'profile_mirror', 'watch', 'image_match', 'none',
 'Former name of Pixnoy, an Instagram profile mirror. Old links still circulate.',
 'Check whose Instagram account is mirrored. If it is not the client''s, report that account to Instagram as impersonation.',
 'Default entry based on common impersonation patterns'),
('sotwe.com', 'Sotwe', 'profile_mirror', 'watch', 'image_match', 'none',
 'Sotwe rehosts public X (Twitter) profiles. Usually the client''s own account; if the mirrored handle is not the client''s, it is an impersonation account.',
 'Check whose X account is mirrored. If it is not the client''s, report that account to X as impersonation.',
 'Default entry based on common impersonation patterns'),
('yandex.com', 'Yandex Images', 'reverse_search', 'info', 'harmless', 'none',
 'Reverse image search engine. Strongest of the major engines at finding reposted photos on dating and Russian-language sites.',
 'None.', 'Default entry based on common impersonation patterns'),
('contentcredentials.org', 'Content Credentials Verify', 'reverse_search', 'info', 'harmless', 'none',
 'Public checker for C2PA credentials. Upload an image to see whether an AI tool signed it.',
 'None.', 'Default entry based on common impersonation patterns')
on conflict (domain) do nothing;
