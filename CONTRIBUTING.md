# Contributing to Goodname

Thanks for helping improve Goodname. Contributions of code, documentation, and bug reports are welcome. Look for issues labeled [good first issue](https://github.com/video-boop/goodname-oss/labels/good%20first%20issue) and leave a comment on one before you start.

## Review rules

- Every change goes through a pull request to `main`. Nobody pushes directly to `main`, including maintainers.
- Every pull request needs at least one approving review from a maintainer, passing CI, and resolved review conversations.
- The Contributor License Agreement is required. On your first pull request, read [CLA.md](CLA.md) and post this comment on the pull request:

  `I have read the CLA Document and I hereby sign the CLA`

  Each author of a commit in the pull request must sign. If the CLA check does not update after signing, comment `recheck` or push another commit.
- Keep pull requests focused on one feature or fix.

## Development setup

Follow the [README quickstart](README.md#quickstart) to clone the repository, configure `.env.local`, apply the Supabase migrations, and seed fictional demo data. Then:

```bash
git checkout -b feature/my-change
npm ci
npm run dev
```

The app starts on http://localhost:3000. Most UI and server work needs only Node.js and Supabase.

Optional Python lookalike service:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -c "import ast; ast.parse(open('api/lookalikes.py').read())"
```

Before opening a pull request, run:

```bash
npm run typecheck
npm run lint
npm run build
```

## Making changes

- Open an issue before starting a large change so the approach can be agreed.
- Fork the repository or create a branch from `main`.
- Add tests for behavior you change where practical, using fictional data only.
- Put database changes in a new numbered file under `supabase/migrations/`. Do not edit migrations that have already been released. Keep row-level security enabled.
- Add any new environment variable to `.env.example`.
- Never commit secrets, `.env.local`, real client data, database exports, or backups.
- Preserve the limits in [ROADMAP.md](ROADMAP.md) and [ESCALATION_POLICY.md](ESCALATION_POLICY.md).

## Licensing of contributions

By signing the CLA, you retain ownership of your contribution and grant Maitland Enterprises LLC the licenses described there. You also submit your contribution under the Apache License 2.0, as described in section 5 of [LICENSE](LICENSE).

Tell maintainers about any third-party code or data in your pull request and its license. Do not add copyleft dependencies to the core without prior agreement. The optional service in `plugins/holehe-email-check/` is separately licensed under GPL-3.0-or-later; keep it independent of the core.

## Security issues

Do not open a public issue for a vulnerability. See [SECURITY.md](SECURITY.md).
