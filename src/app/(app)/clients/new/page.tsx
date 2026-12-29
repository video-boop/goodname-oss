import { addClient } from "@/lib/actions";

export default function NewClient() {
  return (
    <>
      <h2>Add client</h2>
      <p className="sub">Just the name. Everything else comes from the client: for someone in a crisis, send them the crisis board and they fill in their own accounts on the getting-started step.</p>
      <form action={addClient} className="card" style={{ maxWidth: 480, display: "grid", gap: 12 }}>
        <div><label htmlFor="name">Client name</label><input id="name" name="name" required minLength={2} placeholder="Full name or business name" /></div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--fg)", fontSize: 13 }}><input type="checkbox" name="crisis" value="1" defaultChecked style={{ width: "auto" }} /> They need help now (open the crisis board next)</label>
        <div><button className="btn primary">Add client</button></div>
      </form>
    </>
  );
}
