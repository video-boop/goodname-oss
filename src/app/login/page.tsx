"use client";
import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export default function Login() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/auth/callback` } });
    if (error) setErr(error.message); else setSent(true);
  }
  return (
    <div className="login">
      <div className="brand" style={{ marginBottom: 24 }}><div className="mark">GN</div><div><h1>Goodname</h1><small>Sign in</small></div></div>
      {sent ? <p>Check your email for a sign-in link.</p> : (
        <form onSubmit={send} className="card">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="actions"><button className="btn primary" type="submit">Send magic link</button></div>
          {err && <p style={{ color: "var(--crit)" }}>{err}</p>}
        </form>
      )}
    </div>
  );
}
