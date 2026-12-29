# Security Policy

## Supported versions

Goodname is pre-1.0. Only the latest commit on `main` receives security fixes.

## Reporting a vulnerability

Report vulnerabilities privately through GitHub:
[Report a vulnerability](https://github.com/video-boop/goodname-oss/security/advisories/new).
You can also open the repository's **Security** tab and choose **Report a vulnerability**.

Do not report security issues in public issues, pull requests, or discussions.

Include a description of the issue and its impact, steps to reproduce, and the affected commit or version. Do not include real client data.

Maintainers aim to acknowledge reports within 5 business days. Please give them reasonable time to fix the issue before disclosing it publicly.

## For operators

- Keep `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `EMAIL_CHECK_TOKEN`, and scanner API keys server-side only. Never prefix secrets with `NEXT_PUBLIC_`.
- Run every migration and keep row-level security enabled.
- Use Goodname only to monitor people and organizations that have authorized you to do so.
- Follow [ESCALATION_POLICY.md](ESCALATION_POLICY.md) for sensitive findings.
