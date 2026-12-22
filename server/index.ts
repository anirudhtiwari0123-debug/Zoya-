import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import type { Server as HttpServer } from "http";
import { Modality, type LiveServerMessage } from "@google/genai";
import { WebSocket, WebSocketServer } from "ws";
import {
  analyzeCameraFrame,
  buildZoyaSystemInstruction,
  DEFAULT_VOICE_NAME,
  extractMemoriesFromConversation,
  getAvailableVoices,
  isGeminiConfigured,
  LIVE_MODEL,
  liveAi,
  REQUESTED_LIVE_MODEL,
  runSpecializedAssistant,
  searchWebWithGemini,
  translateTextWithGemini,
  type ZoyaSessionInitConfig,
} from "./gemini.ts";
import {
  fetchWeather,
  getCurrentTimeResult,
  safeCalculate,
  validateSafeHttpUrl,
  ZOYA_LIVE_TOOLS,
} from "./tools.ts";
import { attachSocialRoutes } from "./social.ts";
import { searchMusicTracks } from "./music.ts";
import {
  addConversationMessage,
  adminGetSecurityOverview,
  adminListUsersSummary,
  adminRevokeAllGuestSessions,
  adminSetUserStatus,
  authenticateUser,
  AuthError,
  changeUserPassword,
  claimOwnerAccount,
  deleteUserConversation,
  deleteUserMemory,
  getAuthStatus,
  getUserSettings,
  issueSessionToken,
  isVerifiedOwner,
  listConversationMessages,
  listUserConversations,
  listUserMemories,
  logSecurityEvent,
  registerGuestUser,
  revokeSessionId,
  SESSION_TTL_MS,
  toSafeUser,
  updateUserProfile,
  updateUserSettings,
  upsertUserConversation,
  upsertUserMemory,
  verifySessionToken,
  type StoredUser,
} from "./authDb.ts";

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authSid?: string;
  authExp?: number;
  authSource?: "bearer" | "cookie";
}

const AUTH_SESSION_COOKIE = "zoya_session";

// Simple per-IP sliding-window rate limiter for public auth endpoints
const authAttemptBuckets = new Map<string, number[]>();
function authRateLimit(maxAttempts: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = (req.ip || req.socket.remoteAddress || "unknown").slice(0, 64);
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const recent = (authAttemptBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxAttempts) {
      res.status(429).json({
        error: "बहुत अधिक प्रयास किए गए हैं। कृपया कुछ मिनट बाद दोबारा प्रयास करें।",
        code: "RATE_LIMITED",
      });
      return;
    }
    recent.push(now);
    authAttemptBuckets.set(key, recent);
    if (authAttemptBuckets.size > 1000) {
      for (const [k, arr] of authAttemptBuckets.entries()) {
        if (!arr.some((ts) => now - ts < windowMs)) authAttemptBuckets.delete(k);
      }
    }
    next();
  };
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string" && proto.split(",")[0].trim() === "https") return true;
  return process.env.NODE_ENV === "production" && !req.hostname.includes("localhost") && !req.hostname.includes("127.0.0.1");
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const secure = isSecureRequest(req);
  res.cookie(AUTH_SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/",
    maxAge: SESSION_TTL_MS,
  });
}

function clearSessionCookie(req: Request, res: Response) {
  const secure = isSecureRequest(req);
  res.clearCookie(AUTH_SESSION_COOKIE, {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/",
  });
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== "string") return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function extractSessionToken(req: Request): { token: string | null; source: "bearer" | "cookie" } {
  const bearer = extractBearerToken(req);
  if (bearer) return { token: bearer, source: "bearer" };
  const cookieToken = req.cookies?.[AUTH_SESSION_COOKIE];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return { token: cookieToken.trim(), source: "cookie" };
  }
  return { token: null, source: "bearer" };
}

function handleAuthError(res: Response, err: unknown) {
  if (err instanceof AuthError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  res.status(500).json({ error: "अनुरोध पूरा नहीं हो सका। कृपया दोबारा प्रयास करें।" });
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const { token, source } = extractSessionToken(req);
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({
      error: "कृपया आगे बढ़ने के लिए Login करें।",
      code: "UNAUTHORIZED",
    });
    return;
  }
  // Defense-in-depth CSRF check: mutating requests authenticated only by cookie must match origin
  if (source === "cookie" && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          res.status(403).json({ error: "अमान्य अनुरोध स्रोत।", code: "CSRF_BLOCKED" });
          return;
        }
      } catch {
        res.status(403).json({ error: "अमान्य अनुरोध स्रोत।", code: "CSRF_BLOCKED" });
        return;
      }
    }
  }
  req.authUser = verified.user;
  req.authSid = verified.sid;
  req.authExp = verified.expiresAt;
  req.authSource = source;
  next();
}

function requireOwner(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: "कृपया पहले Login करें।", code: "UNAUTHORIZED" });
    return;
  }
  if (!isVerifiedOwner(req.authUser)) {
    logSecurityEvent({
      userId: req.authUser.id,
      email: req.authUser.email,
      event: "owner_route_blocked",
      detail: `Guest या असत्यापित UID द्वारा Owner-only रूट (${req.path.slice(0, 60)}) खोलने का प्रयास रोका गया।`,
      status: "blocked",
    });
    res.status(403).json({
      error: "यह सुविधा केवल सत्यापित Owner UID के लिए उपलब्ध है।",
      code: "OWNER_ONLY",
    });
    return;
  }
  next();
}

export function createApiApp() {
  const app = express();
  // Required behind AI Studio Nginx reverse proxy so Secure SameSite=None cookies work
  app.set("trust proxy", 1);
  app.use(cookieParser());
  app.use(express.json({ limit: "6mb" }));

  // Basic security headers for API responses
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Protect all social management & OAuth URL initiation routes strictly for Owner
  app.use("/api/social", requireAuth, requireOwner);
  app.use("/api/auth/youtube/url", requireAuth, requireOwner);
  app.use("/api/auth/instagram/url", requireAuth, requireOwner);
  attachSocialRoutes(app);

  // Public health check (sanitized: never leaks private owner info or secrets)
  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      appName: "ZOYA AI",
      greeting: "राधे राधे! ZOYA AI में आपका स्वागत है।",
      geminiConfigured: isGeminiConfigured(),
      liveModel: LIVE_MODEL,
      defaultVoice: DEFAULT_VOICE_NAME,
      requestedLiveModel: REQUESTED_LIVE_MODEL,
      modelNote:
        (LIVE_MODEL as string) !== (REQUESTED_LIVE_MODEL as string)
          ? `Using supported Gemini Live API model "${LIVE_MODEL}" in place of "${REQUESTED_LIVE_MODEL}".`
          : undefined,
    });
  });

  /* ---------- Public Authentication Routes ---------- */

  app.get("/api/auth/status", (_req: Request, res: Response) => {
    res.json(getAuthStatus());
  });

  app.post("/api/auth/owner/claim", authRateLimit(10, 15 * 60 * 1000), (req: Request, res: Response) => {
    try {
      const email = typeof req.body?.email === "string" ? req.body.email : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const displayName = typeof req.body?.displayName === "string" ? req.body.displayName : undefined;
      const user = claimOwnerAccount({ email, password, displayName });
      const { token, expiresAt } = issueSessionToken(user);
      setSessionCookie(req, res, token);
      res.status(201).json({ token, expiresAt, user: toSafeUser(user) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.post("/api/auth/register", authRateLimit(20, 15 * 60 * 1000), (req: Request, res: Response) => {
    try {
      const email = typeof req.body?.email === "string" ? req.body.email : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const displayName = typeof req.body?.displayName === "string" ? req.body.displayName : "";
      // Server ALWAYS assigns role: "guest" inside registerGuestUser regardless of req.body
      const user = registerGuestUser({ email, password, displayName });
      const { token, expiresAt } = issueSessionToken(user);
      setSessionCookie(req, res, token);
      res.status(201).json({ token, expiresAt, user: toSafeUser(user) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.post("/api/auth/login", authRateLimit(25, 15 * 60 * 1000), (req: Request, res: Response) => {
    try {
      const email = typeof req.body?.email === "string" ? req.body.email : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const user = authenticateUser({ email, password });
      const { token, expiresAt } = issueSessionToken(user);
      setSessionCookie(req, res, token);
      res.json({ token, expiresAt, user: toSafeUser(user) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  // Honest provider status for Mobile OTP & Google OAuth (never fake OTP or fake login)
  app.post("/api/auth/mobile/send-otp", (_req: Request, res: Response) => {
    const status = getAuthStatus();
    if (!status.phoneOtpConfigured) {
      res.status(503).json({
        error: "Mobile SMS OTP सेवा अभी सेट नहीं है। असली OTP भेजने के लिए सर्वर Secrets में SMS प्रदाता (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN) जोड़ना आवश्यक है।",
        code: "OTP_NOT_CONFIGURED",
      });
      return;
    }
    res.status(501).json({
      error: "SMS प्रदाता जोड़ने के बाद OTP भेजने की सुविधा सक्रिय की जाएगी।",
      code: "OTP_PROVIDER_PENDING",
    });
  });

  app.post("/api/auth/google/start", (_req: Request, res: Response) => {
    const status = getAuthStatus();
    if (!status.googleConfigured) {
      res.status(503).json({
        error: "Google Sign-In अभी सेट नहीं है। इसे शुरू करने के लिए सर्वर Secrets में GOOGLE_CLIENT_ID और GOOGLE_CLIENT_SECRET जोड़ना आवश्यक है। अभी आप Email और ZOYA Password से Login या नया अकाउंट बना सकते हैं।",
        code: "GOOGLE_NOT_CONFIGURED",
      });
      return;
    }
    res.status(501).json({
      error: "Google OAuth सेटअप सक्रिय करने के लिए OAuth Callback पूरा करना होगा।",
      code: "GOOGLE_OAUTH_PENDING",
    });
  });

  /* ---------- Authenticated Session Routes ---------- */

  app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res: Response) => {
    // Return current verified token (or freshly extracted cookie token) so page reload seamlessly restores in-memory Bearer
    const { token } = extractSessionToken(req);
    res.json({ user: toSafeUser(req.authUser!), token: token || undefined, expiresAt: req.authExp });
  });

  app.post("/api/auth/logout", requireAuth, (req: AuthedRequest, res: Response) => {
    revokeSessionId(req.authSid || "", req.authUser, req.authExp);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post("/api/auth/change-password", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
      const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
      changeUserPassword(req.authUser!, currentPassword, newPassword);
      // req.authUser references the updated store record whose tokenVersion was already incremented once
      const nextToken = issueSessionToken(req.authUser!);
      setSessionCookie(req, res, nextToken.token);
      res.json({ ok: true, token: nextToken.token, expiresAt: nextToken.expiresAt });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  /* ---------- Strictly Row-Isolated User Data Routes ---------- */

  app.get("/api/user/profile", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const reqUid = typeof req.query["userId"] === "string" ? req.query["userId"] : undefined;
      if (reqUid && reqUid !== req.authUser!.id) {
        logSecurityEvent({
          userId: req.authUser!.id,
          email: req.authUser!.email,
          event: "idor_blocked",
          detail: `अन्य User ID (${reqUid.slice(0, 32)}) की प्रोफ़ाइल पढ़ने की कोशिश रोकी गई।`,
          status: "blocked",
        });
        res.status(403).json({ error: "आपको किसी अन्य यूज़र की प्रोफ़ाइल देखने की अनुमति नहीं है।", code: "FORBIDDEN" });
        return;
      }
      res.json({ user: toSafeUser(req.authUser!) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.put("/api/user/profile", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const user = updateUserProfile(req.authUser!, {
        displayName: typeof req.body?.displayName === "string" ? req.body.displayName : undefined,
        nickname: typeof req.body?.nickname === "string" ? req.body.nickname : undefined,
        phone: typeof req.body?.phone === "string" ? req.body.phone : undefined,
      });
      res.json({ user });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.get("/api/user/settings", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const reqUid = typeof req.query["userId"] === "string" ? req.query["userId"] : undefined;
      res.json({ settings: getUserSettings(req.authUser!, reqUid) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.put("/api/user/settings", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const settings = updateUserSettings(req.authUser!, req.body || {});
      res.json({ settings });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.get("/api/user/memories", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const reqUid = typeof req.query["userId"] === "string" ? req.query["userId"] : undefined;
      res.json({ memories: listUserMemories(req.authUser!, reqUid) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.post("/api/user/memories", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const memory = upsertUserMemory(req.authUser!, {
        id: typeof req.body?.id === "string" ? req.body.id : undefined,
        category: typeof req.body?.category === "string" ? req.body.category : "user_profile",
        content: typeof req.body?.content === "string" ? req.body.content : "",
        sensitivity: req.body?.sensitivity === "sensitive" ? "sensitive" : "normal",
        approved: req.body?.approved !== false,
        source: req.body?.source,
        sourceConversationId:
          typeof req.body?.sourceConversationId === "string" ? req.body.sourceConversationId : undefined,
      });
      res.status(201).json({ memory });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.delete("/api/user/memories/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      deleteUserMemory(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.get("/api/user/conversations", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const reqUid = typeof req.query["userId"] === "string" ? req.query["userId"] : undefined;
      res.json({ conversations: listUserConversations(req.authUser!, reqUid) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.post("/api/user/conversations", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const conv = upsertUserConversation(req.authUser!, {
        id: typeof req.body?.id === "string" ? req.body.id : "",
        title: typeof req.body?.title === "string" ? req.body.title : "बातचीत",
        summary: typeof req.body?.summary === "string" ? req.body.summary : "",
        dateKey: typeof req.body?.dateKey === "string" ? req.body.dateKey : new Date().toISOString().slice(0, 10),
        startedAt: typeof req.body?.startedAt === "number" ? req.body.startedAt : Date.now(),
        updatedAt: Date.now(),
        messageCount: typeof req.body?.messageCount === "number" ? req.body.messageCount : 0,
        continuedFromId: typeof req.body?.continuedFromId === "string" ? req.body.continuedFromId : undefined,
      });
      res.status(201).json({ conversation: conv });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.get("/api/user/conversations/:id/messages", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ messages: listConversationMessages(req.authUser!, String(req.params.id)) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.post("/api/user/conversations/:id/messages", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const message = addConversationMessage(req.authUser!, String(req.params.id), {
        id: typeof req.body?.id === "string" ? req.body.id : undefined,
        role: req.body?.role,
        text: typeof req.body?.text === "string" ? req.body.text : "",
        sequence: typeof req.body?.sequence === "number" ? req.body.sequence : 1,
        timestamp: typeof req.body?.timestamp === "number" ? req.body.timestamp : undefined,
      });
      res.status(201).json({ message });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.delete("/api/user/conversations/:id", requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      deleteUserConversation(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  /* ---------- Owner-Only Admin Panel APIs ---------- */

  app.get("/api/admin/users", requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    try {
      res.json({ users: adminListUsersSummary(req.authUser!) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.post("/api/admin/users/:id/status", requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    try {
      const action = req.body?.action;
      if (action !== "disable" && action !== "enable" && action !== "revoke_sessions") {
        res.status(400).json({ error: "अमान्य कार्रवाई।" });
        return;
      }
      res.json({ user: adminSetUserStatus(req.authUser!, String(req.params.id), action) });
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.get("/api/admin/security", requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    try {
      res.json(adminGetSecurityOverview(req.authUser!));
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  app.post("/api/admin/security/revoke-all", requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    try {
      res.json(adminRevokeAllGuestSessions(req.authUser!));
    } catch (err) {
      handleAuthError(res, err);
    }
  });

  /* ---------- Protected AI & Tool Routes ---------- */

  app.get("/api/voices", requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      const voices = await getAvailableVoices();
      res.json({ voices, defaultVoice: DEFAULT_VOICE_NAME });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to load voices." });
    }
  });

  app.get("/api/music/search", requireAuth, async (req: AuthedRequest, res: Response) => {
    const q = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
    if (!q || q.length > 120) {
      res.status(400).json({ error: "कृपया गाने का नाम या खोज शब्द लिखें।" });
      return;
    }
    // Only verified Owner UID can reuse their connected YouTube OAuth bearer token
    const isOwner = isVerifiedOwner(req.authUser);
    const sid = isOwner ? (req.cookies?.["oauth_session"] as string | undefined) : undefined;
    const globalStore = globalThis as typeof globalThis & {
      __zoyaSocialSessions?: Map<string, { youtubeAccounts?: Array<{ accessToken?: string; expiresAt?: number }> }>;
    };
    const ytAcct = sid ? globalStore.__zoyaSocialSessions?.get(sid)?.youtubeAccounts?.[0] : undefined;
    const validToken =
      ytAcct?.accessToken && (ytAcct.expiresAt || 0) > Date.now() + 60_000
        ? ytAcct.accessToken
        : undefined;

    try {
      const data = await searchMusicTracks(q, validToken);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "गाने खोजने में दिक्कत आई।" });
    }
  });

  app.post("/api/search", requireAuth, async (req: AuthedRequest, res: Response) => {
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    if (!query || query.length > 400) {
      res.status(400).json({ error: "Please provide a valid search query (1–400 characters)." });
      return;
    }
    try {
      const data = await searchWebWithGemini(query);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Web search failed." });
    }
  });

  app.post("/api/weather", requireAuth, async (req: AuthedRequest, res: Response) => {
    const location = typeof req.body?.location === "string" ? req.body.location.trim() : "";
    if (!location || location.length > 100) {
      res.status(400).json({ error: "Please provide a valid location name." });
      return;
    }
    try {
      const data = await fetchWeather(location);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Weather lookup failed." });
    }
  });

  app.post("/api/calculate", requireAuth, (req: AuthedRequest, res: Response) => {
    const expression = typeof req.body?.expression === "string" ? req.body.expression : "";
    try {
      res.json(safeCalculate(expression));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid math expression." });
    }
  });

  app.post("/api/memories/extract", requireAuth, async (req: AuthedRequest, res: Response) => {
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages = rawMessages
      .filter(
        (m: unknown): m is { role: "user" | "assistant"; text: string } =>
          Boolean(m) &&
          typeof m === "object" &&
          ((m as { role?: string }).role === "user" || (m as { role?: string }).role === "assistant") &&
          typeof (m as { text?: unknown }).text === "string" &&
          (m as { text: string }).text.trim().length > 0,
      )
      .map((m: { role: "user" | "assistant"; text: string }) => ({
        role: m.role,
        text: m.text.slice(0, 600),
      }));

    if (messages.length === 0) {
      res.status(400).json({ error: "At least one conversation message is required." });
      return;
    }

    const rawExisting = Array.isArray(req.body?.existingMemories) ? req.body.existingMemories : [];
    const existingMemories = rawExisting
      .slice(0, 50)
      .map((x: unknown, idx: number) => {
        if (typeof x === "string") {
          return { id: `legacy_${idx}`, category: "user_profile", content: x.slice(0, 280) };
        }
        if (x && typeof x === "object") {
          const obj = x as { id?: unknown; category?: unknown; content?: unknown };
          if (typeof obj.id === "string" && typeof obj.content === "string") {
            return {
              id: obj.id.slice(0, 80),
              category: typeof obj.category === "string" ? obj.category.slice(0, 40) : "user_profile",
              content: obj.content.slice(0, 280),
            };
          }
        }
        return null;
      })
      .filter((x: unknown): x is { id: string; category: string; content: string } => x !== null);

    const displayName = req.authUser?.displayName || "User";

    try {
      const result = await extractMemoriesFromConversation({ messages, existingMemories, displayName });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Memory extraction failed." });
    }
  });

  app.post("/api/vision", requireAuth, async (req: AuthedRequest, res: Response) => {
    const imageBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64 : "";
    const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "image/jpeg";
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt : "";
    const language = typeof req.body?.language === "string" ? req.body.language : "hindi_awadhi";
    if (!imageBase64 || imageBase64.length > 5_000_000) {
      res.status(400).json({ error: "Please provide a valid image payload." });
      return;
    }
    try {
      const result = await analyzeCameraFrame(imageBase64, mimeType, prompt, language);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Vision analysis failed." });
    }
  });

  app.post("/api/assistant", requireAuth, async (req: AuthedRequest, res: Response) => {
    const mode = req.body?.mode;
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
    if (mode !== "daily" && mode !== "study" && mode !== "creator") {
      res.status(400).json({ error: "Invalid assistant mode." });
      return;
    }
    if (mode === "creator" && !isVerifiedOwner(req.authUser)) {
      res.status(403).json({ error: "Creator Studio केवल सत्यापित Owner UID के लिए उपलब्ध है।", code: "OWNER_ONLY" });
      return;
    }
    if (!prompt || prompt.length > 1000) {
      res.status(400).json({ error: "Please enter a valid request (1–1000 characters)." });
      return;
    }
    const language = typeof req.body?.language === "string" ? req.body.language : "hindi_awadhi";
    const displayName = req.authUser?.displayName;
    const memories = Array.isArray(req.body?.memories)
      ? req.body.memories.filter((x: unknown): x is string => typeof x === "string").slice(0, 20)
      : [];
    const projects =
      isVerifiedOwner(req.authUser) && Array.isArray(req.body?.projects)
        ? req.body.projects.filter((x: unknown): x is string => typeof x === "string").slice(0, 10)
        : [];
    const reminders = Array.isArray(req.body?.reminders)
      ? req.body.reminders.filter((x: unknown): x is string => typeof x === "string").slice(0, 10)
      : [];

    try {
      const reply = await runSpecializedAssistant({
        mode,
        prompt,
        language,
        displayName,
        memories,
        projects,
        reminders,
      });
      res.json({ reply });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "Assistant request failed." });
    }
  });

  app.post("/api/translate", requireAuth, async (req: AuthedRequest, res: Response) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const targetLanguage = req.body?.targetLanguage;
    const allowed = ["hindi", "english", "awadhi", "hinglish", "bhojpuri"];
    if (!text || text.length > 1000) {
      res.status(400).json({ error: "कृपया अनुवाद के लिए सही संदेश लिखें (1–1000 अक्षर)।" });
      return;
    }
    if (typeof targetLanguage !== "string" || !allowed.includes(targetLanguage)) {
      res.status(400).json({ error: "अमान्य लक्ष्य भाषा।" });
      return;
    }
    try {
      const result = await translateTextWithGemini({
        text,
        targetLanguage: targetLanguage as "hindi" | "english" | "awadhi" | "hinglish" | "bhojpuri",
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : "अनुवाद विफल रहा।" });
    }
  });

  return app;
}

type LiveSessionHandle = Awaited<ReturnType<typeof liveAi.live.connect>>;

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send error on closing socket
    }
  }
}

export function attachLiveWebSocketServer(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: "/live" });

  wss.on("connection", (clientWs) => {
    let session: LiveSessionHandle | null = null;
    let verifiedUser: StoredUser | null = null;
    let isClosing = false;
    let isConnecting = false;

    const cleanupSession = () => {
      isClosing = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
    };

    const sanitizeLiveConfigForUser = (raw: ZoyaSessionInitConfig, user: StoredUser): ZoyaSessionInitConfig => {
      const ownerVerified = isVerifiedOwner(user);
      return {
        ...raw,
        // NEVER trust client-supplied role — ALWAYS enforce verified server account UID & role!
        userRole: ownerVerified ? "owner" : "guest",
        displayName: raw.displayName?.trim() || user.displayName,
        // Never leak Owner-only private categories or projects to Guests
        memories: (Array.isArray(raw.memories) ? raw.memories : []).filter((m) =>
          ownerVerified ? true : m.category !== "relationship_private",
        ),
        projects: ownerVerified ? raw.projects : [],
      };
    };

    const executeServerTool = async (call: {
      id?: string;
      name?: string;
      args?: Record<string, unknown>;
    }): Promise<{ id: string; name: string; response: Record<string, unknown> } | null> => {
      const callId = call.id || `${call.name || "tool"}_${Date.now()}`;
      const name = call.name || "";
      const args = (call.args && typeof call.args === "object" ? call.args : {}) as Record<string, unknown>;

      try {
        // Enforce Owner-only restriction on Social Media Live tools
        if (
          (name === "openSocialManager" || name === "getSocialBrief" || name === "prepareSocialDraft") &&
          !isVerifiedOwner(verifiedUser)
        ) {
          logSecurityEvent({
            userId: verifiedUser?.id,
            email: verifiedUser?.email,
            event: "live_owner_tool_blocked",
            detail: `Guest अकाउंट द्वारा Owner Live टूल (${name}) चलाने का प्रयास रोका गया।`,
            status: "blocked",
          });
          return {
            id: callId,
            name,
            response: { ok: false, error: "सोशल मीडिया मैनेजर केवल Owner अकाउंट के लिए उपलब्ध है।" },
          };
        }

        if (name === "getCurrentTime") {
          const result = getCurrentTimeResult(typeof args.timezone === "string" ? args.timezone : undefined);
          safeSend(clientWs, { type: "toolActivity", name, status: "done", summary: result.formatted, data: result });
          return { id: callId, name, response: { ...result } };
        }

        if (name === "calculate") {
          const expr = typeof args.expression === "string" ? args.expression : "";
          const result = safeCalculate(expr);
          safeSend(clientWs, {
            type: "toolActivity",
            name,
            status: "done",
            summary: `${result.expression} = ${result.result}`,
            data: result,
          });
          return { id: callId, name, response: { ...result } };
        }

        if (name === "getWeather") {
          const location = typeof args.location === "string" ? args.location : "";
          const result = await fetchWeather(location);
          safeSend(clientWs, {
            type: "toolActivity",
            name,
            status: "done",
            summary: `${result.location}: ${result.temperatureC}°C, ${result.condition}`,
            data: result,
          });
          return { id: callId, name, response: { ...result } };
        }

        if (name === "searchWeb") {
          const query = typeof args.query === "string" ? args.query : "";
          safeSend(clientWs, { type: "toolActivity", name, status: "running", summary: `खोज जारी है: "${query}"` });
          const result = await searchWebWithGemini(query);
          safeSend(clientWs, {
            type: "toolActivity",
            name,
            status: "done",
            summary: result.answer.slice(0, 140),
            data: { query, ...result },
          });
          return { id: callId, name, response: { ...result } };
        }

        if (name === "openWebsite") {
          const rawUrl = typeof args.url === "string" ? args.url : "";
          const label = typeof args.label === "string" ? args.label.slice(0, 60) : undefined;
          const validation = validateSafeHttpUrl(rawUrl);
          if (!validation.valid || !validation.normalized) {
            return {
              id: callId,
              name,
              response: { ok: false, error: validation.reason || "Unsafe URL rejected." },
            };
          }
          safeSend(clientWs, {
            type: "openWebsite",
            url: validation.normalized,
            label: label || validation.normalized,
          });
          safeSend(clientWs, {
            type: "toolActivity",
            name,
            status: "done",
            summary: `खोलने के लिए तैयार: ${label || validation.normalized}`,
            data: { url: validation.normalized, label },
          });
          return {
            id: callId,
            name,
            response: { ok: true, openedUrl: validation.normalized, note: "Displayed safe link launcher to user." },
          };
        }

        if (name === "searchMusic") {
          const query = typeof args.query === "string" ? args.query.trim() : "";
          const autoPlay = Boolean(args.autoPlay);
          const category = typeof args.category === "string" ? args.category : undefined;
          safeSend(clientWs, { type: "toolActivity", name, status: "running", summary: `गाने खोजे जा रहे हैं: "${query}"` });
          const musicData = await searchMusicTracks(query);
          safeSend(clientWs, {
            type: "musicResults",
            query: musicData.query,
            category,
            autoPlay,
            tracks: musicData.tracks,
            chromeSearchUrl: musicData.chromeSearchUrl,
            note: musicData.note,
          });
          safeSend(clientWs, {
            type: "toolActivity",
            name,
            status: "done",
            summary:
              musicData.tracks.length > 0
                ? `${musicData.tracks.length} गाने मिले: "${query}"`
                : `परिणाम नहीं मिले: "${query}"`,
          });
          return {
            id: callId,
            name,
            response: {
              ok: musicData.tracks.length > 0,
              query: musicData.query,
              count: musicData.tracks.length,
              topTrack: musicData.tracks[0]
                ? { title: musicData.tracks[0].title, artist: musicData.tracks[0].artist, duration: musicData.tracks[0].duration }
                : null,
              chromeSearchUrl: musicData.chromeSearchUrl,
              note:
                musicData.tracks.length > 0
                  ? "Displayed real YouTube music results inside ZOYA player."
                  : "No embeddable songs were returned. Tell the user honestly and offer Chrome/YouTube link.",
            },
          };
        }

        // Client-owned tools (memories, reminders, history lookup, camera, face memory, music controls, and approval-gated social actions)
        if (
          name === "proposeMemory" ||
          name === "createReminder" ||
          name === "searchMyHistory" ||
          name === "openSocialManager" ||
          name === "getSocialBrief" ||
          name === "prepareSocialDraft" ||
          name === "controlCamera" ||
          name === "controlMusicPlayer" ||
          name === "requestPhoneCall" ||
          name === "confirmOrCancelCall" ||
          name === "getCallHistory" ||
          name === "controlFlashlight" ||
          name === "prepareWhatsAppMessage" ||
          name === "getLiveClockAndCalendar" ||
          name === "createTimerOrAlarm" ||
          name === "setMusicSleepTimer" ||
          name === "runAutomationMode" ||
          name === "getDeviceHealth" ||
          name === "openExternalApp" ||
          name === "enrollFaceProfile" ||
          name === "listKnownFaces"
        ) {
          safeSend(clientWs, {
            type: "clientToolCall",
            id: callId,
            name,
            args,
          });
          return null;
        }

        return { id: callId, name, response: { error: `Unknown tool: ${name}` } };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Tool execution failed.";
        safeSend(clientWs, { type: "toolActivity", name, status: "error", summary: message });
        return { id: callId, name, response: { error: message } };
      }
    };

    const handleInit = async (rawConfig: ZoyaSessionInitConfig, rawAuthToken?: string) => {
      if (isConnecting || session) return;

      const verified = verifySessionToken(rawAuthToken);
      if (!verified) {
        safeSend(clientWs, {
          type: "error",
          code: "UNAUTHORIZED",
          message: "कृपया ZOYA से बात करने के लिए पहले Login करें।",
        });
        try {
          clientWs.close(4001, "Unauthorized");
        } catch {
          // ignore close error
        }
        return;
      }
      verifiedUser = verified.user;

      if (!isGeminiConfigured()) {
        safeSend(clientWs, {
          type: "error",
          code: "MISSING_API_KEY",
          message: "Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }

      isConnecting = true;
      const sessionConfig = sanitizeLiveConfigForUser(rawConfig, verifiedUser);
      const systemInstruction = buildZoyaSystemInstruction(sessionConfig);
      const selectedVoice =
        typeof sessionConfig.voiceName === "string" && /^[A-Za-z0-9_-]{2,64}$/.test(sessionConfig.voiceName)
          ? sessionConfig.voiceName
          : DEFAULT_VOICE_NAME;

      try {
        session = await liveAi.live.connect({
          model: LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
            systemInstruction,
            tools: [{ functionDeclarations: ZOYA_LIVE_TOOLS }],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              if (!isClosing) {
                safeSend(clientWs, {
                  type: "ready",
                  model: LIVE_MODEL,
                  requestedModel: REQUESTED_LIVE_MODEL,
                  voiceName: selectedVoice,
                });
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (isClosing) return;

              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend(clientWs, {
                  type: "inputTranscript",
                  text: content.inputTranscription.text,
                  finished: Boolean(content.inputTranscription.finished),
                });
              }
              if (content?.outputTranscription?.text) {
                safeSend(clientWs, {
                  type: "outputTranscript",
                  text: content.outputTranscription.text,
                  finished: Boolean(content.outputTranscription.finished),
                });
              }

              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, {
                    type: "audio",
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
                  });
                }
              }

              if (content?.interrupted) {
                safeSend(clientWs, { type: "interrupted" });
              }

              if (content?.turnComplete) {
                safeSend(clientWs, { type: "turnComplete" });
              }

              const calls = message.toolCall?.functionCalls ?? [];
              if (calls.length > 0 && session) {
                safeSend(clientWs, { type: "thinking" });
                void Promise.all(calls.map((c) => executeServerTool(c))).then((results) => {
                  if (isClosing || !session) return;
                  const immediateResponses = results.filter(
                    (r): r is NonNullable<typeof r> => r !== null,
                  );
                  if (immediateResponses.length > 0) {
                    try {
                      session.sendToolResponse({
                        functionResponses: immediateResponses,
                      });
                    } catch {
                      // ignore if session closed
                    }
                  }
                });
              }
            },
            onerror: (err) => {
              if (isClosing) return;
              const msg = err?.message || "Gemini Live connection encountered an error.";
              safeSend(clientWs, { type: "error", code: "LIVE_ERROR", message: msg });
            },
            onclose: (event) => {
              session = null;
              if (!isClosing) {
                safeSend(clientWs, {
                  type: "closed",
                  code: event?.code,
                  reason: event?.reason || "Session ended.",
                });
              }
            },
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to connect to Gemini Live API.";
        safeSend(clientWs, { type: "error", code: "CONNECT_FAILED", message: msg });
      } finally {
        isConnecting = false;
      }
    };

    clientWs.on("message", (raw) => {
      if (isClosing) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === "init" && msg.sessionConfig && typeof msg.sessionConfig === "object") {
        const authToken = typeof msg.authToken === "string" ? msg.authToken : undefined;
        void handleInit(msg.sessionConfig as ZoyaSessionInitConfig, authToken);
        return;
      }

      if (!session || !verifiedUser) return;

      if (type === "audio" && typeof msg.data === "string" && msg.data.length > 0) {
        try {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          // ignore transient write error
        }
        return;
      }

      if (type === "video" && typeof msg.data === "string" && msg.data.length > 0 && msg.data.length < 400_000) {
        try {
          session.sendRealtimeInput({
            video: { data: msg.data, mimeType: "image/jpeg" },
          });
        } catch {
          // ignore transient frame error
        }
        return;
      }

      if (type === "toolResponse" && typeof msg.id === "string" && typeof msg.name === "string") {
        try {
          session.sendToolResponse({
            functionResponses: [
              {
                id: msg.id,
                name: msg.name,
                response:
                  msg.response && typeof msg.response === "object"
                    ? (msg.response as Record<string, unknown>)
                    : { ok: true },
              },
            ],
          });
        } catch {
          // ignore closed session
        }
        return;
      }

      if (type === "updateContext" && msg.sessionConfig && typeof msg.sessionConfig === "object") {
        try {
          const safeCfg = sanitizeLiveConfigForUser(msg.sessionConfig as ZoyaSessionInitConfig, verifiedUser);
          const nextInstruction = buildZoyaSystemInstruction(safeCfg);
          session.sendContextUpdate({ systemInstruction: nextInstruction });
        } catch {
          // ignore if unsupported mid-close
        }
        return;
      }

      if (type === "close") {
        cleanupSession();
      }
    });

    clientWs.on("close", cleanupSession);
    clientWs.on("error", cleanupSession);
  });

  return wss;
}
