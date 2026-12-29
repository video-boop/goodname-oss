// Creates the agency, attaches the signed-up operator, and creates the first client with assets.
// Usage: OPERATOR_EMAIL=you@example.com npm run seed   (sign in once via the magic link first so the auth user exists)
// Reads scripts/seed.local.json if present (gitignored, for your real details), else scripts/seed.example.json.
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

type Seed = { agency: { slug: string; name: string; product_name: string }; operator_name: string; client: { slug: string; name: string }; assets: { type: string; value: string; cadence_minutes: number }[] };
const local = join(__dirname, "seed.local.json");
const seed: Seed = JSON.parse(readFileSync(existsSync(local) ? local : join(__dirname, "seed.example.json"), "utf8"));

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

async function main() {
  const email = process.env.OPERATOR_EMAIL;
  if (!email) throw new Error("Set OPERATOR_EMAIL");
  const { data: users } = await db.auth.admin.listUsers();
  const user = users.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!user) throw new Error(`No auth user for ${email}. Open /login, send the magic link, click it, then rerun.`);

  const { data: agency } = await db.from("agencies").upsert({ slug: seed.agency.slug, name: seed.agency.name, brand: { product_name: seed.agency.product_name } }, { onConflict: "slug" }).select().single();
  await db.from("operators").upsert({ user_id: user.id, agency_id: agency!.id, role: "owner", display_name: seed.operator_name });
  const { data: client } = await db.from("clients").upsert({ agency_id: agency!.id, slug: seed.client.slug, name: seed.client.name }, { onConflict: "agency_id,slug" }).select().single();
  const assets = seed.assets;
  for (const a of assets) {
    const { data: exists } = await db.from("assets").select("id").eq("client_id", client!.id).eq("type", a.type).eq("value", a.value).maybeSingle();
    if (!exists) await db.from("assets").insert({ client_id: client!.id, ...a });
  }
  await db.storage.createBucket("evidence", { public: false }).catch(() => {});
  console.log(`Seeded agency ${agency!.name}, client ${client!.name}, ${assets.length} assets, operator ${email}.`);
}
main().catch((e) => { console.error(e); process.exit(1); });
