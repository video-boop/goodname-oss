import { currentContext } from "@/lib/data";
import { QueueBoard, type QueueItem } from "@/components/queue-board";
import { RegateButton } from "@/components/regate-button";
import { regateQueueAction } from "@/lib/actions";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const STATUSES = [
  ["new", "To review"],
  ["held", "Held"],
  ["approved", "Approved"],
  ["dismissed", "Dismissed"],
] as const;

// Report & Protect: imagery in these findings is never loaded into the review screen.
const HIDE: Record<string, string> = {
  minor_safety: "Preview withheld: may involve a minor. Do not open the link or save anything from it. Approve to get the NCMEC report.",
  intimate_imagery: "Preview withheld: intimate imagery. Approve to open a TAKE IT DOWN request; open the page only if you need to confirm it.",
};

export default async function Queue({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { db, client } = await currentContext();
  const { show } = await searchParams;
  const status = (STATUSES.find(([k]) => k === show)?.[0] ?? "new") as (typeof STATUSES)[number][0];

  const [{ data: alerts }, ...counts] = await Promise.all([
    db.from("alerts")
      .select("id, source, url, title, snippet, severity, classification, confidence, reasoning, proposed_action, instrument, status, evidence, raw, first_seen, asset_id, assets(value, image_url, type)")
      .eq("client_id", client!.id).eq("status", status)
      .order("first_seen", { ascending: false }).limit(300),
    ...STATUSES.map(([k]) => db.from("alerts").select("id", { count: "exact", head: true }).eq("client_id", client!.id).eq("status", k)),
  ]);

  // Screenshots from the public report form live in private storage; sign them for this page view only.
  // The alerts above were already filtered to this operator's clients by row level security.
  const shotPaths = (alerts ?? []).filter((a) => !HIDE[a.classification ?? ""]).flatMap((a) => [
    ...((a.raw as { screenshots?: string[] } | null)?.screenshots ?? []),
    ...((a.evidence as { match_image_path?: string } | null)?.match_image_path ? [(a.evidence as { match_image_path: string }).match_image_path] : []),
  ]);
  const signed = new Map<string, string>();
  if (shotPaths.length) {
    const { data } = await supabaseAdmin().storage.from("evidence").createSignedUrls(shotPaths, 3600);
    for (const d of data ?? []) if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
  }

  const items: QueueItem[] = (alerts ?? []).map((a) => {
    const asset = a.assets as unknown as { value?: string; image_url?: string; type?: string } | null;
    const raw = (a.raw ?? {}) as Record<string, unknown>;
    return {
      id: a.id, source: a.source, url: a.url, title: a.title, snippet: a.snippet, severity: a.severity,
      classification: a.classification, confidence: Number(a.confidence ?? 0), reasoning: a.reasoning,
      proposed_action: a.proposed_action, instrument: a.instrument, status: a.status, first_seen: a.first_seen,
      archive_url: (a.evidence as { archive_url?: string } | null)?.archive_url ?? null,
      site: (raw.source as string) ?? null,
      // Prefer the copy saved at detection time; the live link on the other site may be blocked or gone.
      thumb: HIDE[a.classification ?? ""] ? null : signed.get((a.evidence as { match_image_path?: string } | null)?.match_image_path ?? "") ?? (raw.thumbnail as string) ?? null,
      image: HIDE[a.classification ?? ""] ? null : signed.get((a.evidence as { match_image_path?: string } | null)?.match_image_path ?? "") ?? (raw.image as string) ?? null,
      saved_copy: !!(a.evidence as { match_image_path?: string } | null)?.match_image_path,
      asset_id: a.asset_id, asset_label: asset?.value ?? null, asset_image: asset?.type === "image" ? asset?.image_url ?? null : null,
      screenshots: ((raw.screenshots as string[] | undefined) ?? []).map((p) => signed.get(p)).filter(Boolean) as string[],
      tip: a.source === "tip" ? {
        platform: (raw.platform_label as string) ?? null, profile_name: (raw.profile_name as string) || null,
        description: (raw.description as string) || null, contacted_how: (raw.contacted_how as string) || null, payment_info: (raw.payment_info as string) || null,
        reporter_name: (raw.reporter_name as string) || null, reporter_email: (raw.reporter_email as string) || null,
      } : null,
      query_group: (raw.query_group as string) ?? null,
      hidden: HIDE[a.classification ?? ""] ?? null,
      noOpen: a.classification === "minor_safety",
    };
  });

  const tabs = STATUSES.map(([k, label], i) => ({ key: k, label, count: counts[i].count ?? 0 }));

  return (
    <>
      <div className="phead">
        <div>
          <h2>Review</h2>
          <p className="sub">Approve anything that is a real problem; that opens a takedown case with a drafted notice. Dismiss the rest. Nothing is sent to a platform until you file it from the case.</p>
        </div>
        <RegateButton run={regateQueueAction.bind(null, client!.id)} />
      </div>
      <nav className="qtabs" aria-label="Queue status">
        {tabs.map((t) => (
          <a key={t.key} href={`/queue?show=${t.key}`} aria-current={t.key === status ? "page" : undefined}>
            {t.label} <span className="n">{t.count}</span>
          </a>
        ))}
      </nav>
      <QueueBoard key={status} items={items} status={status} />
    </>
  );
}
