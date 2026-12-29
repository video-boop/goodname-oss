export type Asset = {
  id: string;
  client_id: string;
  type: "name" | "brand" | "handle" | "image" | "domain" | "email" | "phone" | "keyword";
  value: string;
  platform: string | null;
  image_url: string | null;
  cadence_minutes: number;
  last_scanned_at: string | null;
  active: boolean;
};

// What a scanner hands back. The pipeline fingerprints, dedupes, triages, captures evidence, and stores.
export type Hit = {
  source: string;
  url?: string;
  title?: string;
  snippet?: string;
  raw?: Record<string, unknown>;
  // Scanners may pre-set these when the classification is obvious (e.g. a breach match).
  severity?: "info" | "watch" | "action";
  classification?: string;
  confidence?: number;
  reasoning?: string;
  proposed_action?: string;
  instrument?: string;
};

export type ScanResult = { hits: Hit[]; skipped?: string };

export interface Scanner {
  name: string;
  handles(asset: Asset): boolean;
  run(asset: Asset): Promise<ScanResult>;
}
