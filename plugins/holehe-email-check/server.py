# SPDX-License-Identifier: GPL-3.0-or-later
# Optional standalone email account checker using Holehe (https://github.com/megadose/holehe, GPL-3.0).
# This plugin is licensed under GPL-3.0-or-later; see LICENSE in this directory.
# Install and run it separately from Goodname. Only check email addresses belonging to consenting users.
# Password-recovery modules are skipped, so no reset emails are triggered.
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import httpx
import trio
from holehe.core import get_functions, import_submodules, is_email


class _Args:
    nopasswordrecovery = True


async def _run(email):
    modules = import_submodules("holehe.modules")
    websites = get_functions(modules, _Args())
    out = []
    client = httpx.AsyncClient(timeout=8)

    async def one(fn):
        try:
            await fn(email, client, out)
        except Exception:
            name = getattr(fn, "__name__", "unknown")
            out.append({"name": name, "domain": name, "rateLimit": True, "exists": False})

    with trio.move_on_after(45):
        async with trio.open_nursery() as n:
            for fn in websites:
                n.start_soon(one, fn)
    await client.aclose()
    return [
        {"name": r.get("name"), "domain": r.get("domain"), "exists": bool(r.get("exists")), "rateLimit": bool(r.get("rateLimit"))}
        for r in out
    ], len(websites)


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        secret = os.environ.get("EMAIL_CHECK_TOKEN", "")
        if not secret or not hmac.compare_digest(self.headers.get("authorization") or "", f"Bearer {secret}"):
            return self._send(401, {"error": "unauthorized"})
        email = (parse_qs(urlparse(self.path).query).get("email") or [""])[0].strip().lower()
        if not is_email(email):
            return self._send(400, {"error": "invalid email"})
        results, total = trio.run(_run, email)
        self._send(200, {"email": email, "checked": total, "results": results})

    def _send(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

if __name__ == "__main__":
    if not os.environ.get("EMAIL_CHECK_TOKEN"):
        raise SystemExit("Set EMAIL_CHECK_TOKEN before starting the service.")
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8787"))
    ThreadingHTTPServer((host, port), handler).serve_forever()
