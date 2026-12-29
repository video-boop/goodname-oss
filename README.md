# Goodname

Goodname is an open-source reputation monitoring and takedown console for agencies, creators, and organizations. Scanners find impersonation, leaked data, abusive images, and data-broker listings; a classifier triages them; an operator approves; and the system drafts the notice and tracks the case until removal.

> Handling exploitation, trafficking, or non-consensual intimate imagery findings: read [ESCALATION_POLICY.md](ESCALATION_POLICY.md) before deploying.

## Stack

Next.js 15 (App Router, server actions), Supabase (Postgres, Auth, Storage), and optional Vercel cron jobs. Scanner API keys are optional; each scanner that needs a key is skipped when its key is missing.

## Quickstart

You need Node.js 22 or later and a [Supabase](https://supabase.com) project. A free hosted Supabase project is enough for development.

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/video-boop/goodname-oss.git
   cd goodname-oss
   npm ci
   cp .env.example .env.local
   ```

2. In Supabase, apply every file in `supabase/migrations/` in numerical order, from `0001_init.sql` through `0016_agency_controls.sql`. You can paste them into the SQL editor or use the Supabase CLI. Enable the `pg_cron` extension first (Supabase Dashboard: Database > Extensions). Create a **private** Storage bucket named `evidence`.

3. In Supabase Authentication, enable the Email provider and add `http://localhost:3000/auth/callback` to the redirect URLs.

4. Fill in `.env.local` with the project URL, anon key, and service role key from your Supabase project settings. Set `CRON_SECRET` to a long random string, and set `PLATFORM_ADMIN_EMAILS` and `OPERATOR_EMAIL` to the email address you will sign in with.

5. Start the app:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000/login](http://localhost:3000/login) and sign in with a magic link.

6. In another terminal, load the fictional demo data:

   ```bash
   OPERATOR_EMAIL=you@example.com npm run seed
   ```

   Replace `you@example.com` with your sign-in email. To use different data, copy `scripts/seed.example.json` to `scripts/seed.local.json` (ignored by Git).

7. Optionally run a scan:

   ```bash
   FORCE=1 npm run scan
   ```

All settings are listed in [.env.example](.env.example). Never commit real keys or real client data.

## Optional API keys

| Key | Purpose |
|---|---|
| `SERPER_API_KEY` | Web search and Google Lens reverse image search through Serper |
| `BRAVE_API_KEY` | Web search through Brave Search |
| `HIBP_API_KEY` | Breach checks through Have I Been Pwned |
| `YOUTUBE_API_KEY` | YouTube mention search |
| `OPENAI_API_KEY` | AI triage and summaries; set `OPENAI_BASE_URL` for another OpenAI-compatible endpoint |
| `TINEYE_API_KEY` | TinEye reverse image search |
| `SERPAPI_API_KEY` | Yandex reverse image search through SerpApi |
| Cloudflare token | Per client, stored in `integrations.config.api_token`, with read access to zone analytics, zone settings, and firewall services |

## Image tools
- **Yandex reverse image search** (`src/lib/scanners/yandex.ts`) runs on every image asset next to Lens and TinEye. Yandex is the engine most likely to find a client photo reposted on dating and Russian-language sites.
- **Known sites** (`src/lib/sites.ts`, table `site_intel` from `0002_site_intel.sql`): known domains and what a hit means. Image matches on a known fake-profile site are escalated even when the page never names the client. Add a domain by inserting a row; a row overrides the built-in default for the same domain.
- **Watched sites** (`src/lib/scanners/watched-sites.ts`): every scan searches each site marked `scan` in site_intel for the client's names, handles, and brands. Starts with sotwe.com, a mirror of public X posts and profiles. Uses the Serper and Brave keys. Watch another site with `update site_intel set scan = true where domain = '...'`.
- **Username check** (`src/lib/scanners/usernames.ts`): once a week per handle, checks about 700 sites for an account with the same username. The site list is fetched at runtime from [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) (Micah Hoffman and contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) and is not included in this repository. The upstream project was archived in November 2026; the pinned list is still available. Hits on sites the client doesn't use go to the queue for review: impersonation, or a different person with the same name.
- **Email account check** (optional): on the Front door stop, the client presses a button to see which websites each of their own email addresses is registered on. Disabled by default. To enable it, install and run the [separate email-check service](plugins/holehe-email-check/README.md). The client can check only their own confirmed addresses, up to 3 runs a day per email.
- **AI and metadata check** (`src/lib/forensics.ts`): reads C2PA Content Credentials, IPTC source type, and EXIF. Runs automatically on screenshots submitted through the public report form and adds a line to the alert when an AI tool signed the image. From the command line: `npx tsx scripts/inspect-image.ts file1.png file2.jpg`.

## Footprint report
Footprint tab (operator) and "See your footprint report" on the board's Watchtower stop (client, once a day). One press runs every scanner for the client (200 s budget), then collects fake profiles, people-search listings, breaches, username and email-account hits, photo matches, mentions, and website gaps into one report with an exposure level (low, medium, high), a plain-language summary (OpenAI if OPENAI_API_KEY is set, otherwise a template), and up to five first steps. Stored in `footprint_reports` (`0007_footprint_reports.sql`) so changes show over time.

## Crisis board (client-facing)
Start crisis mode opens the Crisis board tab. Create the client's private link there and text it to them. The link needs no login and is separate from the public report-a-fake link, because it opens the client's case.
- **Interview:** six yes/no questions decide which steps apply and which to do first. Finishing it turns on crisis mode for 14 days: names, handles, and brands every 6 hours, photos daily.
- **Getting started:** the client types name, email, and city; Goodname searches for their social accounts and website (Serper or Brave) and they tick the ones that are theirs. Ticked items become monitored assets. Only strong name matches start ticked.
- **Board:** seven stops (Safe ground, The vault, Front door, Home base, Clean sweep, Watchtower, Case file). Inline tools feed the scanners: own photos become image assets, the scammer's images go through the AI check (AI-signed ones also land in the review queue).
- **Case report:** `/board/<token>/report` for the client, `/crisis/report` for the operator. Compiles interview answers, case details, steps taken with dates and reference numbers, AI checks, and fake-profile findings, plus a plain statement to paste into IC3 and the FTC. Prints clean.
- Board data lives in `clients.settings.crisis_board`; actions write through the service role after checking the token. Replace the link on the Crisis board tab to cut off an old one.

## Report & Protect (fraud, sextortion, intimate imagery)
Run `supabase/migrations/0004_report_protect.sql` (after 0002 and 0003). Full spec in `docs/report-and-protect.md`.
- **Public form intake types:** fake account, sextortion threat, sexual or fake-nude images of the client, or something involving someone under 18. Each sets the route. Under-18 reports accept no images.
- **Evidence packet and routing:** every fraud case on the Cases page has a Report & Protect section with one packet to paste into each destination (platform, IC3, FTC, TAKE IT DOWN, StopNCII, NCMEC, trafficking hotline) and a place to record each reference number.
- **Linked reports:** wallets, payment handles, phone numbers, and messaging handles are pulled from reports and linked across the agency's clients. They expire after two years.
- **TAKE IT DOWN clock:** marking a TAKE IT DOWN request filed starts the platform's 48 hours. A missed deadline escalates the case and is logged.
- **Safety:** findings that may involve a minor are never copied, screenshotted, archived, or previewed. Intimate imagery gets no screenshot or public archive.

## Workspaces, sign up, and platform admins
- Every person who signs up gets their own **workspace** (an agency row) and only ever sees its clients. That's enforced by row level security, not just the screens.
- Sign up is **invite only**. A first-time user who was invited (or is a platform admin) gets a "create your workspace" screen; anyone else sees an invite-only notice. Set `SIGNUP_MODE=open` to let anyone in (every workspace spends your scanner API keys).
- **Platform admins** are listed in the `PLATFORM_ADMIN_EMAILS` env var (comma separated) or the `platform_admins` table (no redeploy needed). They get an Admin tab: invite people, edit the known-sites list, see scanner keys and the last day of scans, and see workspaces as counts. Admin does not open other workspaces' clients.
- Requires `0005_platform.sql` and `0006_platform_admins.sql`, and email sign ups enabled in Supabase (Authentication, Sign In / Providers, Email).
- Developers should run against their own Supabase project with `scripts/seed.example.json`, not production.

## Optional Python services

The lookalike-domain scanner uses a Python function, `api/lookalikes.py`. Vercel deploys the files in `api/` automatically. The core web app runs without it; that scanner fails until the Python service is available.

Maigret, OpenOSINT, continuous certificate watching, and automated broker removal use optional external workers through the `worker_jobs` queue. The worker implementation is not included in this repository.

## Deploy

Deploy your own copy to Vercel, add the environment variables, and use your own Supabase project. `vercel.json` schedules scans every hour, rechecks daily, and reads worker results every 10 minutes. Vercel sends `CRON_SECRET` automatically. If you use a different domain or host, set `APP_URL` to the public URL of your deployment.

## Responsible use

Use Goodname only for yourself or for people and organizations that have authorized you to monitor them. Respect the terms of the services you connect.

## What is real and what is not
Note: the previous Google Custom Search integration is kept only as a reference in `docs/google-cse-deprecated.ts.txt`. Web search now uses Serper or Brave.

Real: scanning, dedupe, triage, evidence capture (HTML hash plus Wayback), approval queue, case drafting, recheck loop, Report & Protect packets and linking, TAKE IT DOWN deadline tracking, audit log, DNS hardening checks, Cloudflare analytics, agency-scoped row level security.
Manual: submitting the notice on the platform's form. The case holds the drafted text; the operator pastes and submits, then marks it filed.
Not built: automatic submission of notices, lookalike social account discovery, a built-in screenshot service, and monthly reports. See [ROADMAP.md](ROADMAP.md) and the [good first issues](https://github.com/video-boop/goodname-oss/labels/good%20first%20issue).

## Contributing

Everyone is welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). All changes go through a pull request and maintainer review, and contributors sign the [Contributor License Agreement](CLA.md).

## License and hosting

The Goodname core is licensed under the [Apache License 2.0](LICENSE). You can self-host it and use it commercially under that license. Third-party components and the optional GPL plugin have their own licenses; see [NOTICE](NOTICE).

Maitland Enterprises LLC also offers paid hosting and setup for organizations that prefer not to run Goodname themselves.
