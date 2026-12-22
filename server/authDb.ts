import crypto from "crypto";
import fs from "fs";
import path from "path";

export type AuthRole = "owner" | "guest";

export interface StoredUser {
  id: string;
  email: string;
  phone?: string;
  googleUid?: string;
  displayName: string;
  nickname?: string;
  role: AuthRole;
  passwordSalt?: string;
  passwordHash?: string;
  disabled: boolean;
  tokenVersion: number;
  createdAt: number;
  updatedAt: number;
  lastLoginAt?: number;
}

export interface SafeAuthUser {
  id: string;
  email: string;
  phone?: string;
  displayName: string;
  nickname?: string;
  role: AuthRole;
  hasPassword: boolean;
  hasGoogle: boolean;
  createdAt: number;
  lastLoginAt?: number;
}

export interface StoredMemory {
  id: string;
  userId: string;
  category: string;
  content: string;
  sensitivity: "normal" | "sensitive";
  approved: boolean;
  source: "auto" | "voice_tool" | "manual";
  sourceConversationId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredConversation {
  id: string;
  userId: string;
  title: string;
  summary: string;
  dateKey: string;
  startedAt: number;
  updatedAt: number;
  messageCount: number;
  continuedFromId?: string;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: "user" | "assistant" | "tool";
  text: string;
  sequence: number;
  timestamp: number;
}

export interface StoredSettings {
  preferredLanguage?: string;
  voiceName?: string;
  personalityTone?: string;
  outputVolume?: number;
  voiceSpeed?: number;
  voicePitch?: number;
  memoryPaused?: boolean;
  proactiveNotificationsEnabled?: boolean;
  updatedAt: number;
}

export interface SecurityAuditEntry {
  id: string;
  userId?: string;
  email?: string;
  event: string;
  detail: string;
  status: "ok" | "blocked" | "info";
  timestamp: number;
}

export interface StoreShape {
  version: number;
  users: StoredUser[];
  memories: StoredMemory[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  settings: Record<string, StoredSettings>;
  securityLogs: SecurityAuditEntry[];
  revokedSessions?: Record<string, number>; // sid -> exp epoch ms (persisted across restarts)
}

export class AuthError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getOwnerAccountId(): string {
  const envUid = (process.env.OWNER_UID || "").trim();
  return envUid && /^[a-zA-Z0-9_-]{4,64}$/.test(envUid) ? envUid : "owner_chhotu";
}

export const OWNER_ACCOUNT_ID = getOwnerAccountId();
const DATA_DIR = path.resolve(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "zoya_auth_store.json");

// Session signing key from env with in-memory random fallback (never written to disk)
const SESSION_SECRET: Buffer = process.env.SESSION_SECRET
  ? Buffer.from(process.env.SESSION_SECRET, "utf8")
  : crypto.randomBytes(32);

export const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const revokedSessionIds = new Set<string>();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function emptyStore(): StoreShape {
  return {
    version: 1,
    users: [],
    memories: [],
    conversations: [],
    messages: [],
    settings: {},
    securityLogs: [],
  };
}

let cachedStore: StoreShape | null = null;

function loadStore(): StoreShape {
  if (cachedStore) return cachedStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      cachedStore = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {},
        securityLogs: Array.isArray(parsed.securityLogs) ? parsed.securityLogs : [],
        revokedSessions:
          parsed.revokedSessions && typeof parsed.revokedSessions === "object"
            ? parsed.revokedSessions
            : {},
      };
      // Rehydrate persisted revocations (pruning already-expired entries)
      const now = Date.now();
      for (const [sid, exp] of Object.entries(cachedStore.revokedSessions || {})) {
        if (typeof exp === "number" && exp > now) {
          revokedSessionIds.add(sid);
        } else {
          delete cachedStore.revokedSessions![sid];
        }
      }
      return cachedStore;
    }
  } catch {
    // Fall back to empty store if file is unreadable
  }
  cachedStore = emptyStore();
  cachedStore.revokedSessions = {};
  return cachedStore;
}

function persistStore(store: StoreShape): void {
  ensureDataDir();
  const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash: derived };
}

export function verifyPassword(password: string, salt?: string, expectedHash?: string): boolean {
  if (!salt || !expectedHash || typeof password !== "string") return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

export function toSafeUser(u: StoredUser): SafeAuthUser {
  return {
    id: u.id,
    email: u.email,
    phone: u.phone,
    displayName: u.displayName,
    nickname: u.nickname,
    role: isVerifiedOwner(u) ? "owner" : "guest",
    hasPassword: Boolean(u.passwordHash && u.passwordSalt),
    hasGoogle: Boolean(u.googleUid),
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

export function logSecurityEvent(params: {
  userId?: string;
  email?: string;
  event: string;
  detail: string;
  status: "ok" | "blocked" | "info";
}): void {
  const store = loadStore();
  store.securityLogs.unshift({
    id: `sec_${crypto.randomUUID().slice(0, 12)}`,
    userId: params.userId,
    email: params.email,
    event: params.event.slice(0, 60),
    detail: params.detail.slice(0, 260),
    status: params.status,
    timestamp: Date.now(),
  });
  if (store.securityLogs.length > 250) {
    store.securityLogs.length = 250;
  }
  persistStore(store);
}

export function isVerifiedOwner(user: StoredUser | null | undefined): boolean {
  return Boolean(user && user.role === "owner" && user.id === OWNER_ACCOUNT_ID && !user.disabled);
}

export function getAuthStatus(): {
  ownerConfigured: boolean;
  canClaimOwner: boolean;
  ownerEmailLocked: boolean;
  googleConfigured: boolean;
  phoneOtpConfigured: boolean;
  sessionTtlHours: number;
} {
  const store = loadStore();
  const envOwnerPassword = Boolean((process.env.OWNER_PASSWORD || "").trim());
  const ownerEmailLocked = Boolean(normalizeEmail(process.env.OWNER_EMAIL || ""));
  const dbOwner = store.users.find((u) => u.id === OWNER_ACCOUNT_ID && u.role === "owner");
  const ownerConfigured = envOwnerPassword || Boolean(dbOwner && dbOwner.passwordHash);
  const googleConfigured = Boolean(
    (process.env.GOOGLE_CLIENT_ID || "").trim() && (process.env.GOOGLE_CLIENT_SECRET || "").trim(),
  );
  // Real SMS OTP requires an external SMS provider secret (never fake OTPs)
  const phoneOtpConfigured = Boolean(
    (process.env.TWILIO_ACCOUNT_SID || "").trim() && (process.env.TWILIO_AUTH_TOKEN || "").trim(),
  );
  return {
    ownerConfigured,
    canClaimOwner: !ownerConfigured,
    ownerEmailLocked,
    googleConfigured,
    phoneOtpConfigured,
    sessionTtlHours: Math.round(SESSION_TTL_MS / 3600000),
  };
}

/* ---------- Token Signing & Verification (Bearer, Revocable) ---------- */

interface TokenPayload {
  sid: string;
  uid: string;
  role: AuthRole;
  tv: number;
  iat: number;
  exp: number;
}

function signPayload(data: string): string {
  return crypto.createHmac("sha256", SESSION_SECRET).update(data).digest("base64url");
}

export function issueSessionToken(user: StoredUser): { token: string; expiresAt: number; sid: string } {
  const now = Date.now();
  const exp = now + SESSION_TTL_MS;
  const sid = crypto.randomBytes(16).toString("hex");
  const payload: TokenPayload = {
    sid,
    uid: user.id,
    role: user.role,
    tv: user.tokenVersion,
    iat: now,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return { token: `${encoded}.${sig}`, expiresAt: exp, sid };
}

export function verifySessionToken(rawToken?: string | null): { user: StoredUser; sid: string; expiresAt: number } | null {
  if (!rawToken || typeof rawToken !== "string") return null;
  const parts = rawToken.trim().split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded);
  if (!timingSafeStringEqual(providedSig, expectedSig)) return null;

  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as TokenPayload;
  } catch {
    return null;
  }

  if (!payload || typeof payload.sid !== "string" || typeof payload.uid !== "string") return null;
  if (typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
  if (revokedSessionIds.has(payload.sid)) return null;

  const store = loadStore();
  const user = store.users.find((u) => u.id === payload.uid);
  if (!user || user.disabled) return null;
  if (user.tokenVersion !== payload.tv) return null;
  if (user.role !== payload.role) return null;

  return { user, sid: payload.sid, expiresAt: payload.exp };
}

export function revokeSessionId(sid: string, user?: StoredUser, expiresAt = Date.now() + SESSION_TTL_MS): void {
  if (sid) {
    revokedSessionIds.add(sid);
    const store = loadStore();
    if (!store.revokedSessions) store.revokedSessions = {};
    store.revokedSessions[sid] = expiresAt;
    // Prune expired revocations so store stays compact
    const now = Date.now();
    for (const [k, v] of Object.entries(store.revokedSessions)) {
      if (v <= now) delete store.revokedSessions[k];
    }
    persistStore(store);
  }
  if (user) {
    logSecurityEvent({
      userId: user.id,
      email: user.email,
      event: "logout",
      detail: "यूज़र ने सुरक्षित लॉगआउट किया और सेशन रद्द किया गया।",
      status: "ok",
    });
  }
}

/* ---------- Owner Claim & Env Override ---------- */

export function claimOwnerAccount(params: {
  email: string;
  password: string;
  displayName?: string;
}): StoredUser {
  const status = getAuthStatus();
  if (!status.canClaimOwner) {
    throw new AuthError(409, "OWNER_ALREADY_CLAIMED", "Owner अकाउंट पहले से सुरक्षित रूप से सेट हो चुका है।");
  }
  const email = normalizeEmail(params.email || "");
  if (!isValidEmail(email)) {
    throw new AuthError(400, "INVALID_EMAIL", "कृपया सही Email पता दर्ज करें।");
  }
  const envOwnerEmail = normalizeEmail(process.env.OWNER_EMAIL || "");
  if (envOwnerEmail && email !== envOwnerEmail) {
    logSecurityEvent({
      email,
      event: "owner_claim_blocked",
      detail: "गैर-अधिकृत Email से Owner अकाउंट क्लेम करने का प्रयास रोका गया।",
      status: "blocked",
    });
    throw new AuthError(403, "OWNER_EMAIL_MISMATCH", "केवल अधिकृत Owner Email से ही यह अकाउंट सेट किया जा सकता है।");
  }
  if (typeof params.password !== "string" || params.password.length < 8) {
    throw new AuthError(400, "WEAK_PASSWORD", "Owner पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।");
  }

  const store = loadStore();
  const existingEmail = store.users.find((u) => u.email === email && u.id !== OWNER_ACCOUNT_ID);
  if (existingEmail) {
    throw new AuthError(409, "EMAIL_IN_USE", "यह Email पहले से किसी Guest अकाउंट में उपयोग में है।");
  }

  const { salt, hash } = hashPassword(params.password);
  const now = Date.now();
  const ownerName = (params.displayName || "Chhotu Tiwari").trim().slice(0, 80) || "Chhotu Tiwari";
  const user: StoredUser = {
    id: OWNER_ACCOUNT_ID,
    email,
    displayName: ownerName,
    nickname: "छोटू जी",
    role: "owner",
    passwordSalt: salt,
    passwordHash: hash,
    disabled: false,
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };
  store.users = store.users.filter((u) => u.id !== OWNER_ACCOUNT_ID);
  store.users.unshift(user);
  persistStore(store);

  logSecurityEvent({
    userId: user.id,
    email: user.email,
    event: "owner_claim",
    detail: "पहली बार सुरक्षित Owner अकाउंट सेट किया गया (scrypt हैश)।",
    status: "ok",
  });
  return user;
}

/* ---------- Registration & Login ---------- */

export function registerGuestUser(params: {
  email: string;
  password: string;
  displayName: string;
}): StoredUser {
  const email = normalizeEmail(params.email || "");
  if (!isValidEmail(email)) {
    throw new AuthError(400, "INVALID_EMAIL", "कृपया सही Email पता दर्ज करें।");
  }
  if (typeof params.password !== "string" || params.password.length < 8) {
    throw new AuthError(400, "WEAK_PASSWORD", "पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।");
  }
  const cleanName = (params.displayName || "").trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw new AuthError(400, "INVALID_NAME", "कृपया अपना सही नाम लिखें (कम से कम 2 अक्षर)।");
  }

  const envOwnerEmail = normalizeEmail(process.env.OWNER_EMAIL || "");
  if (envOwnerEmail && email === envOwnerEmail) {
    throw new AuthError(403, "RESERVED_OWNER_EMAIL", "यह Email Owner अकाउंट के लिए आरक्षित है। कृपया Login का उपयोग करें।");
  }

  const store = loadStore();
  if (store.users.some((u) => u.email === email)) {
    throw new AuthError(409, "EMAIL_EXISTS", "इस Email से पहले से अकाउंट बना हुआ है। कृपया Login करें।");
  }

  const { salt, hash } = hashPassword(params.password);
  const now = Date.now();
  // ALWAYS assign guest role and unique permanent ID (never trust client-sent role!)
  const user: StoredUser = {
    id: `guest_${crypto.randomUUID()}`,
    email,
    displayName: cleanName,
    nickname: cleanName.split(/\s+/)[0],
    role: "guest",
    passwordSalt: salt,
    passwordHash: hash,
    disabled: false,
    tokenVersion: 1,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };
  store.users.push(user);
  store.settings[user.id] = {
    preferredLanguage: "hindi_awadhi",
    voiceName: "Leda",
    personalityTone: "warm",
    outputVolume: 1,
    voiceSpeed: 1,
    voicePitch: 0,
    memoryPaused: false,
    proactiveNotificationsEnabled: true,
    updatedAt: now,
  };
  persistStore(store);

  logSecurityEvent({
    userId: user.id,
    email: user.email,
    event: "guest_register",
    detail: "नया अलग Guest अकाउंट बनाया गया (खाली प्राइवेट मेमोरी के साथ)।",
    status: "ok",
  });
  return user;
}

export function authenticateUser(params: { email: string; password: string }): StoredUser {
  const email = normalizeEmail(params.email || "");
  const password = typeof params.password === "string" ? params.password : "";
  if (!isValidEmail(email) || !password) {
    throw new AuthError(400, "MISSING_CREDENTIALS", "कृपया Email और Password दोनों दर्ज करें।");
  }

  const store = loadStore();
  const envOwnerPassword = (process.env.OWNER_PASSWORD || "").trim();
  const envOwnerEmail = normalizeEmail(process.env.OWNER_EMAIL || "");

  // Configured env OWNER_PASSWORD ALWAYS overrides any claimed fallback hash
  if (envOwnerPassword && (!envOwnerEmail || email === envOwnerEmail)) {
    if (timingSafeStringEqual(password, envOwnerPassword)) {
      const now = Date.now();
      let owner = store.users.find((u) => u.id === OWNER_ACCOUNT_ID);
      if (!owner) {
        owner = {
          id: OWNER_ACCOUNT_ID,
          email,
          displayName: "Chhotu Tiwari",
          nickname: "छोटू जी",
          role: "owner",
          disabled: false,
          tokenVersion: 1,
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now,
        };
        store.users.unshift(owner);
      } else {
        owner.email = email;
        owner.lastLoginAt = now;
        owner.updatedAt = now;
        owner.role = "owner";
        owner.disabled = false;
      }
      persistStore(store);
      logSecurityEvent({
        userId: owner.id,
        email: owner.email,
        event: "owner_login",
        detail: "Owner अकाउंट से सुरक्षित Login सफल रहा।",
        status: "ok",
      });
      return owner;
    }
    if (envOwnerEmail && email === envOwnerEmail) {
      logSecurityEvent({
        email,
        event: "login_failed",
        detail: "Owner Email पर गलत पासवर्ड प्रयास अवरुद्ध किया गया।",
        status: "blocked",
      });
      throw new AuthError(401, "INVALID_CREDENTIALS", "Email या Password गलत है।");
    }
  }

  const user = store.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    logSecurityEvent({
      email,
      event: "login_failed",
      detail: "असफल Login प्रयास (गलत Email या Password)।",
      status: "blocked",
    });
    throw new AuthError(401, "INVALID_CREDENTIALS", "Email या Password गलत है।");
  }

  if (user.disabled) {
    logSecurityEvent({
      userId: user.id,
      email: user.email,
      event: "login_blocked_disabled",
      detail: "बंद (Disabled) अकाउंट से Login रोका गया।",
      status: "blocked",
    });
    throw new AuthError(403, "ACCOUNT_DISABLED", "यह अकाउंट Owner द्वारा अस्थायी रूप से बंद कर दिया गया है।");
  }

  user.lastLoginAt = Date.now();
  user.updatedAt = user.lastLoginAt;
  persistStore(store);

  logSecurityEvent({
    userId: user.id,
    email: user.email,
    event: user.role === "owner" ? "owner_login" : "guest_login",
    detail: `${user.role === "owner" ? "Owner" : "Guest"} अकाउंट से Login सफल रहा।`,
    status: "ok",
  });
  return user;
}

export function changeUserPassword(caller: StoredUser, currentPassword: string, newPassword: string): void {
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new AuthError(400, "WEAK_PASSWORD", "नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।");
  }
  const store = loadStore();
  const target = store.users.find((u) => u.id === caller.id);
  if (!target) {
    throw new AuthError(404, "USER_NOT_FOUND", "अकाउंट नहीं मिला।");
  }
  if (target.id === OWNER_ACCOUNT_ID && (process.env.OWNER_PASSWORD || "").trim()) {
    throw new AuthError(
      400,
      "ENV_MANAGED_PASSWORD",
      "Owner पासवर्ड अभी Server Environment (OWNER_PASSWORD) से नियंत्रित है — उसे Secrets पैनल से बदलें।",
    );
  }
  if (target.passwordHash && target.passwordSalt) {
    if (!verifyPassword(currentPassword, target.passwordSalt, target.passwordHash)) {
      throw new AuthError(401, "WRONG_PASSWORD", "मौजूदा पासवर्ड गलत है।");
    }
  }
  const { salt, hash } = hashPassword(newPassword);
  target.passwordSalt = salt;
  target.passwordHash = hash;
  target.tokenVersion += 1;
  target.updatedAt = Date.now();
  persistStore(store);

  logSecurityEvent({
    userId: target.id,
    email: target.email,
    event: "password_changed",
    detail: "ZOYA पासवर्ड सुरक्षित रूप से बदला गया और पुराने सेशन रद्द किए गए।",
    status: "ok",
  });
}

/* ---------- Strict Row-Level Isolation (RLI) Data Accessors ---------- */

function assertRowOwnership(caller: StoredUser, requestedUserId?: string): void {
  if (requestedUserId && requestedUserId !== caller.id) {
    logSecurityEvent({
      userId: caller.id,
      email: caller.email,
      event: "idor_blocked",
      detail: `अन्य User ID (${requestedUserId.slice(0, 32)}) तक अनधिकृत पहुँच रोकी गई।`,
      status: "blocked",
    });
    throw new AuthError(403, "FORBIDDEN", "आपको किसी अन्य यूज़र का निजी डेटा देखने या बदलने की अनुमति नहीं है।");
  }
}

export function updateUserProfile(
  caller: StoredUser,
  patch: { displayName?: string; nickname?: string; phone?: string },
): SafeAuthUser {
  const store = loadStore();
  const target = store.users.find((u) => u.id === caller.id);
  if (!target) throw new AuthError(404, "USER_NOT_FOUND", "अकाउंट नहीं मिला।");

  if (typeof patch.displayName === "string" && patch.displayName.trim().length >= 2) {
    target.displayName = patch.displayName.trim().slice(0, 80);
  }
  if (typeof patch.nickname === "string") {
    target.nickname = patch.nickname.trim().slice(0, 40) || undefined;
  }
  if (typeof patch.phone === "string") {
    const clean = patch.phone.replace(/[^\d+]/g, "").slice(0, 16);
    target.phone = clean || undefined;
  }
  target.updatedAt = Date.now();
  persistStore(store);
  return toSafeUser(target);
}

export function getUserSettings(caller: StoredUser, requestedUserId?: string): StoredSettings {
  assertRowOwnership(caller, requestedUserId);
  const store = loadStore();
  return (
    store.settings[caller.id] || {
      preferredLanguage: "hindi_awadhi",
      voiceName: "Leda",
      personalityTone: "warm",
      outputVolume: 1,
      voiceSpeed: 1,
      voicePitch: 0,
      memoryPaused: false,
      proactiveNotificationsEnabled: true,
      updatedAt: Date.now(),
    }
  );
}

export function updateUserSettings(caller: StoredUser, patch: Partial<StoredSettings>): StoredSettings {
  const store = loadStore();
  const current = getUserSettings(caller);
  const next: StoredSettings = {
    ...current,
    ...(typeof patch.preferredLanguage === "string" ? { preferredLanguage: patch.preferredLanguage.slice(0, 32) } : {}),
    ...(typeof patch.voiceName === "string" ? { voiceName: patch.voiceName.slice(0, 64) } : {}),
    ...(typeof patch.personalityTone === "string" ? { personalityTone: patch.personalityTone.slice(0, 32) } : {}),
    ...(typeof patch.outputVolume === "number" ? { outputVolume: Math.max(0, Math.min(1, patch.outputVolume)) } : {}),
    ...(typeof patch.voiceSpeed === "number" ? { voiceSpeed: Math.max(0.75, Math.min(1.35, patch.voiceSpeed)) } : {}),
    ...(typeof patch.voicePitch === "number" ? { voicePitch: Math.max(-3, Math.min(3, patch.voicePitch)) } : {}),
    ...(typeof patch.memoryPaused === "boolean" ? { memoryPaused: patch.memoryPaused } : {}),
    ...(typeof patch.proactiveNotificationsEnabled === "boolean"
      ? { proactiveNotificationsEnabled: patch.proactiveNotificationsEnabled }
      : {}),
    updatedAt: Date.now(),
  };
  store.settings[caller.id] = next;
  persistStore(store);
  return next;
}

export function listUserMemories(caller: StoredUser, requestedUserId?: string): StoredMemory[] {
  assertRowOwnership(caller, requestedUserId);
  const store = loadStore();
  return store.memories
    .filter((m) => m.userId === caller.id)
    .filter((m) => (caller.role === "owner" ? true : m.category !== "relationship_private"))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function upsertUserMemory(
  caller: StoredUser,
  input: {
    id?: string;
    category: string;
    content: string;
    sensitivity?: "normal" | "sensitive";
    approved?: boolean;
    source?: "auto" | "voice_tool" | "manual";
    sourceConversationId?: string;
  },
): StoredMemory {
  const store = loadStore();
  const content = (input.content || "").trim().slice(0, 360);
  if (!content) throw new AuthError(400, "EMPTY_MEMORY", "मेमोरी का संदेश खाली नहीं हो सकता।");
  const category = (input.category || "user_profile").trim().slice(0, 48);
  const now = Date.now();

  if (input.id) {
    const existing = store.memories.find((m) => m.id === input.id);
    if (existing) {
      if (existing.userId !== caller.id) {
        logSecurityEvent({
          userId: caller.id,
          email: caller.email,
          event: "idor_blocked",
          detail: "दूसरे यूज़र की मेमोरी बदलने की कोशिश रोकी गई।",
          status: "blocked",
        });
        throw new AuthError(403, "FORBIDDEN", "आप केवल अपनी मेमोरी बदल सकते हैं।");
      }
      existing.category = category;
      existing.content = content;
      existing.updatedAt = now;
      persistStore(store);
      return existing;
    }
  }

  const item: StoredMemory = {
    id: input.id && /^mem_[a-zA-Z0-9_-]{4,48}$/.test(input.id) ? input.id : `mem_${crypto.randomUUID().slice(0, 14)}`,
    userId: caller.id, // ALWAYS derived strictly from verified auth token!
    category,
    content,
    sensitivity: input.sensitivity === "sensitive" ? "sensitive" : "normal",
    approved: input.approved !== false,
    source: input.source === "manual" || input.source === "voice_tool" ? input.source : "auto",
    sourceConversationId: input.sourceConversationId?.slice(0, 64),
    createdAt: now,
    updatedAt: now,
  };
  store.memories.unshift(item);
  persistStore(store);
  return item;
}

export function deleteUserMemory(caller: StoredUser, memoryId: string): void {
  const store = loadStore();
  const target = store.memories.find((m) => m.id === memoryId);
  if (!target) throw new AuthError(404, "NOT_FOUND", "मेमोरी नहीं मिली।");
  if (target.userId !== caller.id) {
    logSecurityEvent({
      userId: caller.id,
      email: caller.email,
      event: "idor_blocked",
      detail: "दूसरे यूज़र की मेमोरी हटाने की कोशिश रोकी गई।",
      status: "blocked",
    });
    throw new AuthError(403, "FORBIDDEN", "आप केवल अपनी मेमोरी हटा सकते हैं।");
  }
  store.memories = store.memories.filter((m) => m.id !== memoryId);
  persistStore(store);
}

export function listUserConversations(caller: StoredUser, requestedUserId?: string): StoredConversation[] {
  assertRowOwnership(caller, requestedUserId);
  const store = loadStore();
  return store.conversations
    .filter((c) => c.userId === caller.id)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 120);
}

export function upsertUserConversation(
  caller: StoredUser,
  input: Omit<StoredConversation, "userId">,
): StoredConversation {
  const store = loadStore();
  const existing = store.conversations.find((c) => c.id === input.id);
  if (existing && existing.userId !== caller.id) {
    logSecurityEvent({
      userId: caller.id,
      email: caller.email,
      event: "idor_blocked",
      detail: "दूसरे यूज़र की चैट बदलने की कोशिश रोकी गई।",
      status: "blocked",
    });
    throw new AuthError(403, "FORBIDDEN", "आप केवल अपनी बातचीत सहेज सकते हैं।");
  }
  const now = Date.now();
  const rec: StoredConversation = {
    id: input.id && input.id.length <= 80 ? input.id : `conv_${crypto.randomUUID().slice(0, 14)}`,
    userId: caller.id,
    title: (input.title || "बातचीत").slice(0, 120),
    summary: (input.summary || "").slice(0, 800),
    dateKey: (input.dateKey || new Date(now).toISOString().slice(0, 10)).slice(0, 12),
    startedAt: typeof input.startedAt === "number" ? input.startedAt : now,
    updatedAt: now,
    messageCount: Math.max(0, Math.floor(input.messageCount || 0)),
    continuedFromId: input.continuedFromId?.slice(0, 80),
  };
  if (existing) {
    Object.assign(existing, rec);
  } else {
    store.conversations.unshift(rec);
  }
  persistStore(store);
  return rec;
}

export function listConversationMessages(caller: StoredUser, conversationId: string): StoredMessage[] {
  const store = loadStore();
  const conv = store.conversations.find((c) => c.id === conversationId);
  if (!conv) return [];
  if (conv.userId !== caller.id) {
    logSecurityEvent({
      userId: caller.id,
      email: caller.email,
      event: "idor_blocked",
      detail: "दूसरे यूज़र के चैट संदेश पढ़ने की कोशिश रोकी गई।",
      status: "blocked",
    });
    throw new AuthError(403, "FORBIDDEN", "आपको किसी अन्य यूज़र की चैट पढ़ने की अनुमति नहीं है।");
  }
  return store.messages
    .filter((m) => m.conversationId === conversationId && m.userId === caller.id)
    .sort((a, b) => a.sequence - b.sequence);
}

export function addConversationMessage(
  caller: StoredUser,
  conversationId: string,
  input: { id?: string; role: "user" | "assistant" | "tool"; text: string; sequence: number; timestamp?: number },
): StoredMessage {
  const store = loadStore();
  const conv = store.conversations.find((c) => c.id === conversationId);
  if (!conv) throw new AuthError(404, "NOT_FOUND", "बातचीत नहीं मिली।");
  if (conv.userId !== caller.id) {
    logSecurityEvent({
      userId: caller.id,
      email: caller.email,
      event: "idor_blocked",
      detail: "दूसरे यूज़र की चैट में संदेश जोड़ने की कोशिश रोकी गई।",
      status: "blocked",
    });
    throw new AuthError(403, "FORBIDDEN", "आप केवल अपनी बातचीत में संदेश जोड़ सकते हैं।");
  }
  const msg: StoredMessage = {
    id: input.id && input.id.length <= 80 ? input.id : `msg_${crypto.randomUUID().slice(0, 14)}`,
    conversationId,
    userId: caller.id,
    role: input.role === "assistant" || input.role === "tool" ? input.role : "user",
    text: (input.text || "").slice(0, 2000),
    sequence: Math.max(0, Math.floor(input.sequence || 0)),
    timestamp: typeof input.timestamp === "number" ? input.timestamp : Date.now(),
  };
  store.messages.push(msg);
  conv.messageCount = Math.max(conv.messageCount, msg.sequence);
  conv.updatedAt = Date.now();
  persistStore(store);
  return msg;
}

export function deleteUserConversation(caller: StoredUser, conversationId: string): void {
  const store = loadStore();
  const conv = store.conversations.find((c) => c.id === conversationId);
  if (!conv) throw new AuthError(404, "NOT_FOUND", "बातचीत नहीं मिली।");
  if (conv.userId !== caller.id) {
    logSecurityEvent({
      userId: caller.id,
      email: caller.email,
      event: "idor_blocked",
      detail: "दूसरे यूज़र की बातचीत हटाने की कोशिश रोकी गई।",
      status: "blocked",
    });
    throw new AuthError(403, "FORBIDDEN", "आप केवल अपनी बातचीत हटा सकते हैं।");
  }
  store.conversations = store.conversations.filter((c) => c.id !== conversationId);
  store.messages = store.messages.filter((m) => m.conversationId !== conversationId);
  persistStore(store);
}

/* ---------- Owner-Only Admin APIs (Metadata Only — never leaks Guest private memory text) ---------- */

function assertOwner(caller: StoredUser): void {
  if (!isVerifiedOwner(caller)) {
    logSecurityEvent({
      userId: caller.id,
      email: caller.email,
      event: "owner_route_blocked",
      detail: "Guest या असत्यापित UID द्वारा Owner-only एडमिन API खोलने का प्रयास रोका गया।",
      status: "blocked",
    });
    throw new AuthError(403, "OWNER_ONLY", "यह सुविधा केवल सत्यापित Owner UID के लिए उपलब्ध है।");
  }
}

export function adminListUsersSummary(caller: StoredUser) {
  assertOwner(caller);
  const store = loadStore();
  return store.users.map((u) => ({
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    disabled: u.disabled,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    memoryCount: store.memories.filter((m) => m.userId === u.id).length,
    conversationCount: store.conversations.filter((c) => c.userId === u.id).length,
  }));
}

export function adminSetUserStatus(
  caller: StoredUser,
  targetUserId: string,
  action: "disable" | "enable" | "revoke_sessions",
) {
  assertOwner(caller);
  const store = loadStore();
  const target = store.users.find((u) => u.id === targetUserId);
  if (!target) throw new AuthError(404, "USER_NOT_FOUND", "यूज़र नहीं मिला।");
  if (target.role === "owner" && action === "disable") {
    throw new AuthError(400, "CANNOT_DISABLE_OWNER", "Owner अकाउंट को बंद नहीं किया जा सकता।");
  }
  if (action === "disable") {
    target.disabled = true;
    target.tokenVersion += 1;
  } else if (action === "enable") {
    target.disabled = false;
  } else if (action === "revoke_sessions") {
    target.tokenVersion += 1;
  }
  target.updatedAt = Date.now();
  persistStore(store);

  logSecurityEvent({
    userId: caller.id,
    email: caller.email,
    event: `admin_${action}`,
    detail: `Owner ने यूज़र ${target.email} पर "${action}" लागू किया।`,
    status: "info",
  });
  return { id: target.id, email: target.email, disabled: target.disabled, tokenVersion: target.tokenVersion };
}

export function adminGetSecurityOverview(caller: StoredUser) {
  assertOwner(caller);
  const store = loadStore();
  return {
    totalUsers: store.users.length,
    guestUsers: store.users.filter((u) => u.role === "guest").length,
    disabledUsers: store.users.filter((u) => u.disabled).length,
    blockedAttempts: store.securityLogs.filter((l) => l.status === "blocked").length,
    logs: store.securityLogs.slice(0, 80),
  };
}

export function adminRevokeAllGuestSessions(caller: StoredUser): { affectedUsers: number } {
  assertOwner(caller);
  const store = loadStore();
  let count = 0;
  for (const u of store.users) {
    if (u.role === "guest") {
      u.tokenVersion += 1;
      count++;
    }
  }
  persistStore(store);
  logSecurityEvent({
    userId: caller.id,
    email: caller.email,
    event: "admin_revoke_all_guests",
    detail: `${count} Guest अकाउंट्स के सभी सक्रिय सेशन रद्द किए गए।`,
    status: "info",
  });
  return { affectedUsers: count };
}
