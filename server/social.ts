import crypto from "node:crypto";
import express, { type Request, type Response } from "express";
import multer from "multer";
import { ai, isGeminiConfigured, TEXT_MODEL } from "./gemini.ts";
import { validateSafeHttpUrl } from "./tools.ts";

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 2000;
const META_GRAPH_VERSION = "v21.0";

export const OAUTH_STATE_COOKIE = "oauth_state_nonce";
export const OAUTH_SESSION_COOKIE = "oauth_session";

export interface PreconfiguredChannelDef {
  presetId: string;
  platform: "youtube" | "instagram";
  displayName: string;
  expectedHandle: string;
  niche: string;
  defaultTone: string;
}

export const PRECONFIGURED_CHANNELS: PreconfiguredChannelDef[] = [
  {
    presetId: "yt_tech_chhotu_tiwari",
    platform: "youtube",
    displayName: "Tech Chhotu Tiwari",
    expectedHandle: "@TechChhotuTiwari",
    niche: "Tech tutorials, AI apps, Android tips & creator guides (Hindi/Awadhi)",
    defaultTone: "मददगार, सरल और उत्साही तकनीकी अंदाज़",
  },
  {
    presetId: "ig_chhotu_vlogs_40",
    platform: "instagram",
    displayName: "Chhotu Vlogs 40",
    expectedHandle: "@chhotuvlogs40",
    niche: "Daily lifestyle vlogs, village stories & short Reels",
    defaultTone: "अपनापन भरा, हल्का और मनोरंजक देसी अंदाज़",
  },
  {
    presetId: "ig_chhotu_vlogs_360",
    platform: "instagram",
    displayName: "Chhotu Vlogs 360",
    expectedHandle: "@chhotuvlogs360",
    niche: "Creative Reels, travel/area updates & 360 moments",
    defaultTone: "ऊर्जावान, रचनात्मक और आकर्षक रील अंदाज़",
  },
];

interface PendingOAuthState {
  nonceHash: string;
  provider: "youtube" | "instagram";
  presetId?: string;
  sessionId?: string;
  expiresAt: number;
}

export interface ConnectedYouTubeAccount {
  id: string;
  channelId: string;
  title: string;
  handle: string;
  avatarUrl?: string;
  subscriberCount?: number;
  videoCount?: number;
  viewCount?: number;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  connectedAt: number;
  presetId?: string;
  scope?: string;
}

export interface ConnectedInstagramAccount {
  id: string;
  igUserId: string;
  pageId: string;
  pageName?: string;
  username: string;
  name: string;
  avatarUrl?: string;
  followersCount?: number;
  mediaCount?: number;
  accessToken: string;
  expiresAt: number;
  connectedAt: number;
  presetId?: string;
}

interface SocialSessionData {
  youtubeAccounts: ConnectedYouTubeAccount[];
  instagramAccounts: ConnectedInstagramAccount[];
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __zoyaOAuthStates?: Map<string, PendingOAuthState>;
  __zoyaSocialSessions?: Map<string, SocialSessionData>;
};

const pendingStates = (globalStore.__zoyaOAuthStates ??= new Map());
const sessions = (globalStore.__zoyaSocialSessions ??= new Map());

function getAppUrl(): string {
  const raw = process.env["APP_URL"] || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

export function getYouTubeRedirectUri(): string {
  return `${getAppUrl()}/auth/youtube/callback`;
}

export function getInstagramRedirectUri(): string {
  return `${getAppUrl()}/auth/instagram/callback`;
}

function isYouTubeConfigured(): boolean {
  return Boolean(process.env["YOUTUBE_CLIENT_ID"]?.trim() && process.env["YOUTUBE_CLIENT_SECRET"]?.trim());
}

function isInstagramConfigured(): boolean {
  return Boolean(process.env["META_APP_ID"]?.trim() && process.env["META_APP_SECRET"]?.trim());
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

const SESSION_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/",
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const,
  path: "/auth",
};

function pruneExpired() {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  for (const [k, v] of sessions.entries()) {
    if (v.expiresAt <= now) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
}

function createOAuthState(
  provider: "youtube" | "instagram",
  presetId?: string,
  sessionId?: string,
): { state: string; nonce: string } {
  pruneExpired();
  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    provider,
    presetId,
    sessionId,
    expiresAt: Date.now() + STATE_TTL_MS,
  });
  return { state, nonce };
}

function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedProvider: "youtube" | "instagram",
): PendingOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;
  if (entry.provider !== expectedProvider) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), "utf8");
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  return entry;
}

function getOrCreateSession(existingSessionId?: string): { sessionId: string; data: SocialSessionData } {
  pruneExpired();
  if (existingSessionId) {
    const found = sessions.get(existingSessionId);
    if (found && found.expiresAt > Date.now()) {
      found.expiresAt = Date.now() + SESSION_TTL_MS;
      return { sessionId: existingSessionId, data: found };
    }
  }
  const sessionId = crypto.randomBytes(32).toString("hex");
  const data: SocialSessionData = {
    youtubeAccounts: [],
    instagramAccounts: [],
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(sessionId, data);
  return { sessionId, data };
}

function getSession(sessionId: string | undefined): SocialSessionData | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

function matchPresetId(platform: "youtube" | "instagram", name: string, handle: string): string | undefined {
  const hay = `${name} ${handle}`.toLowerCase();
  if (platform === "youtube") {
    if (hay.includes("tech") && hay.includes("chhotu")) return "yt_tech_chhotu_tiwari";
    if (hay.includes("chhotu tiwari")) return "yt_tech_chhotu_tiwari";
  } else {
    if (hay.includes("chhotu") && hay.includes("360")) return "ig_chhotu_vlogs_360";
    if (hay.includes("chhotu") && hay.includes("40")) return "ig_chhotu_vlogs_40";
  }
  return undefined;
}

function renderOAuthCallbackHtml(
  success: boolean,
  provider: "youtube" | "instagram",
  errorMessage?: string,
): string {
  const payload = success
    ? { type: "OAUTH_AUTH_SUCCESS", provider }
    : { type: "OAUTH_AUTH_ERROR", provider, error: errorMessage || "Authentication failed" };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const title = success
    ? provider === "youtube"
      ? "YouTube connected successfully."
      : "Instagram connected successfully."
    : "Connection failed.";
  const subtitle = success
    ? "This window will close automatically and return to ZOYA AI."
    : "Please close this window and try again.";

  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${title}</title></head>
  <body style="font-family:system-ui,sans-serif;background:#09090b;color:#f4f4f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <div>
      <h2 style="margin:0 0 8px;font-size:18px;">${title}</h2>
      <p style="margin:0;color:#a1a1aa;font-size:14px;">${subtitle}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}

function sanitizeYouTubeAccount(a: ConnectedYouTubeAccount) {
  const channelUrl = a.handle
    ? `https://www.youtube.com/${a.handle.startsWith("@") ? a.handle : `@${a.handle}`}`
    : `https://www.youtube.com/channel/${encodeURIComponent(a.channelId)}`;
  return {
    id: a.id,
    platform: "youtube" as const,
    channelId: a.channelId,
    channelUrl,
    title: a.title,
    handle: a.handle,
    avatarUrl: a.avatarUrl,
    subscriberCount: a.subscriberCount,
    videoCount: a.videoCount,
    viewCount: a.viewCount,
    connectedAt: a.connectedAt,
    presetId: a.presetId,
  };
}

function sanitizeInstagramAccount(a: ConnectedInstagramAccount) {
  const cleanUser = a.username.replace(/^@/, "");
  const profileUrl = cleanUser ? `https://www.instagram.com/${encodeURIComponent(cleanUser)}/` : undefined;
  return {
    id: a.id,
    platform: "instagram" as const,
    igUserId: a.igUserId,
    pageId: a.pageId,
    pageName: a.pageName,
    username: a.username,
    profileUrl,
    name: a.name,
    avatarUrl: a.avatarUrl,
    followersCount: a.followersCount,
    mediaCount: a.mediaCount,
    connectedAt: a.connectedAt,
    presetId: a.presetId,
  };
}

async function ensureFreshYouTubeToken(account: ConnectedYouTubeAccount): Promise<string> {
  if (account.expiresAt > Date.now() + 60_000) {
    return account.accessToken;
  }
  if (!account.refreshToken) {
    return account.accessToken;
  }
  const clientId = process.env["YOUTUBE_CLIENT_ID"]?.trim();
  const clientSecret = process.env["YOUTUBE_CLIENT_SECRET"]?.trim();
  if (!clientId || !clientSecret) return account.accessToken;

  const refreshResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: account.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!refreshResp.ok) {
    throw new Error("YouTube session expired. Please reconnect your Google account.");
  }
  const data = (await refreshResp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("Unable to refresh YouTube access token.");
  }
  account.accessToken = data.access_token;
  account.expiresAt = Date.now() + (data.expires_in || 3500) * 1000;
  return account.accessToken;
}

function findYouTubeAccount(session: SocialSessionData | null, accountId?: string): ConnectedYouTubeAccount | null {
  if (!session || session.youtubeAccounts.length === 0) return null;
  if (!accountId) return session.youtubeAccounts[0];
  return (
    session.youtubeAccounts.find(
      (a) => a.id === accountId || a.channelId === accountId || a.presetId === accountId,
    ) || null
  );
}

function findInstagramAccount(
  session: SocialSessionData | null,
  accountId?: string,
): ConnectedInstagramAccount | null {
  if (!session || session.instagramAccounts.length === 0) return null;
  if (!accountId) return session.instagramAccounts[0];
  return (
    session.instagramAccounts.find(
      (a) => a.id === accountId || a.igUserId === accountId || a.presetId === accountId,
    ) || null
  );
}

function requireOrigin(req: Request, res: Response): boolean {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: "Forbidden request origin." });
    return false;
  }
  return true;
}

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean)
      .slice(0, 20);
  }
  if (typeof raw === "string") {
    return raw
      .split(",")
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean)
      .slice(0, 20);
  }
  return [];
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 150 * 1024 * 1024, // 150 MB max video file for resumable server relay
    files: 2,
  },
});

export function attachSocialRoutes(app: express.Express) {
  // 1. Status & preconfigured channel profiles (never leaks tokens or secrets)
  app.get("/api/social/status", (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    res.json({
      youtubeConfigured: isYouTubeConfigured(),
      instagramConfigured: isInstagramConfigured(),
      callbackUrls: {
        youtube: getYouTubeRedirectUri(),
        instagram: getInstagramRedirectUri(),
      },
      presets: PRECONFIGURED_CHANNELS,
      connected: {
        youtube: (session?.youtubeAccounts || []).map(sanitizeYouTubeAccount),
        instagram: (session?.instagramAccounts || []).map(sanitizeInstagramAccount),
      },
      notes: {
        youtube: isYouTubeConfigured()
          ? "Official Google OAuth 2.0 + YouTube Data API v3 ready."
          : "Add YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in Settings > Secrets to enable real YouTube OAuth.",
        instagram: isInstagramConfigured()
          ? "Official Meta/Instagram Graph API OAuth ready (requires Business or Creator IG account linked to a Facebook Page)."
          : "Add META_APP_ID and META_APP_SECRET in Settings > Secrets to enable real Instagram OAuth.",
      },
    });
  });

  // 2. YouTube OAuth Authorization URL
  app.get("/api/auth/youtube/url", (req: Request, res: Response) => {
    const clientId = process.env["YOUTUBE_CLIENT_ID"]?.trim();
    if (!clientId || !process.env["YOUTUBE_CLIENT_SECRET"]?.trim()) {
      res.status(400).json({
        error: "YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET are not configured in Settings > Secrets.",
      });
      return;
    }

    const presetId = typeof req.query["presetId"] === "string" ? req.query["presetId"].slice(0, 60) : undefined;
    const existingSid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const { state, nonce } = createOAuthState("youtube", presetId, existingSid);

    res.cookie(OAUTH_STATE_COOKIE, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: STATE_TTL_MS,
    });

    const scopes = [
      "openid",
      "profile",
      "email",
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.force-ssl",
      "https://www.googleapis.com/auth/yt-analytics.readonly",
    ].join(" ");

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getYouTubeRedirectUri(),
      response_type: "code",
      scope: scopes,
      access_type: "offline",
      prompt: "consent select_account",
      include_granted_scopes: "true",
      state,
    });

    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
  });

  // 3. YouTube OAuth Callback (register with & without trailing slash)
  app.get(["/auth/youtube/callback", "/auth/youtube/callback/"], async (req: Request, res: Response) => {
    const error = typeof req.query["error"] === "string" ? req.query["error"] : undefined;
    const code = typeof req.query["code"] === "string" ? req.query["code"] : undefined;
    const state = typeof req.query["state"] === "string" ? req.query["state"] : undefined;
    const stateNonce = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;

    res.clearCookie(OAUTH_STATE_COOKIE, STATE_COOKIE_BASE);

    const stateEntry = consumeOAuthState(state, stateNonce, "youtube");
    if (error || !code || !stateEntry) {
      res.status(400).type("html").send(renderOAuthCallbackHtml(false, "youtube", error || "Invalid OAuth state"));
      return;
    }

    try {
      const clientId = process.env["YOUTUBE_CLIENT_ID"]?.trim() || "";
      const clientSecret = process.env["YOUTUBE_CLIENT_SECRET"]?.trim() || "";
      const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: getYouTubeRedirectUri(),
          grant_type: "authorization_code",
        }),
      });
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || "Google token exchange failed");
      }

      const channelResp = await fetch(
        "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
        { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
      );
      const channelJson = (await channelResp.json()) as {
        items?: Array<{
          id: string;
          snippet?: {
            title?: string;
            customUrl?: string;
            thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
          };
          statistics?: {
            subscriberCount?: string;
            videoCount?: string;
            viewCount?: string;
          };
        }>;
        error?: { message?: string };
      };

      if (!channelResp.ok) {
        throw new Error(channelJson.error?.message || "Unable to read YouTube channel details");
      }

      const items = channelJson.items || [];
      if (items.length === 0) {
        throw new Error("No YouTube channel found on this Google account.");
      }

      const existingSid = (req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined) || stateEntry.sessionId;
      const { sessionId, data: sessionData } = getOrCreateSession(existingSid);

      for (const ch of items) {
        const title = ch.snippet?.title || "YouTube Channel";
        const handle = ch.snippet?.customUrl || "";
        const detectedPreset = stateEntry.presetId || matchPresetId("youtube", title, handle);
        const existingIdx = sessionData.youtubeAccounts.findIndex((a) => a.channelId === ch.id);
        const record: ConnectedYouTubeAccount = {
          id: `yt_${ch.id}`,
          channelId: ch.id,
          title,
          handle,
          avatarUrl: ch.snippet?.thumbnails?.medium?.url || ch.snippet?.thumbnails?.default?.url,
          subscriberCount: ch.statistics?.subscriberCount ? Number(ch.statistics.subscriberCount) : undefined,
          videoCount: ch.statistics?.videoCount ? Number(ch.statistics.videoCount) : undefined,
          viewCount: ch.statistics?.viewCount ? Number(ch.statistics.viewCount) : undefined,
          accessToken: tokenData.access_token,
          refreshToken:
            tokenData.refresh_token ||
            (existingIdx !== -1 ? sessionData.youtubeAccounts[existingIdx].refreshToken : undefined),
          expiresAt: Date.now() + (tokenData.expires_in || 3500) * 1000,
          connectedAt: Date.now(),
          presetId: detectedPreset,
          scope: tokenData.scope,
        };
        if (existingIdx !== -1) {
          sessionData.youtubeAccounts[existingIdx] = record;
        } else {
          sessionData.youtubeAccounts.push(record);
        }
      }

      res.cookie(OAUTH_SESSION_COOKIE, sessionId, {
        ...SESSION_COOKIE_BASE,
        maxAge: SESSION_TTL_MS,
      });
      res.type("html").send(renderOAuthCallbackHtml(true, "youtube"));
    } catch (err) {
      console.error("YouTube OAuth callback error:", err);
      res
        .status(500)
        .type("html")
        .send(
          renderOAuthCallbackHtml(
            false,
            "youtube",
            err instanceof Error ? err.message : "YouTube authentication failed",
          ),
        );
    }
  });

  // 4. Instagram / Meta OAuth Authorization URL
  app.get("/api/auth/instagram/url", (req: Request, res: Response) => {
    const appId = process.env["META_APP_ID"]?.trim();
    if (!appId || !process.env["META_APP_SECRET"]?.trim()) {
      res.status(400).json({
        error: "META_APP_ID and META_APP_SECRET are not configured in Settings > Secrets.",
      });
      return;
    }

    const presetId = typeof req.query["presetId"] === "string" ? req.query["presetId"].slice(0, 60) : undefined;
    const existingSid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const { state, nonce } = createOAuthState("instagram", presetId, existingSid);

    res.cookie(OAUTH_STATE_COOKIE, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: STATE_TTL_MS,
    });

    const scopes = [
      "instagram_basic",
      "instagram_content_publish",
      "instagram_manage_comments",
      "instagram_manage_insights",
      "pages_show_list",
      "pages_read_engagement",
    ].join(",");

    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: getInstagramRedirectUri(),
      response_type: "code",
      scope: scopes,
      state,
    });

    res.json({ url: `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth?${params.toString()}` });
  });

  // 5. Instagram / Meta OAuth Callback (with & without trailing slash)
  app.get(["/auth/instagram/callback", "/auth/instagram/callback/"], async (req: Request, res: Response) => {
    const error = typeof req.query["error"] === "string" ? req.query["error"] : undefined;
    const errorDesc = typeof req.query["error_description"] === "string" ? req.query["error_description"] : undefined;
    const code = typeof req.query["code"] === "string" ? req.query["code"] : undefined;
    const state = typeof req.query["state"] === "string" ? req.query["state"] : undefined;
    const stateNonce = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;

    res.clearCookie(OAUTH_STATE_COOKIE, STATE_COOKIE_BASE);

    const stateEntry = consumeOAuthState(state, stateNonce, "instagram");
    if (error || !code || !stateEntry) {
      res
        .status(400)
        .type("html")
        .send(renderOAuthCallbackHtml(false, "instagram", errorDesc || error || "Invalid OAuth state"));
      return;
    }

    try {
      const appId = process.env["META_APP_ID"]?.trim() || "";
      const appSecret = process.env["META_APP_SECRET"]?.trim() || "";

      // Short-lived user token
      const shortUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`);
      shortUrl.searchParams.set("client_id", appId);
      shortUrl.searchParams.set("client_secret", appSecret);
      shortUrl.searchParams.set("redirect_uri", getInstagramRedirectUri());
      shortUrl.searchParams.set("code", code);

      const shortResp = await fetch(shortUrl.toString());
      const shortJson = (await shortResp.json()) as {
        access_token?: string;
        expires_in?: number;
        error?: { message?: string };
      };
      if (!shortResp.ok || !shortJson.access_token) {
        throw new Error(shortJson.error?.message || "Meta token exchange failed");
      }

      // Exchange for long-lived user token
      let userToken = shortJson.access_token;
      let expiresIn = shortJson.expires_in || 3600;
      const longUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token`);
      longUrl.searchParams.set("grant_type", "fb_exchange_token");
      longUrl.searchParams.set("client_id", appId);
      longUrl.searchParams.set("client_secret", appSecret);
      longUrl.searchParams.set("fb_exchange_token", shortJson.access_token);
      const longResp = await fetch(longUrl.toString());
      if (longResp.ok) {
        const longJson = (await longResp.json()) as { access_token?: string; expires_in?: number };
        if (longJson.access_token) {
          userToken = longJson.access_token;
          expiresIn = longJson.expires_in || 5184000;
        }
      }

      // Discover Facebook Pages linked to Instagram Business/Creator accounts
      const pagesUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts`);
      pagesUrl.searchParams.set("fields", "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}");
      pagesUrl.searchParams.set("access_token", userToken);
      const pagesResp = await fetch(pagesUrl.toString());
      const pagesJson = (await pagesResp.json()) as {
        data?: Array<{
          id: string;
          name?: string;
          access_token?: string;
          instagram_business_account?: {
            id: string;
            username?: string;
            name?: string;
            profile_picture_url?: string;
            followers_count?: number;
            media_count?: number;
          };
        }>;
        error?: { message?: string };
      };

      if (!pagesResp.ok) {
        throw new Error(pagesJson.error?.message || "Unable to fetch connected Facebook Pages.");
      }

      const igPages = (pagesJson.data || []).filter((p) => p.instagram_business_account?.id);
      if (igPages.length === 0) {
        throw new Error(
          "No Instagram Professional (Business or Creator) account linked to a Facebook Page was found.",
        );
      }

      const existingSid = (req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined) || stateEntry.sessionId;
      const { sessionId, data: sessionData } = getOrCreateSession(existingSid);

      for (const page of igPages) {
        const ig = page.instagram_business_account!;
        const username = ig.username || "";
        const displayName = ig.name || page.name || `@${username}`;
        const detectedPreset =
          igPages.length === 1 && stateEntry.presetId
            ? stateEntry.presetId
            : matchPresetId("instagram", displayName, username);

        const existingIdx = sessionData.instagramAccounts.findIndex((a) => a.igUserId === ig.id);
        const record: ConnectedInstagramAccount = {
          id: `ig_${ig.id}`,
          igUserId: ig.id,
          pageId: page.id,
          pageName: page.name,
          username,
          name: displayName,
          avatarUrl: ig.profile_picture_url,
          followersCount: ig.followers_count,
          mediaCount: ig.media_count,
          accessToken: page.access_token || userToken,
          expiresAt: Date.now() + expiresIn * 1000,
          connectedAt: Date.now(),
          presetId: detectedPreset,
        };
        if (existingIdx !== -1) {
          sessionData.instagramAccounts[existingIdx] = record;
        } else {
          sessionData.instagramAccounts.push(record);
        }
      }

      res.cookie(OAUTH_SESSION_COOKIE, sessionId, {
        ...SESSION_COOKIE_BASE,
        maxAge: SESSION_TTL_MS,
      });
      res.type("html").send(renderOAuthCallbackHtml(true, "instagram"));
    } catch (err) {
      console.error("Instagram OAuth callback error:", err);
      res
        .status(500)
        .type("html")
        .send(
          renderOAuthCallbackHtml(
            false,
            "instagram",
            err instanceof Error ? err.message : "Instagram authentication failed",
          ),
        );
    }
  });

  // 6. Disconnect account (Origin-checked POST)
  app.post("/api/social/disconnect", (req: Request, res: Response) => {
    if (!requireOrigin(req, res)) return;
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    if (!session) {
      res.json({ ok: true });
      return;
    }

    const platform = req.body?.platform;
    const accountId = typeof req.body?.accountId === "string" ? req.body.accountId : "";
    if (platform === "youtube") {
      session.youtubeAccounts = accountId
        ? session.youtubeAccounts.filter((a) => a.id !== accountId && a.channelId !== accountId)
        : [];
    } else if (platform === "instagram") {
      session.instagramAccounts = accountId
        ? session.instagramAccounts.filter((a) => a.id !== accountId && a.igUserId !== accountId)
        : [];
    } else if (platform === "all") {
      session.youtubeAccounts = [];
      session.instagramAccounts = [];
    } else {
      res.status(400).json({ error: "Invalid platform." });
      return;
    }

    if (session.youtubeAccounts.length === 0 && session.instagramAccounts.length === 0 && sid) {
      sessions.delete(sid);
      res.clearCookie(OAUTH_SESSION_COOKIE, SESSION_COOKIE_BASE);
    }
    res.json({ ok: true });
  });

  // ---------- YOUTUBE REAL DATA API v3 ROUTES ----------

  app.get("/api/social/youtube/videos", async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findYouTubeAccount(session, typeof req.query["accountId"] === "string" ? req.query["accountId"] : undefined);
    if (!account) {
      res.status(401).json({ error: "YouTube account is not connected yet." });
      return;
    }

    try {
      const token = await ensureFreshYouTubeToken(account);
      // 1. Get uploads playlist ID
      const chResp = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,statistics,snippet&id=${encodeURIComponent(account.channelId)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const chData = (await chResp.json()) as {
        items?: Array<{
          contentDetails?: { relatedPlaylists?: { uploads?: string } };
          statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
        }>;
        error?: { message?: string };
      };
      if (!chResp.ok) throw new Error(chData.error?.message || "Failed to load YouTube channel.");
      const stats = chData.items?.[0]?.statistics;
      if (stats) {
        account.subscriberCount = Number(stats.subscriberCount || 0);
        account.viewCount = Number(stats.viewCount || 0);
        account.videoCount = Number(stats.videoCount || 0);
      }

      const uploadsId = chData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploadsId) {
        res.json({ videos: [], channel: sanitizeYouTubeAccount(account) });
        return;
      }

      // 2. Fetch latest videos in uploads playlist
      const plResp = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=15&playlistId=${encodeURIComponent(uploadsId)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const plData = (await plResp.json()) as {
        items?: Array<{ contentDetails?: { videoId?: string } }>;
        error?: { message?: string };
      };
      if (!plResp.ok) throw new Error(plData.error?.message || "Failed to fetch uploaded videos.");

      const videoIds = (plData.items || [])
        .map((it) => it.contentDetails?.videoId)
        .filter((id): id is string => Boolean(id));

      if (videoIds.length === 0) {
        res.json({ videos: [], channel: sanitizeYouTubeAccount(account) });
        return;
      }

      const vResp = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,status,contentDetails&id=${encodeURIComponent(videoIds.join(","))}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const vData = (await vResp.json()) as {
        items?: Array<{
          id: string;
          snippet?: {
            title?: string;
            description?: string;
            publishedAt?: string;
            tags?: string[];
            thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
          };
          statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
          status?: { privacyStatus?: string; publishAt?: string; uploadStatus?: string };
          contentDetails?: { duration?: string };
        }>;
        error?: { message?: string };
      };
      if (!vResp.ok) throw new Error(vData.error?.message || "Failed to fetch video metrics.");

      const videos = (vData.items || []).map((v) => ({
        id: v.id,
        title: v.snippet?.title || "Untitled Video",
        description: v.snippet?.description || "",
        publishedAt: v.snippet?.publishedAt,
        thumbnailUrl: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url,
        tags: v.snippet?.tags || [],
        privacyStatus: v.status?.privacyStatus || "private",
        publishAt: v.status?.publishAt,
        uploadStatus: v.status?.uploadStatus,
        duration: v.contentDetails?.duration,
        views: Number(v.statistics?.viewCount || 0),
        likes: Number(v.statistics?.likeCount || 0),
        comments: Number(v.statistics?.commentCount || 0),
        url: `https://www.youtube.com/watch?v=${v.id}`,
      }));

      res.json({ videos, channel: sanitizeYouTubeAccount(account) });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to load YouTube videos." });
    }
  });

  app.get("/api/social/youtube/analytics", async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findYouTubeAccount(session, typeof req.query["accountId"] === "string" ? req.query["accountId"] : undefined);
    if (!account) {
      res.status(401).json({ error: "YouTube account is not connected yet." });
      return;
    }

    try {
      const token = await ensureFreshYouTubeToken(account);
      const endDate = new Date().toISOString().slice(0, 10);
      const startDate = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      const url = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
      url.searchParams.set("ids", "channel==MINE");
      url.searchParams.set("startDate", startDate);
      url.searchParams.set("endDate", endDate);
      url.searchParams.set("metrics", "views,estimatedMinutesWatched,averageViewDuration,likes,comments,subscribersGained");

      const analyticsResp = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!analyticsResp.ok) {
        const errJson = (await analyticsResp.json().catch(() => ({}))) as { error?: { message?: string } };
        res.json({
          available: false,
          channel: sanitizeYouTubeAccount(account),
          unavailableReason:
            errJson.error?.message ||
            "YouTube Analytics API report unavailable (enable YouTube Analytics API in Google Cloud Console and reconnect).",
          metrics: {
            subscribers: account.subscriberCount ?? null,
            totalViews: account.viewCount ?? null,
            videoCount: account.videoCount ?? null,
            views28d: null,
            watchTimeMinutes28d: null,
            avgViewDurationSec: null,
            likes28d: null,
            comments28d: null,
            subscribersGained28d: null,
          },
          range: { startDate, endDate },
        });
        return;
      }

      const data = (await analyticsResp.json()) as { rows?: number[][] };
      const row = data.rows?.[0] || [];
      res.json({
        available: true,
        channel: sanitizeYouTubeAccount(account),
        range: { startDate, endDate },
        metrics: {
          subscribers: account.subscriberCount ?? null,
          totalViews: account.viewCount ?? null,
          videoCount: account.videoCount ?? null,
          views28d: row[0] ?? 0,
          watchTimeMinutes28d: row[1] ?? 0,
          avgViewDurationSec: row[2] ?? 0,
          likes28d: row[3] ?? 0,
          comments28d: row[4] ?? 0,
          subscribersGained28d: row[5] ?? 0,
        },
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "YouTube analytics request failed." });
    }
  });

  app.get("/api/social/youtube/comments", async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findYouTubeAccount(session, typeof req.query["accountId"] === "string" ? req.query["accountId"] : undefined);
    if (!account) {
      res.status(401).json({ error: "YouTube account is not connected yet." });
      return;
    }

    try {
      const token = await ensureFreshYouTubeToken(account);
      const url = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
      url.searchParams.set("part", "snippet,replies");
      url.searchParams.set("allThreadsRelatedToChannelId", account.channelId);
      url.searchParams.set("maxResults", "25");
      url.searchParams.set("order", "time");

      const resp = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
      const data = (await resp.json()) as {
        items?: Array<{
          id: string;
          snippet?: {
            videoId?: string;
            totalReplyCount?: number;
            topLevelComment?: {
              id: string;
              snippet?: {
                authorDisplayName?: string;
                authorProfileImageUrl?: string;
                textDisplay?: string;
                textOriginal?: string;
                likeCount?: number;
                publishedAt?: string;
              };
            };
          };
        }>;
        error?: { message?: string };
      };
      if (!resp.ok) throw new Error(data.error?.message || "Failed to fetch YouTube comments.");

      const comments = (data.items || []).map((t) => {
        const top = t.snippet?.topLevelComment;
        return {
          id: top?.id || t.id,
          threadId: t.id,
          platform: "youtube" as const,
          accountId: account.id,
          accountName: account.title,
          videoId: t.snippet?.videoId,
          authorName: top?.snippet?.authorDisplayName || "Viewer",
          authorAvatar: top?.snippet?.authorProfileImageUrl,
          text: top?.snippet?.textOriginal || top?.snippet?.textDisplay || "",
          likeCount: top?.snippet?.likeCount || 0,
          replyCount: t.snippet?.totalReplyCount || 0,
          publishedAt: top?.snippet?.publishedAt,
        };
      });

      res.json({ comments });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to load YouTube comments." });
    }
  });

  // Upload real video (or Short) to YouTube via resumable upload (REQUIRES confirmed === "true")
  app.post(
    "/api/social/youtube/upload",
    (req, res, next) => {
      if (!requireOrigin(req, res)) return;
      uploadMiddleware.fields([
        { name: "video", maxCount: 1 },
        { name: "thumbnail", maxCount: 1 },
      ])(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : "File upload error." });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
      const session = getSession(sid);
      const accountId = typeof req.body?.accountId === "string" ? req.body.accountId : undefined;
      const account = findYouTubeAccount(session, accountId);
      if (!account) {
        res.status(401).json({ error: "YouTube account is not connected yet." });
        return;
      }

      if (String(req.body?.confirmed) !== "true") {
        res.status(400).json({
          error: "Explicit user approval is required before uploading a video to YouTube.",
        });
        return;
      }

      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const videoFile = files?.video?.[0];
      const thumbFile = files?.thumbnail?.[0];
      if (!videoFile) {
        res.status(400).json({ error: "Please attach a video file to upload." });
        return;
      }

      const title = (typeof req.body?.title === "string" ? req.body.title.trim() : "").slice(0, 100);
      if (!title) {
        res.status(400).json({ error: "Video title is required." });
        return;
      }
      const isShort = String(req.body?.isShort) === "true";
      const rawDesc = (typeof req.body?.description === "string" ? req.body.description.trim() : "").slice(0, 4900);
      const description = isShort && !/#shorts/i.test(rawDesc) ? `${rawDesc}\n\n#Shorts`.trim() : rawDesc;
      const tags = parseTags(req.body?.tags);
      const publishAtRaw = typeof req.body?.publishAt === "string" ? req.body.publishAt.trim() : "";
      const requestedPrivacy =
        req.body?.privacyStatus === "public" || req.body?.privacyStatus === "unlisted"
          ? req.body.privacyStatus
          : "private";

      const statusObj: Record<string, unknown> = {
        privacyStatus: publishAtRaw ? "private" : requestedPrivacy,
        selfDeclaredMadeForKids: false,
      };
      if (publishAtRaw) {
        const parsedDate = new Date(publishAtRaw);
        if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now() + 60_000) {
          res.status(400).json({ error: "Scheduled publish time must be a valid future date/time." });
          return;
        }
        statusObj.publishAt = parsedDate.toISOString();
      }

      try {
        const token = await ensureFreshYouTubeToken(account);
        // Step 1: Initiate resumable upload
        const initResp = await fetch(
          "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json; charset=UTF-8",
              "X-Upload-Content-Length": String(videoFile.size),
              "X-Upload-Content-Type": videoFile.mimetype || "video/mp4",
            },
            body: JSON.stringify({
              snippet: {
                title,
                description,
                tags,
                categoryId: "28", // Science & Technology default (editable on YouTube Studio)
              },
              status: statusObj,
            }),
          },
        );

        if (!initResp.ok) {
          const errText = await initResp.text();
          throw new Error(`YouTube upload init failed (${initResp.status}): ${errText.slice(0, 260)}`);
        }

        const uploadUrl = initResp.headers.get("location");
        if (!uploadUrl) {
          throw new Error("YouTube did not return a resumable upload location.");
        }

        // Step 2: Upload video binary buffer
        const putResp = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": videoFile.mimetype || "video/mp4",
            "Content-Length": String(videoFile.size),
          },
          body: new Uint8Array(videoFile.buffer),
        });
        const uploadedData = (await putResp.json()) as {
          id?: string;
          snippet?: { title?: string };
          status?: { privacyStatus?: string; publishAt?: string; uploadStatus?: string };
          error?: { message?: string };
        };
        if (!putResp.ok || !uploadedData.id) {
          throw new Error(uploadedData.error?.message || "YouTube video upload failed.");
        }

        // Step 3: Optional custom thumbnail
        let thumbnailNote: string | undefined;
        if (thumbFile && thumbFile.mimetype.startsWith("image/")) {
          const thumbResp = await fetch(
            `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(uploadedData.id)}`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": thumbFile.mimetype,
              },
              body: new Uint8Array(thumbFile.buffer),
            },
          );
          thumbnailNote = thumbResp.ok
            ? "Custom thumbnail uploaded."
            : "Video uploaded, but custom thumbnail was rejected (requires verified YouTube channel).";
        }

        res.json({
          ok: true,
          videoId: uploadedData.id,
          title: uploadedData.snippet?.title || title,
          privacyStatus: uploadedData.status?.privacyStatus,
          publishAt: uploadedData.status?.publishAt,
          uploadStatus: uploadedData.status?.uploadStatus,
          url: `https://www.youtube.com/watch?v=${uploadedData.id}`,
          thumbnailNote,
        });
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : "YouTube upload failed." });
      }
    },
  );

  // Reply to YouTube comment (REQUIRES confirmed: true + Origin check)
  app.post("/api/social/youtube/comments/reply", async (req: Request, res: Response) => {
    if (!requireOrigin(req, res)) return;
    if (req.body?.confirmed !== true) {
      res.status(400).json({ error: "Explicit user approval is required before replying publicly." });
      return;
    }

    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findYouTubeAccount(session, typeof req.body?.accountId === "string" ? req.body.accountId : undefined);
    if (!account) {
      res.status(401).json({ error: "YouTube account is not connected yet." });
      return;
    }

    const parentId = typeof req.body?.parentId === "string" ? req.body.parentId.trim() : "";
    const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 1000) : "";
    if (!parentId || !text) {
      res.status(400).json({ error: "Comment ID and reply text are required." });
      return;
    }

    try {
      const token = await ensureFreshYouTubeToken(account);
      const resp = await fetch("https://www.googleapis.com/youtube/v3/comments?part=snippet", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          snippet: { parentId, textOriginal: text },
        }),
      });
      const data = (await resp.json()) as { id?: string; error?: { message?: string } };
      if (!resp.ok) throw new Error(data.error?.message || "Failed to post YouTube reply.");
      res.json({ ok: true, replyId: data.id });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to post YouTube reply." });
    }
  });

  // Delete YouTube comment (REQUIRES confirmed: true + Origin check)
  app.delete("/api/social/youtube/comments/:id", async (req: Request, res: Response) => {
    if (!requireOrigin(req, res)) return;
    if (req.body?.confirmed !== true && req.query["confirmed"] !== "true") {
      res.status(400).json({ error: "Explicit user approval is required before deleting a comment." });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const accountId =
      typeof req.body?.accountId === "string"
        ? req.body.accountId
        : typeof req.query["accountId"] === "string"
          ? req.query["accountId"]
          : undefined;
    const account = findYouTubeAccount(session, accountId);
    if (!account) {
      res.status(401).json({ error: "YouTube account is not connected yet." });
      return;
    }

    const commentId = String(req.params.id || "").trim();
    if (!commentId) {
      res.status(400).json({ error: "Comment ID is required." });
      return;
    }

    try {
      const token = await ensureFreshYouTubeToken(account);
      const resp = await fetch(
        `https://www.googleapis.com/youtube/v3/comments?id=${encodeURIComponent(commentId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(`Failed to delete comment (${resp.status}): ${txt.slice(0, 180)}`);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to delete comment." });
    }
  });

  // ---------- INSTAGRAM GRAPH API ROUTES ----------

  app.get("/api/social/instagram/media", async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findInstagramAccount(
      session,
      typeof req.query["accountId"] === "string" ? req.query["accountId"] : undefined,
    );
    if (!account) {
      res.status(401).json({ error: "Instagram account is not connected yet." });
      return;
    }

    try {
      const url = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/${account.igUserId}/media`);
      url.searchParams.set(
        "fields",
        "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
      );
      url.searchParams.set("limit", "15");
      url.searchParams.set("access_token", account.accessToken);

      const resp = await fetch(url.toString());
      const data = (await resp.json()) as {
        data?: Array<{
          id: string;
          caption?: string;
          media_type?: string;
          media_product_type?: string;
          media_url?: string;
          thumbnail_url?: string;
          permalink?: string;
          timestamp?: string;
          like_count?: number;
          comments_count?: number;
        }>;
        error?: { message?: string };
      };
      if (!resp.ok) throw new Error(data.error?.message || "Failed to load Instagram media.");

      res.json({
        account: sanitizeInstagramAccount(account),
        media: (data.data || []).map((m) => ({
          id: m.id,
          caption: m.caption || "",
          mediaType: m.media_product_type || m.media_type || "MEDIA",
          thumbnailUrl: m.thumbnail_url || m.media_url,
          permalink: m.permalink,
          timestamp: m.timestamp,
          likes: m.like_count ?? null,
          comments: m.comments_count ?? null,
        })),
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to load Instagram media." });
    }
  });

  app.get("/api/social/instagram/insights", async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findInstagramAccount(
      session,
      typeof req.query["accountId"] === "string" ? req.query["accountId"] : undefined,
    );
    if (!account) {
      res.status(401).json({ error: "Instagram account is not connected yet." });
      return;
    }

    try {
      const url = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/${account.igUserId}/insights`);
      url.searchParams.set("metric", "reach,profile_views");
      url.searchParams.set("period", "day");
      url.searchParams.set("access_token", account.accessToken);

      const resp = await fetch(url.toString());
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
        res.json({
          available: false,
          account: sanitizeInstagramAccount(account),
          unavailableReason:
            errJson.error?.message ||
            "Instagram insights require instagram_manage_insights permission and sufficient account activity.",
          metrics: {
            followers: account.followersCount ?? null,
            mediaCount: account.mediaCount ?? null,
            reachRecent: null,
            profileViewsRecent: null,
            watchTime: null,
          },
        });
        return;
      }

      const data = (await resp.json()) as {
        data?: Array<{ name: string; values?: Array<{ value: number }> }>;
      };
      const reachSeries = data.data?.find((d) => d.name === "reach")?.values || [];
      const pvSeries = data.data?.find((d) => d.name === "profile_views")?.values || [];
      const reachTotal = reachSeries.reduce((s, v) => s + (Number(v.value) || 0), 0);
      const pvTotal = pvSeries.reduce((s, v) => s + (Number(v.value) || 0), 0);

      res.json({
        available: true,
        account: sanitizeInstagramAccount(account),
        metrics: {
          followers: account.followersCount ?? null,
          mediaCount: account.mediaCount ?? null,
          reachRecent: reachTotal,
          profileViewsRecent: pvTotal,
          watchTime: null, // Not provided directly by standard account-level IG insights
        },
        unavailableNote: "Watch time is not exposed at account level by the Instagram Graph API.",
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to fetch Instagram insights." });
    }
  });

  app.get("/api/social/instagram/comments", async (req: Request, res: Response) => {
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findInstagramAccount(
      session,
      typeof req.query["accountId"] === "string" ? req.query["accountId"] : undefined,
    );
    if (!account) {
      res.status(401).json({ error: "Instagram account is not connected yet." });
      return;
    }

    try {
      const mediaUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/${account.igUserId}/media`);
      mediaUrl.searchParams.set("fields", "id,caption,comments.limit(10){id,text,username,timestamp,like_count}");
      mediaUrl.searchParams.set("limit", "10");
      mediaUrl.searchParams.set("access_token", account.accessToken);

      const resp = await fetch(mediaUrl.toString());
      const data = (await resp.json()) as {
        data?: Array<{
          id: string;
          caption?: string;
          comments?: {
            data?: Array<{ id: string; text?: string; username?: string; timestamp?: string; like_count?: number }>;
          };
        }>;
        error?: { message?: string };
      };
      if (!resp.ok) throw new Error(data.error?.message || "Failed to fetch Instagram comments.");

      const comments = (data.data || []).flatMap((m) =>
        (m.comments?.data || []).map((c) => ({
          id: c.id,
          threadId: m.id,
          platform: "instagram" as const,
          accountId: account.id,
          accountName: account.name || `@${account.username}`,
          mediaId: m.id,
          authorName: c.username ? `@${c.username}` : "Instagram User",
          text: c.text || "",
          likeCount: c.like_count || 0,
          replyCount: 0,
          publishedAt: c.timestamp,
        })),
      );

      res.json({ comments });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to load Instagram comments." });
    }
  });

  // Publish Reel or Image post to Instagram via Graph API (requires public HTTPS mediaUrl & confirmed: true)
  app.post("/api/social/instagram/publish", async (req: Request, res: Response) => {
    if (!requireOrigin(req, res)) return;
    if (req.body?.confirmed !== true) {
      res.status(400).json({ error: "Explicit user approval is required before publishing to Instagram." });
      return;
    }

    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findInstagramAccount(session, typeof req.body?.accountId === "string" ? req.body.accountId : undefined);
    if (!account) {
      res.status(401).json({ error: "Instagram account is not connected yet." });
      return;
    }

    const mediaType = req.body?.mediaType === "IMAGE" ? "IMAGE" : "REELS";
    const rawMediaUrl = typeof req.body?.mediaUrl === "string" ? req.body.mediaUrl.trim() : "";
    const urlCheck = validateSafeHttpUrl(rawMediaUrl);
    if (!urlCheck.valid || !urlCheck.normalized || !urlCheck.normalized.startsWith("https://")) {
      res.status(400).json({
        error: "Instagram Graph API requires a publicly reachable HTTPS media URL for publishing Reels or images.",
      });
      return;
    }

    const caption = typeof req.body?.caption === "string" ? req.body.caption.trim().slice(0, 2200) : "";

    try {
      // Step 1: Create media container
      const createParams = new URLSearchParams({
        caption,
        access_token: account.accessToken,
      });
      if (mediaType === "REELS") {
        createParams.set("media_type", "REELS");
        createParams.set("video_url", urlCheck.normalized);
        createParams.set("share_to_feed", "true");
      } else {
        createParams.set("image_url", urlCheck.normalized);
      }

      const containerResp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${account.igUserId}/media`,
        { method: "POST", body: createParams },
      );
      const containerJson = (await containerResp.json()) as { id?: string; error?: { message?: string } };
      if (!containerResp.ok || !containerJson.id) {
        throw new Error(containerJson.error?.message || "Failed to create Instagram media container.");
      }

      // Step 2: Poll container briefly if Reel is processing
      if (mediaType === "REELS") {
        for (let attempt = 0; attempt < 6; attempt++) {
          const statusUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/${containerJson.id}`);
          statusUrl.searchParams.set("fields", "status_code,status");
          statusUrl.searchParams.set("access_token", account.accessToken);
          const sResp = await fetch(statusUrl.toString());
          if (sResp.ok) {
            const sJson = (await sResp.json()) as { status_code?: string; status?: string };
            if (sJson.status_code === "FINISHED") break;
            if (sJson.status_code === "ERROR") {
              throw new Error(sJson.status || "Instagram video processing failed.");
            }
          }
          await new Promise((r) => setTimeout(r, 2500));
        }
      }

      // Step 3: Publish container
      const pubParams = new URLSearchParams({
        creation_id: containerJson.id,
        access_token: account.accessToken,
      });
      const pubResp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${account.igUserId}/media_publish`,
        { method: "POST", body: pubParams },
      );
      const pubJson = (await pubResp.json()) as { id?: string; error?: { message?: string } };
      if (!pubResp.ok || !pubJson.id) {
        throw new Error(
          pubJson.error?.message ||
            "Media container created, but publishing is not finished yet. Please check your Instagram account.",
        );
      }

      res.json({ ok: true, mediaId: pubJson.id, creationId: containerJson.id });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Instagram publish failed." });
    }
  });

  app.post("/api/social/instagram/comments/reply", async (req: Request, res: Response) => {
    if (!requireOrigin(req, res)) return;
    if (req.body?.confirmed !== true) {
      res.status(400).json({ error: "Explicit user approval is required before replying publicly." });
      return;
    }

    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const account = findInstagramAccount(session, typeof req.body?.accountId === "string" ? req.body.accountId : undefined);
    if (!account) {
      res.status(401).json({ error: "Instagram account is not connected yet." });
      return;
    }

    const commentId = typeof req.body?.commentId === "string" ? req.body.commentId.trim() : "";
    const message = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 1000) : "";
    if (!commentId || !message) {
      res.status(400).json({ error: "Comment ID and reply text are required." });
      return;
    }

    try {
      const resp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(commentId)}/replies`,
        {
          method: "POST",
          body: new URLSearchParams({ message, access_token: account.accessToken }),
        },
      );
      const data = (await resp.json()) as { id?: string; error?: { message?: string } };
      if (!resp.ok) throw new Error(data.error?.message || "Failed to post Instagram reply.");
      res.json({ ok: true, replyId: data.id });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to post Instagram reply." });
    }
  });

  // ---------- GEMINI AI CONTENT, COMMENT CLASSIFICATION & AGENT PLANNING ----------

  app.post("/api/social/prepare-content", async (req: Request, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }
    const platform = req.body?.platform === "instagram" ? "instagram" : "youtube";
    const channelName =
      typeof req.body?.channelName === "string" && req.body.channelName.trim()
        ? req.body.channelName.trim().slice(0, 80)
        : platform === "youtube"
          ? "Tech Chhotu Tiwari"
          : "Chhotu Vlogs 40";
    const topic = typeof req.body?.topic === "string" ? req.body.topic.trim().slice(0, 500) : "";
    if (!topic) {
      res.status(400).json({ error: "Please provide a topic or video idea." });
      return;
    }
    const format = typeof req.body?.format === "string" ? req.body.format.slice(0, 30) : platform === "youtube" ? "video" : "reel";
    const language = typeof req.body?.language === "string" ? req.body.language : "hindi_awadhi";

    const preset = PRECONFIGURED_CHANNELS.find((p) => p.displayName.toLowerCase() === channelName.toLowerCase());

    try {
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        input: [
          `Prepare complete publishing copy for ${platform.toUpperCase()} channel "${channelName}" (${format}).`,
          preset ? `Channel Niche: ${preset.niche}\nTone: ${preset.defaultTone}` : "",
          `Topic / Idea: ${topic}`,
          language === "awadhi"
            ? "Write primarily in sweet, natural Awadhi mixed with simple Hindi."
            : "Write in simple, natural, high-retention Hindi (or light Hinglish hashtags where helpful).",
          "Make title catchy, honest (no misleading clickbait), and concise.",
        ]
          .filter(Boolean)
          .join("\n"),
        store: false,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              description: { type: "string" },
              caption: { type: "string" },
              tags: { type: "array", items: { type: "string" } },
              hashtags: { type: "array", items: { type: "string" } },
              hookLine: { type: "string" },
              thumbnailIdea: { type: "string" },
              bestTimeHint: { type: "string" },
            },
            required: ["title", "description", "caption", "tags", "hashtags", "hookLine", "thumbnailIdea", "bestTimeHint"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      res.json({
        title: String(parsed.title || "").slice(0, 100),
        description: String(parsed.description || "").slice(0, 4000),
        caption: String(parsed.caption || "").slice(0, 2200),
        tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 15) : [],
        hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.map(String).slice(0, 15) : [],
        hookLine: String(parsed.hookLine || "").slice(0, 200),
        thumbnailIdea: String(parsed.thumbnailIdea || "").slice(0, 240),
        bestTimeHint: String(parsed.bestTimeHint || "").slice(0, 120),
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to prepare content." });
    }
  });

  app.post("/api/social/classify-comments", async (req: Request, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }
    const rawComments = Array.isArray(req.body?.comments) ? req.body.comments : [];
    const comments = rawComments
      .slice(0, 25)
      .filter((c: unknown): c is { id: string; text: string; authorName?: string } =>
        Boolean(c && typeof c === "object" && typeof (c as { id?: unknown }).id === "string" && typeof (c as { text?: unknown }).text === "string"),
      )
      .map((c: { id: string; text: string; authorName?: string }) => ({
        id: c.id.slice(0, 120),
        authorName: (c.authorName || "Viewer").slice(0, 80),
        text: c.text.slice(0, 500),
      }));

    if (comments.length === 0) {
      res.json({ classifications: [] });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        input: [
          "Classify each REAL social media comment and draft a polite, warm, natural Hindi/Awadhi reply suggestion (for user approval; never promise DMs, money, or giveaways).",
          "Categories: praise, question, suggestion, spam, unwanted, neutral.",
          "Mark isFlagged=true only for spam, scams, hate, or unwanted comments.",
          JSON.stringify(comments),
        ].join("\n"),
        store: false,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              classifications: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    category: { type: "string", enum: ["praise", "question", "suggestion", "spam", "unwanted", "neutral"] },
                    isFlagged: { type: "boolean" },
                    reason: { type: "string" },
                    suggestedReply: { type: "string" },
                  },
                  required: ["id", "category", "isFlagged", "suggestedReply"],
                },
              },
            },
            required: ["classifications"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{"classifications":[]}');
      res.json({ classifications: Array.isArray(parsed.classifications) ? parsed.classifications : [] });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to classify comments." });
    }
  });

  app.post("/api/social/agent-plan", async (req: Request, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    const connectedSummary = {
      youtube: (session?.youtubeAccounts || []).map((a) => ({
        title: a.title,
        subscribers: a.subscriberCount,
        videos: a.videoCount,
        views: a.viewCount,
      })),
      instagram: (session?.instagramAccounts || []).map((a) => ({
        name: a.name,
        username: a.username,
        followers: a.followersCount,
        posts: a.mediaCount,
      })),
    };

    const pendingDrafts = Array.isArray(req.body?.pendingDrafts)
      ? req.body.pendingDrafts.slice(0, 20)
      : [];
    const recentPerformance = Array.isArray(req.body?.recentPerformance)
      ? req.body.recentPerformance.slice(0, 12)
      : [];

    try {
      const interaction = await ai.interactions.create({
        model: TEXT_MODEL,
        input: [
          "You are ZOYA AI, autonomous Social Media Manager for Chhotu Tiwari's channels:",
          "- YouTube: Tech Chhotu Tiwari",
          "- Instagram: Chhotu Vlogs 40, Chhotu Vlogs 360",
          "Prepare today's honest daily action plan in simple natural Hindi (with light Awadhi warmth).",
          "CRITICAL: Never invent fake views, fake subscribers, or fake comments. If a channel is disconnected, explicitly recommend connecting it to pull live analytics.",
          "Require user confirmation before any public publish/reply/delete.",
          `Connected accounts: ${JSON.stringify(connectedSummary)}`,
          `Pending drafts/calendar items: ${JSON.stringify(pendingDrafts)}`,
          `Recent real performance: ${JSON.stringify(recentPerformance)}`,
        ].join("\n"),
        store: false,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              summary: { type: "string" },
              recommendedChannel: { type: "string" },
              recommendedTopic: { type: "string" },
              dailyTasks: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    channel: { type: "string" },
                    platform: { type: "string", enum: ["youtube", "instagram"] },
                    action: { type: "string" },
                    priority: { type: "string", enum: ["high", "medium", "low"] },
                    requiresApproval: { type: "boolean" },
                  },
                  required: ["channel", "platform", "action", "priority", "requiresApproval"],
                },
              },
              analyticsInsight: { type: "string" },
            },
            required: ["summary", "recommendedChannel", "recommendedTopic", "dailyTasks", "analyticsInsight"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      res.json(parsed);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Failed to generate daily plan." });
    }
  });

  // ---------- UNIFIED DAILY / WEEKLY / MONTHLY ANALYTICS ----------

  app.get("/api/social/analytics/unified", async (req: Request, res: Response) => {
    const periodRaw = typeof req.query["period"] === "string" ? req.query["period"] : "monthly";
    const period: "daily" | "weekly" | "monthly" =
      periodRaw === "daily" || periodRaw === "weekly" ? periodRaw : "monthly";
    const days = period === "daily" ? 1 : period === "weekly" ? 7 : 30;
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const sid = req.cookies?.[OAUTH_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);

    if (!session || (session.youtubeAccounts.length === 0 && session.instagramAccounts.length === 0)) {
      res.json({
        period,
        range: { startDate, endDate },
        anyConnected: false,
        totals: {
          views: null,
          likes: null,
          comments: null,
          shares: null,
          subscribers: null,
          followers: null,
          reach: null,
          impressions: null,
        },
        youtube: [],
        instagram: [],
        topContent: [],
        notes: [
          "कोई अकाउंट अभी कनेक्ट नहीं है। असली रिपोर्ट देखने के लिए Google OAuth (YouTube) और Meta OAuth (Instagram) से अकाउंट कनेक्ट करें।",
        ],
      });
      return;
    }

    const ytResults: Array<Record<string, unknown>> = [];
    const igResults: Array<Record<string, unknown>> = [];
    const topContent: Array<{
      platform: "youtube" | "instagram";
      accountName: string;
      title: string;
      views: number | null;
      likes: number | null;
      comments: number | null;
      url?: string;
      thumbnailUrl?: string;
    }> = [];
    const notes: string[] = [];

    let totalViews = 0;
    let hasViews = false;
    let totalLikes = 0;
    let hasLikes = false;
    let totalComments = 0;
    let hasComments = false;
    let totalSubs = 0;
    let hasSubs = false;
    let totalFollowers = 0;
    let hasFollowers = false;
    let totalReach = 0;
    let hasReach = false;
    let totalImpressions = 0;
    let hasImpressions = false;

    for (const yt of session.youtubeAccounts) {
      if (typeof yt.subscriberCount === "number") {
        totalSubs += yt.subscriberCount;
        hasSubs = true;
      }
      try {
        const token = await ensureFreshYouTubeToken(yt);
        const aUrl = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
        aUrl.searchParams.set("ids", "channel==MINE");
        aUrl.searchParams.set("startDate", startDate);
        aUrl.searchParams.set("endDate", endDate);
        aUrl.searchParams.set("metrics", "views,likes,comments,shares,estimatedMinutesWatched,subscribersGained");
        aUrl.searchParams.set("dimensions", "day");
        const aResp = await fetch(aUrl.toString(), { headers: { Authorization: `Bearer ${token}` } });

        let periodViews: number | null = null;
        let periodLikes: number | null = null;
        let periodComments: number | null = null;
        let periodShares: number | null = null;
        let watchMinutes: number | null = null;
        const dailySeries: Array<{ date: string; views: number }> = [];

        if (aResp.ok) {
          const aJson = (await aResp.json()) as { rows?: Array<[string, number, number, number, number, number, number]> };
          const rows = aJson.rows || [];
          periodViews = 0;
          periodLikes = 0;
          periodComments = 0;
          periodShares = 0;
          watchMinutes = 0;
          for (const r of rows) {
            dailySeries.push({ date: String(r[0]), views: Number(r[1] || 0) });
            periodViews += Number(r[1] || 0);
            periodLikes += Number(r[2] || 0);
            periodComments += Number(r[3] || 0);
            periodShares += Number(r[4] || 0);
            watchMinutes += Number(r[5] || 0);
          }
          totalViews += periodViews;
          hasViews = true;
          totalLikes += periodLikes;
          hasLikes = true;
          totalComments += periodComments;
          hasComments = true;
        } else {
          notes.push(`${yt.title}: YouTube Analytics API रिपोर्ट उपलब्ध नहीं (Google Cloud में YouTube Analytics API सक्षम करें)।`);
        }

        // Top recent videos via Data API
        const chResp = await fetch(
          `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${encodeURIComponent(yt.channelId)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (chResp.ok) {
          const chJson = (await chResp.json()) as {
            items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>;
          };
          const uploadsId = chJson.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
          if (uploadsId) {
            const plResp = await fetch(
              `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=10&playlistId=${encodeURIComponent(uploadsId)}`,
              { headers: { Authorization: `Bearer ${token}` } },
            );
            if (plResp.ok) {
              const plJson = (await plResp.json()) as { items?: Array<{ contentDetails?: { videoId?: string } }> };
              const vids = (plJson.items || []).map((i) => i.contentDetails?.videoId).filter(Boolean).join(",");
              if (vids) {
                const vResp = await fetch(
                  `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(vids)}`,
                  { headers: { Authorization: `Bearer ${token}` } },
                );
                if (vResp.ok) {
                  const vJson = (await vResp.json()) as {
                    items?: Array<{
                      id: string;
                      snippet?: { title?: string; thumbnails?: { medium?: { url?: string } } };
                      statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
                    }>;
                  };
                  for (const v of vJson.items || []) {
                    topContent.push({
                      platform: "youtube",
                      accountName: yt.title,
                      title: v.snippet?.title || "Video",
                      views: Number(v.statistics?.viewCount || 0),
                      likes: Number(v.statistics?.likeCount || 0),
                      comments: Number(v.statistics?.commentCount || 0),
                      url: `https://www.youtube.com/watch?v=${v.id}`,
                      thumbnailUrl: v.snippet?.thumbnails?.medium?.url,
                    });
                  }
                }
              }
            }
          }
        }

        ytResults.push({
          ...sanitizeYouTubeAccount(yt),
          periodViews,
          periodLikes,
          periodComments,
          periodShares,
          watchMinutes,
          dailySeries,
        });
      } catch (err) {
        notes.push(`${yt.title}: ${err instanceof Error ? err.message : "डेटा लोड नहीं हो सका।"}`);
      }
    }

    for (const ig of session.instagramAccounts) {
      if (typeof ig.followersCount === "number") {
        totalFollowers += ig.followersCount;
        hasFollowers = true;
      }
      try {
        const iUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/${ig.igUserId}/insights`);
        iUrl.searchParams.set("metric", "reach,impressions,profile_views");
        iUrl.searchParams.set("period", "day");
        iUrl.searchParams.set("since", String(Math.floor(new Date(startDate).getTime() / 1000)));
        iUrl.searchParams.set("until", String(Math.floor(Date.now() / 1000)));
        iUrl.searchParams.set("access_token", ig.accessToken);
        const iResp = await fetch(iUrl.toString());
        let igReach: number | null = null;
        let igImpressions: number | null = null;
        if (iResp.ok) {
          const iJson = (await iResp.json()) as {
            data?: Array<{ name: string; values?: Array<{ value: number }> }>;
          };
          const rSeries = iJson.data?.find((d) => d.name === "reach")?.values || [];
          const impSeries = iJson.data?.find((d) => d.name === "impressions")?.values || [];
          igReach = rSeries.reduce((s, v) => s + Number(v.value || 0), 0);
          igImpressions = impSeries.reduce((s, v) => s + Number(v.value || 0), 0);
          totalReach += igReach;
          hasReach = true;
          totalImpressions += igImpressions;
          hasImpressions = true;
        } else {
          notes.push(`${ig.name}: Instagram Insights सीमित या उपलब्ध नहीं।`);
        }

        // Media / Reels performance
        const mUrl = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/${ig.igUserId}/media`);
        mUrl.searchParams.set("fields", "id,caption,media_product_type,thumbnail_url,media_url,permalink,like_count,comments_count");
        mUrl.searchParams.set("limit", "10");
        mUrl.searchParams.set("access_token", ig.accessToken);
        const mResp = await fetch(mUrl.toString());
        let igLikesSum = 0;
        let igCommentsSum = 0;
        if (mResp.ok) {
          const mJson = (await mResp.json()) as {
            data?: Array<{
              id: string;
              caption?: string;
              media_product_type?: string;
              thumbnail_url?: string;
              media_url?: string;
              permalink?: string;
              like_count?: number;
              comments_count?: number;
            }>;
          };
          for (const m of mJson.data || []) {
            igLikesSum += Number(m.like_count || 0);
            igCommentsSum += Number(m.comments_count || 0);
            topContent.push({
              platform: "instagram",
              accountName: ig.name || `@${ig.username}`,
              title: (m.caption || `${m.media_product_type || "Post"}`).slice(0, 90),
              views: null,
              likes: m.like_count ?? null,
              comments: m.comments_count ?? null,
              url: m.permalink,
              thumbnailUrl: m.thumbnail_url || m.media_url,
            });
          }
          totalLikes += igLikesSum;
          hasLikes = true;
          totalComments += igCommentsSum;
          hasComments = true;
        }

        igResults.push({
          ...sanitizeInstagramAccount(ig),
          periodReach: igReach,
          periodImpressions: igImpressions,
          recentLikes: igLikesSum,
          recentComments: igCommentsSum,
        });
      } catch (err) {
        notes.push(`${ig.name}: ${err instanceof Error ? err.message : "डेटा लोड नहीं हो सका।"}`);
      }
    }

    topContent.sort((a, b) => (b.views ?? b.likes ?? 0) - (a.views ?? a.likes ?? 0));

    res.json({
      period,
      range: { startDate, endDate },
      anyConnected: true,
      totals: {
        views: hasViews ? totalViews : null,
        likes: hasLikes ? totalLikes : null,
        comments: hasComments ? totalComments : null,
        shares: ytResults.some((r) => typeof r.periodShares === "number")
          ? ytResults.reduce((s, r) => s + Number(r.periodShares || 0), 0)
          : null,
        subscribers: hasSubs ? totalSubs : null,
        followers: hasFollowers ? totalFollowers : null,
        reach: hasReach ? totalReach : null,
        impressions: hasImpressions ? totalImpressions : null,
      },
      youtube: ytResults,
      instagram: igResults,
      topContent: topContent.slice(0, 10),
      notes,
    });
  });
}
