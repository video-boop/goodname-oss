import type { Scanner, Hit } from "./types";

// YouTube Data API v3: recent comments on the client's channel. Needs YOUTUBE_API_KEY (Google Cloud, free quota 10k units/day).
// Asset: type=handle, platform=youtube, value=channel id (UC...) or @handle.
export const youtubeScanner: Scanner = {
  name: "youtube",
  handles: (a) => a.type === "handle" && a.platform === "youtube",
  async run(asset) {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) return { hits: [], skipped: "YOUTUBE_API_KEY not set" };
    let channelId = asset.value;
    if (channelId.startsWith("@")) {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(channelId)}&key=${key}`, { cache: "no-store" });
      const j = await r.json();
      channelId = j.items?.[0]?.id;
      if (!channelId) return { hits: [], skipped: `Handle ${asset.value} not found` };
    }
    const r = await fetch(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${channelId}&maxResults=100&order=time&key=${key}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`youtube ${r.status}: ${await r.text()}`);
    const j = await r.json();
    const since = Date.now() - (asset.cadence_minutes + 30) * 60e3;
    const hits: Hit[] = [];
    for (const t of j.items ?? []) {
      const c = t.snippet.topLevelComment.snippet;
      if (new Date(c.publishedAt).getTime() < since) continue;
      hits.push({
        source: "youtube",
        url: `https://www.youtube.com/watch?v=${c.videoId}&lc=${t.snippet.topLevelComment.id}`,
        title: `Comment by ${c.authorDisplayName}`,
        snippet: c.textOriginal.slice(0, 500),
        raw: { comment_id: t.snippet.topLevelComment.id, video_id: c.videoId, author: c.authorDisplayName, published: c.publishedAt, likes: c.likeCount },
      });
    }
    return { hits };
  },
};
