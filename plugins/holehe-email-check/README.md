# Optional Holehe email-check service

This standalone service reports which websites have an account registered to an email address. It uses [Holehe](https://github.com/megadose/holehe) by megadose. It skips password-recovery checks, so it does not trigger reset emails.

**License:** this directory is licensed under GPL-3.0-or-later (see [LICENSE](LICENSE)), separately from the Apache-2.0 Goodname core. Goodname communicates with it only over HTTP. The service is disabled by default, is not installed by the core's `requirements.txt`, and is excluded from the core Vercel deployment.

## Install and run

Requires Python 3.10 or later.

```bash
cd plugins/holehe-email-check
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
export EMAIL_CHECK_TOKEN="$(openssl rand -hex 32)"
.venv/bin/python server.py
```

The service listens on `127.0.0.1:8787`. Set `HOST` and `PORT` to change that. For a remote deployment, put it behind HTTPS and make sure only the Goodname server can reach it if possible.

In the Goodname app's environment, set:

```dotenv
EMAIL_CHECK_URL=http://127.0.0.1:8787/email_check
EMAIL_CHECK_TOKEN=<the same token used by the service>
```

Restart Goodname after changing its environment.

## HTTP interface

You can use any compatible service instead of this one.

`GET /email_check?email=jane@example.com`

The request must include `Authorization: Bearer <EMAIL_CHECK_TOKEN>`. Respond with JSON:

```json
{
  "email": "jane@example.com",
  "checked": 1,
  "results": [
    { "name": "example", "domain": "example.com", "exists": true, "rateLimit": false }
  ]
}
```

Goodname sends only email addresses from the client's confirmed profile. Use this service only with the consent of the person whose email is checked.
