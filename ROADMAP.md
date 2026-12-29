# Goodname roadmap

## Site and infrastructure protection checks

Came out of a manual security audit of an owner-run website and a self-hosted agent server (Oct 2026). Each item is something that audit caught by hand that the Domains page does not check today.

### DNS and email (no key needed)
- **CAA record present.** Flag when any certificate authority can issue for the domain. Pass when CAA lists only the CAs the client actually uses.
- **DKIM present.** Look up common selectors (google, default, selector1/selector2, k1, resend, etc.). SPF and DMARC are already checked; DKIM is the missing third leg.
- **DMARC stages, not just pass/fail.** Show `none` (monitoring), `quarantine`, `reject` as a progression with a recommended date to tighten, instead of failing everything short of `p=reject` on day one.
- **Lookalike and defensive domains.** For domains the client owns only to block impersonation (e.g. a .co next to a .com), check for `v=spf1 -all`, DMARC `p=reject`, no MX, and a redirect to the main site.
- **Registrar and DNS host on record.** Show where each domain is registered and where its DNS is hosted (often different, and clients often don't know). Useful during onboarding and incidents.

### Website (no key needed)
- **Security headers.** Check Content-Security-Policy (at least `frame-ancestors`), X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, and HSTS on the final page after redirects, not on the redirect response.
- **Host-aware "Behind Cloudflare" check.** Sites on Vercel, Netlify, Squarespace, Wix, etc. already have a CDN and DDoS protection, and Vercel recommends against proxying through Cloudflare. Detect the host and mark the check not applicable instead of failing it.

### Servers the client runs (needs an origin IP or hostname)
- **Exposed admin dashboards.** Scan common and high ports on client-owned origin IPs for login pages served over plain HTTP (n8n, agent dashboards, Portainer, database admin tools, Docker-published ports that bypass the host firewall).
- **SSH password login.** Flag servers that offer password authentication for SSH (detectable without logging in).
- **Origin behind a tunnel or access layer.** Pass when admin tools are reachable only through Cloudflare Tunnel + Access (or similar) and the origin ports are closed.
- **Provider firewall attached.** Where the hosting provider has an API (Hostinger, DigitalOcean, etc.), check that a network firewall is attached to each VPS.

### Onboarding playbook (manual, then automated where possible)
- Standard "protect a self-hosted tool" setup: separate tools domain on Cloudflare, tunnel connector as a Docker container, Access policy limited to named emails, wildcard so future tools are covered.
- Keep tunnel tokens and API tokens out of chat and tickets; the client pastes them directly into the host.

## Dating, romance-scam, and classifieds impersonation

Fake profiles using a client's name or photos to run romance scams, catfish followers, or embarrass the client. Common for pastors, creators, and other public figures.

### What can and can't be scanned
- **Closed apps (Hinge, Bumble, Tinder, Match, Facebook Dating, etc.):** no public search, not indexed by search engines. Facebook Dating profiles live inside the Facebook app and are only shown to other Dating users. Goodname cannot scan these directly.
- **Do not build or integrate face-search tools that locate people inside dating apps.** They are a stalking risk, track location, and break platform terms. This is a hard line for a white-label product other agencies will run.
- **Open and indexed sites:** public dating sites, classifieds and personals-style boards (Craigslist removed its personals section in 2018, but similar sites and posts in other sections still appear), scam-warning forums, and "romance scammer" photo lists. These can be covered with targeted web searches and reverse image search.

### Features (built Oct 2026: Fake profiles page, /report/[token] public form, romance scanner, platform report drafts)
- **Report-a-fake intake form.** Public link per client (e.g. on their website and link-in-bio): "Did you match with or get messaged by someone using [name]'s photos?" Fields: platform, profile name, screenshots, how they were contacted. Submissions land in the review queue with screenshots as evidence.
- **Platform impersonation report drafts.** For each platform, a drafted report with the details that platform asks for (profile name, age, bio, photos, location, screenshots) plus links to the right form. Facebook Dating goes through Facebook's impersonation reporting; Hinge, Bumble, Tinder through their safety/support forms.
- **Targeted web-search queries.** Add per-client query sets for open sites: name plus "dating", "profile", "scam", "catfish", and site-restricted searches on known classifieds and scam-report sites.
- **Lens runs on all profile photos.** Include every headshot the client uses publicly, since scammers reuse those first.
- **Follower warning template.** A short, ready-to-post message for the client: "I am not on any dating apps. If someone using my photos contacts you, report them and send us a screenshot."
- **Yandex reverse image search, known-sites list, and AI credential check** (built Oct 2026 for detecting romance scams). Next: an operator page to add and edit site_intel rows, and a "check an image" upload on the Fake profiles page that runs the forensics check without filing a report.
- **Case tracking.** Same flow as takedowns: report filed, recheck, closed when the profile is gone (recheck relies on the person who reported it, since Goodname cannot see inside the app).

## Report & Protect (built Oct 2026, see docs/report-and-protect.md)

Evidence packets and routing for IC3, FTC, NCMEC, TAKE IT DOWN requests, and the trafficking hotline; scammer identifiers linked across an agency's clients; 48-hour TAKE IT DOWN clock; sextortion and minor-safety intake on the public form.

### Next
- **Cross-agency identifier sharing.** Hashed wallets and payment handles shared between agencies, so a scammer hitting clients of two agencies is linked. Needs a data-sharing agreement and legal review first.
- **Agency outreach.** Once there are linked cases, contact the local FBI field office and pig-butchering scam groups about the packet format. Lawyer review before marketing it as a law enforcement feed.
- **Indicator watch.** When a new report shares a wallet or handle with an open case, notify the operator instead of waiting for them to open the case.
- **Deepfake detection.** Beyond C2PA credentials, which only catch images an AI tool signed.

