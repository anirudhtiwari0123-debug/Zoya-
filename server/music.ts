export interface MusicTrack {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  duration: string;
  thumbnailUrl: string;
  embedUrl: string;
  watchUrl: string;
  embeddable: boolean;
  source: "youtube_data_api" | "youtube_public_search";
}

function formatIsoDuration(iso: string | undefined): string {
  if (!iso) return "";
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return "";
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function isValidYouTubeVideoId(id: string | undefined): id is string {
  return Boolean(id && /^[A-Za-z0-9_-]{11}$/.test(id));
}

function buildTrack(params: {
  videoId: string;
  title: string;
  artist: string;
  duration: string;
  thumbnailUrl?: string;
  embeddable?: boolean;
  source: MusicTrack["source"];
}): MusicTrack {
  const safeThumb =
    params.thumbnailUrl && params.thumbnailUrl.startsWith("https://")
      ? params.thumbnailUrl
      : `https://i.ytimg.com/vi/${params.videoId}/hqdefault.jpg`;
  return {
    id: params.videoId,
    videoId: params.videoId,
    title: params.title.slice(0, 140),
    artist: params.artist.slice(0, 80) || "YouTube",
    duration: params.duration || "",
    thumbnailUrl: safeThumb,
    embedUrl: `https://www.youtube-nocookie.com/embed/${params.videoId}?autoplay=1&enablejsapi=1&rel=0&playsinline=1`,
    watchUrl: `https://www.youtube.com/watch?v=${params.videoId}`,
    embeddable: params.embeddable ?? true,
    source: params.source,
  };
}

/**
 * Search YouTube using the official YouTube Data API v3 when YOUTUBE_API_KEY
 * (or a user's OAuth access token) is available.
 */
async function searchViaYouTubeApi(
  query: string,
  auth: { apiKey?: string; bearerToken?: string },
): Promise<MusicTrack[]> {
  const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
  searchUrl.searchParams.set("part", "snippet");
  searchUrl.searchParams.set("type", "video");
  searchUrl.searchParams.set("videoEmbeddable", "true");
  searchUrl.searchParams.set("videoCategoryId", "10"); // Music
  searchUrl.searchParams.set("maxResults", "12");
  searchUrl.searchParams.set("q", query);
  if (auth.apiKey) searchUrl.searchParams.set("key", auth.apiKey);

  const headers: Record<string, string> = {};
  if (auth.bearerToken) headers["Authorization"] = `Bearer ${auth.bearerToken}`;

  const sResp = await fetch(searchUrl.toString(), {
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!sResp.ok) {
    throw new Error(`YouTube Data API search failed (${sResp.status})`);
  }
  const sJson = (await sResp.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        thumbnails?: { medium?: { url?: string }; high?: { url?: string }; default?: { url?: string } };
      };
    }>;
  };

  const rawItems = (sJson.items || []).filter((it) => isValidYouTubeVideoId(it.id?.videoId));
  if (rawItems.length === 0) return [];

  const ids = rawItems.map((it) => it.id!.videoId!).join(",");
  const vUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  vUrl.searchParams.set("part", "contentDetails,status");
  vUrl.searchParams.set("id", ids);
  if (auth.apiKey) vUrl.searchParams.set("key", auth.apiKey);

  const durationMap = new Map<string, { duration: string; embeddable: boolean }>();
  const vResp = await fetch(vUrl.toString(), { headers, signal: AbortSignal.timeout(7000) }).catch(() => null);
  if (vResp && vResp.ok) {
    const vJson = (await vResp.json()) as {
      items?: Array<{
        id: string;
        contentDetails?: { duration?: string };
        status?: { embeddable?: boolean };
      }>;
    };
    for (const v of vJson.items || []) {
      durationMap.set(v.id, {
        duration: formatIsoDuration(v.contentDetails?.duration),
        embeddable: v.status?.embeddable !== false,
      });
    }
  }

  return rawItems.map((it) => {
    const vid = it.id!.videoId!;
    const meta = durationMap.get(vid);
    const thumb =
      it.snippet?.thumbnails?.high?.url ||
      it.snippet?.thumbnails?.medium?.url ||
      it.snippet?.thumbnails?.default?.url;
    return buildTrack({
      videoId: vid,
      title: it.snippet?.title || "Song",
      artist: it.snippet?.channelTitle || "YouTube",
      duration: meta?.duration || "",
      thumbnailUrl: thumb,
      embeddable: meta?.embeddable ?? true,
      source: "youtube_data_api",
    });
  });
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractVideoRenderers(node: unknown, out: MusicTrack[], seen: Set<string>, limit: number) {
  if (!node || typeof node !== "object" || out.length >= limit) return;
  if (Array.isArray(node)) {
    for (const child of node) {
      extractVideoRenderers(child, out, seen, limit);
      if (out.length >= limit) return;
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  const vr = (obj["videoRenderer"] || obj["videoWithContextRenderer"]) as
    | Record<string, unknown>
    | undefined;
  if (vr && typeof vr === "object") {
    const videoId = typeof vr["videoId"] === "string" ? vr["videoId"] : "";
    if (isValidYouTubeVideoId(videoId) && !seen.has(videoId)) {
      const titleObj = (vr["title"] || vr["headline"]) as
        | { runs?: Array<{ text?: string }>; simpleText?: string }
        | undefined;
      const title =
        titleObj?.simpleText ||
        (titleObj?.runs || []).map((r) => r.text || "").join("") ||
        "";

      const ownerObj = vr["ownerText"] as { runs?: Array<{ text?: string }> } | undefined;
      const longByline = vr["longBylineText"] as { runs?: Array<{ text?: string }> } | undefined;
      const shortByline = vr["shortBylineText"] as { runs?: Array<{ text?: string }> } | undefined;
      const artist =
        ownerObj?.runs?.[0]?.text ||
        longByline?.runs?.[0]?.text ||
        shortByline?.runs?.[0]?.text ||
        "YouTube";

      const lenObj = vr["lengthText"] as
        | { simpleText?: string; runs?: Array<{ text?: string }> }
        | undefined;
      const duration =
        lenObj?.simpleText || (lenObj?.runs || []).map((r) => r.text || "").join("") || "";

      const thumbsObj = vr["thumbnail"] as { thumbnails?: Array<{ url?: string }> } | undefined;
      const bestThumb = thumbsObj?.thumbnails?.[thumbsObj.thumbnails.length - 1]?.url;

      if (title.trim()) {
        seen.add(videoId);
        out.push(
          buildTrack({
            videoId,
            title: decodeHtmlEntities(title.trim()),
            artist: decodeHtmlEntities(artist.trim()),
            duration,
            thumbnailUrl: bestThumb,
            embeddable: true,
            source: "youtube_public_search",
          }),
        );
      }
    }
  }

  for (const key of Object.keys(obj)) {
    if (out.length >= limit) return;
    extractVideoRenderers(obj[key], out, seen, limit);
  }
}

/**
 * Fallback real YouTube search reading public ytInitialData when no YOUTUBE_API_KEY
 * or OAuth token is active. Never fabricates fake songs.
 */
async function searchViaYouTubePublicHtml(query: string): Promise<MusicTrack[]> {
  const url = new URL("https://www.youtube.com/results");
  url.searchParams.set("search_query", query);
  url.searchParams.set("hl", "hi");
  url.searchParams.set("gl", "IN");

  const resp = await fetch(url.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "hi-IN,hi;q=0.9,en;q=0.8",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error(`YouTube search returned HTTP ${resp.status}`);
  }
  const html = await resp.text();
  const match =
    /var ytInitialData\s*=\s*(\{.+?\});<\/script>/s.exec(html) ||
    /window\["ytInitialData"\]\s*=\s*(\{.+?\});/s.exec(html);
  if (!match?.[1]) {
    throw new Error("Unable to parse YouTube search results.");
  }

  const data = JSON.parse(match[1]) as unknown;
  const tracks: MusicTrack[] = [];
  const seen = new Set<string>();
  extractVideoRenderers(data, tracks, seen, 12);
  return tracks;
}

export async function searchMusicTracks(
  rawQuery: string,
  oauthBearerToken?: string,
): Promise<{
  query: string;
  tracks: MusicTrack[];
  source: string;
  chromeSearchUrl: string;
  note?: string;
}> {
  const query = rawQuery.trim().slice(0, 120);
  const chromeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  if (!query) {
    return { query: "", tracks: [], source: "none", chromeSearchUrl };
  }

  const apiKey = process.env["YOUTUBE_API_KEY"]?.trim();
  if (apiKey || oauthBearerToken) {
    try {
      const tracks = await searchViaYouTubeApi(query, {
        apiKey: apiKey || undefined,
        bearerToken: !apiKey ? oauthBearerToken : undefined,
      });
      if (tracks.length > 0) {
        return {
          query,
          tracks,
          source: "youtube_data_api",
          chromeSearchUrl,
        };
      }
    } catch {
      // Fall through cleanly to public search parser
    }
  }

  try {
    const tracks = await searchViaYouTubePublicHtml(query);
    return {
      query,
      tracks,
      source: "youtube_public_search",
      chromeSearchUrl,
      note:
        tracks.length === 0
          ? "सीधे परिणाम नहीं मिले। आप YouTube/Chrome में खोलकर भी सुन सकते हैं।"
          : undefined,
    };
  } catch (err) {
    return {
      query,
      tracks: [],
      source: "unavailable",
      chromeSearchUrl,
      note:
        err instanceof Error
          ? `गाने लोड नहीं हो सके (${err.message})। आप YouTube/Chrome में खोल सकते हैं।`
          : "गाने लोड नहीं हो सके।",
    };
  }
}
