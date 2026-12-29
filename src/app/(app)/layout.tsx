import { currentContext } from "@/lib/data";
import { Nav } from "@/components/nav";
import { ClientPicker } from "@/components/client-picker";
import Link from "next/link";
import NewClient from "./clients/new/page";
import { setCrisisMode } from "@/lib/actions";
import { canCreateWorkspace, isPlatformAdmin } from "@/lib/platform";
import { createWorkspace } from "@/lib/platform-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { op, clients, client, user } = await currentContext();
  const agency = op?.agencies as unknown as { name: string; brand: { product_name?: string } } | null;
  const crisis = !!client?.crisis_mode_until && new Date(client.crisis_mode_until) > new Date();
  if (!op) {
    // First sign in: invited people (and admins) set up their own workspace; everyone else sees invite-only.
    const allowed = await canCreateWorkspace(user.email);
    return (
      <div className="wrap"><main>
        <div className="login" style={{ marginTop: 40 }}>
          <div className="brand" style={{ marginBottom: 20 }}><div className="mark">GN</div><div><h1>Welcome to Goodname</h1><small>{user.email}</small></div></div>
          {allowed ? (
            <form action={createWorkspace} className="card" style={{ display: "grid", gap: 10 }}>
              <p className="sub" style={{ margin: 0 }}>Set up your workspace. It&apos;s yours alone: the people you add and everything about them are private to it.</p>
              <div><label htmlFor="display_name">Your name</label><input id="display_name" name="display_name" required /></div>
              <div><label htmlFor="workspace">Workspace name</label><input id="workspace" name="workspace" placeholder="Your name or your business" required /></div>
              <div><button className="btn primary">Create workspace</button></div>
            </form>
          ) : (
            <div className="card"><p style={{ margin: 0 }}>Goodname is invite only right now. If someone invited you, sign in with the email address they used.</p></div>
          )}
        </div>
      </main></div>
    );
  }
  const admin = await isPlatformAdmin(user.email);
  return (
    <div className="wrap">
      <aside className="side">
        <div className="brand"><div className="mark">G</div><div><h1>{agency?.brand?.product_name ?? "Goodname"}</h1><small>{agency?.name}</small></div></div>
        <div className="client">
          <ClientPicker clients={clients} current={client?.id ?? ""} />
          <div className="row2">
            <Link className="btn ghost" href="/clients/new">Add client</Link>
            {client && !crisis && <Link className="btn ghost" href="/crisis">Start crisis mode</Link>}
          </div>
          {client && crisis && (
            <form action={setCrisisMode.bind(null, client.id, false)} className="crisis-on">
              <span>Crisis mode until {new Date(client.crisis_mode_until!).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
              <button>Turn off</button>
            </form>
          )}
        </div>
        <Nav admin={admin} />
      </aside>
      <main>{client ? children : <NewClient />}</main>
    </div>
  );
}
