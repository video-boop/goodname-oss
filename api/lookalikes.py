# Lookalike domains for one client domain: dnstwist permutations that are actually registered (with mail set up
# or not), plus certificate transparency hits from crt.sh for names containing the domain's label. Called only by
# Goodname's server with the CRON_SECRET bearer; see src/lib/scanners/lookalike.ts.
import hmac, json, os, re, time, urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

DOMAIN_RE = re.compile(r"^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$")


def twist(domain):
    import dnstwist
    t0 = time.time()
    rows = dnstwist.run(domain=domain, registered=True, mxcheck=True, threads=40, format="null", nameservers="1.1.1.1,8.8.8.8")
    out = []
    for r in rows:
        # "subdomain" splits the name with a dot (examplepodcast.example.com); any wildcard DNS answers for it, so it only makes noise.
        if r.get("domain") == domain or r.get("fuzzer") in ("*original", "subdomain"):
            continue
        if not (r.get("dns_a") or r.get("dns_aaaa") or r.get("dns_ns")):
            continue
        out.append({"domain": r["domain"], "fuzzer": r.get("fuzzer"), "a": r.get("dns_a") or [], "mx": r.get("dns_mx") or [], "ns": r.get("dns_ns") or []})
    return out, round(time.time() - t0, 1)


def ct_hits(domain, days=120):
    """Certificates issued recently for names that contain the domain's main label but are not the domain itself."""
    label = domain.split(".")[0]
    if len(label) < 5:
        return []
    url = f"https://crt.sh/?q=%25{label}%25&output=json&exclude=expired"
    req = urllib.request.Request(url, headers={"user-agent": "Goodname lookalike watch"})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            data = json.loads(r.read().decode())
    except Exception:
        return []
    cutoff = time.time() - days * 86400
    seen = {}
    for c in data:
        for name in str(c.get("name_value", "")).lower().split("\n"):
            name = name.strip().lstrip("*.")
            if not name or name == domain or name.endswith("." + domain) or label not in name:
                continue
            try:
                ts = time.mktime(time.strptime(c.get("not_before", "")[:19], "%Y-%m-%dT%H:%M:%S"))
            except Exception:
                continue
            if ts < cutoff:
                continue
            if name not in seen or ts > seen[name]["issued_ts"]:
                seen[name] = {"name": name, "issued": c.get("not_before", "")[:10], "issued_ts": ts, "issuer": (c.get("issuer_name") or "")[:80]}
    out = sorted(seen.values(), key=lambda x: -x["issued_ts"])[:60]
    for o in out:
        o.pop("issued_ts", None)
    return out


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        secret = os.environ.get("CRON_SECRET", "")
        if not secret or not hmac.compare_digest(self.headers.get("authorization") or "", f"Bearer {secret}"):
            return self._send(401, {"error": "unauthorized"})
        domain = (parse_qs(urlparse(self.path).query).get("domain") or [""])[0].strip().lower()
        if not DOMAIN_RE.match(domain):
            return self._send(400, {"error": "invalid domain"})
        registered, secs = twist(domain)
        certs = ct_hits(domain)
        self._send(200, {"domain": domain, "registered": registered, "certs": certs, "seconds": secs})

    def _send(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
