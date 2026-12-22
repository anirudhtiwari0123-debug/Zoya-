import {
  buildOwnerMasterMemoryItems,
  OWNER_MASTER_MEMORY_VERSION,
  OWNER_MASTER_SEED_FLAG_KEY,
} from "./ownerMasterMemory";
import {
  CREATOR_NAME,
  DEFAULT_VOICE_ID,
  OWNER_PROFILE_ID,
  type AuditLogEntry,
  type CalendarEventItem,
  type CallLogEntry,
  type ContactEntry,
  type ConversationMessage,
  type ConversationRecord,
  type FaceProfile,
  type HistoryTimeframe,
  type MemoryCategory,
  type MemoryItem,
  type ProjectItem,
  type RecognitionHistoryEntry,
  type ReminderItem,
  type SocialActivityLog,
  type SocialContentDraft,
  type TimerAlarmItem,
  type UserProfile,
  type VoiceProfile,
} from "../types/zoya";
import { matchContactsByQuery, sanitizePhoneNumber } from "./phoneUtils";
import { computeHistoryDateRange } from "./timeAndCalendar";

const DB_NAME = "zoya_ai_persistent_v1";
const DB_VERSION = 8; // Upgraded cleanly to add 'voiceProfiles' & 'recognitionHistory' preserving all v1-v7 records

const STORES = {
  PROFILES: "profiles",
  MEMORIES: "memories",
  CONVERSATIONS: "conversations",
  MESSAGES: "messages",
  REMINDERS: "reminders",
  PROJECTS: "projects",
  SOCIAL_DRAFTS: "socialDrafts",
  SOCIAL_LOGS: "socialLogs",
  FACE_PROFILES: "faceProfiles",
  VOICE_PROFILES: "voiceProfiles",
  RECOGNITION_HISTORY: "recognitionHistory",
  CONTACTS: "contacts",
  CALL_LOGS: "callLogs",
  CALENDAR_EVENTS: "calendarEvents",
  TIMERS: "timers",
  AUDIT_LOGS: "auditLogs",
  RETRY_QUEUE: "retryQueue",
} as const;

interface RetryEntry {
  id: string;
  storeName: "memories" | "conversations" | "messages" | "reminders" | "projects" | "profiles";
  payload: unknown;
  attempts: number;
  createdAt: number;
}

/**
 * Client-side safety filter blocking passwords, OTPs, PINs, auth tokens, API keys, and payment details
 * from ever being stored in long-term memory.
 */
export function containsSensitiveSecret(text: string): boolean {
  if (!text) return false;
  const patterns = [
    /\b(password|passwd|पासवर्ड|ओटीपी|otp|pin code|cvv|cvc|atm pin|upi pin|mpin)\s*[:=\-]?\s*\S+/i,
    /\b(bearer|api[_-]?key|access[_-]?token|secret[_-]?key|auth[_-]?token)\s*[:=\-]?\s*\S{6,}/i,
    /\bAIza[0-9A-Za-z_-]{20,}\b/,
    /\bsk-[0-9A-Za-z_-]{20,}\b/,
    /\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/,
  ];
  return patterns.some((re) => re.test(text));
}

const LEGACY_CATEGORY_MAP: Record<string, MemoryCategory> = {
  personal: "user_profile",
  interest: "likes_dislikes",
  preference: "name_preferences",
  goal: "creator_goals",
  project: "projects_dev",
  work_study: "education_studies",
  event: "important_dates",
  decision: "previous_decisions",
  task: "ongoing_tasks",
};

export function isOwnerOnlyPrivateCategory(category: MemoryCategory): boolean {
  return category === "relationship_private";
}

export function normalizeMemoryCategory(raw: string): MemoryCategory {
  if (raw in LEGACY_CATEGORY_MAP) return LEGACY_CATEGORY_MAP[raw];
  const valid: MemoryCategory[] = [
    "user_profile",
    "family",
    "friends",
    "education_studies",
    "daily_routine",
    "personality",
    "emotional_preferences",
    "relationship_private",
    "food_music_prefs",
    "creator_goals",
    "social_media_accounts",
    "dreams_goals",
    "village_info",
    "zoya_project",
    "name_preferences",
    "friends_family",
    "important_conversations",
    "projects_dev",
    "likes_dislikes",
    "important_dates",
    "previous_decisions",
    "ongoing_tasks",
    "communication_prefs",
  ];
  return valid.includes(raw as MemoryCategory) ? (raw as MemoryCategory) : "user_profile";
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.PROFILES)) {
        db.createObjectStore(STORES.PROFILES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORES.MEMORIES)) {
        const memStore = db.createObjectStore(STORES.MEMORIES, { keyPath: "id" });
        memStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.CONVERSATIONS)) {
        const convStore = db.createObjectStore(STORES.CONVERSATIONS, { keyPath: "id" });
        convStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.MESSAGES)) {
        const msgStore = db.createObjectStore(STORES.MESSAGES, { keyPath: "id" });
        msgStore.createIndex("by_conversation", "conversationId", { unique: false });
        msgStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.REMINDERS)) {
        const remStore = db.createObjectStore(STORES.REMINDERS, { keyPath: "id" });
        remStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.PROJECTS)) {
        const projStore = db.createObjectStore(STORES.PROJECTS, { keyPath: "id" });
        projStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.SOCIAL_DRAFTS)) {
        const draftStore = db.createObjectStore(STORES.SOCIAL_DRAFTS, { keyPath: "id" });
        draftStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.SOCIAL_LOGS)) {
        const logStore = db.createObjectStore(STORES.SOCIAL_LOGS, { keyPath: "id" });
        logStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.FACE_PROFILES)) {
        const faceStore = db.createObjectStore(STORES.FACE_PROFILES, { keyPath: "id" });
        faceStore.createIndex("by_owner", "ownerUserId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.VOICE_PROFILES)) {
        const voiceStore = db.createObjectStore(STORES.VOICE_PROFILES, { keyPath: "id" });
        voiceStore.createIndex("by_owner", "ownerUserId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.RECOGNITION_HISTORY)) {
        const recStore = db.createObjectStore(STORES.RECOGNITION_HISTORY, { keyPath: "id" });
        recStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.CONTACTS)) {
        const contactStore = db.createObjectStore(STORES.CONTACTS, { keyPath: "id" });
        contactStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.CALL_LOGS)) {
        const callStore = db.createObjectStore(STORES.CALL_LOGS, { keyPath: "id" });
        callStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.CALENDAR_EVENTS)) {
        const evStore = db.createObjectStore(STORES.CALENDAR_EVENTS, { keyPath: "id" });
        evStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.TIMERS)) {
        const tmStore = db.createObjectStore(STORES.TIMERS, { keyPath: "id" });
        tmStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.AUDIT_LOGS)) {
        const auStore = db.createObjectStore(STORES.AUDIT_LOGS, { keyPath: "id" });
        auStore.createIndex("by_user", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.RETRY_QUEUE)) {
        db.createObjectStore(STORES.RETRY_QUEUE, { keyPath: "id" });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error("Failed to open persistent storage."));
    };
  });
  return dbPromise;
}

function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbGetAllByIndex<T>(storeName: string, indexName: string, value: IDBValidKey): Promise<T[]> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const idx = tx.objectStore(storeName).index(indexName);
        const req = idx.getAll(value);
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbPut<T>(storeName: string, value: T): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        const req = tx.objectStore(storeName).put(value);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        const req = tx.objectStore(storeName).delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      }),
  );
}

async function queueRetry(
  storeName: RetryEntry["storeName"],
  payload: unknown,
  id: string,
): Promise<void> {
  try {
    await idbPut<RetryEntry>(STORES.RETRY_QUEUE, {
      id: `${storeName}_${id}`,
      storeName,
      payload,
      attempts: 1,
      createdAt: Date.now(),
    });
  } catch {
    // Ignore retry enqueue failure
  }
}

export async function flushRetryQueue(): Promise<{ succeeded: number; remaining: number }> {
  const entries = await idbGetAll<RetryEntry>(STORES.RETRY_QUEUE).catch(() => []);
  let succeeded = 0;
  let remaining = 0;
  for (const entry of entries) {
    try {
      await idbPut(entry.storeName, entry.payload);
      await idbDelete(STORES.RETRY_QUEUE, entry.id);
      succeeded++;
    } catch {
      remaining++;
    }
  }
  return { succeeded, remaining };
}

export function createId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  return `${prefix}_${rand}`;
}

export function todayDateKey(ts = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/* ---------- Salted PBKDF2 PIN hashing via Web Crypto ---------- */

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hashPin(pin: string, existingSalt?: string): Promise<{ salt: string; hash: string }> {
  const enc = new TextEncoder();
  const saltBytes = existingSalt
    ? base64ToBytes(existingSalt)
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const derivedBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes as BufferSource, iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return {
    salt: existingSalt || bytesToBase64(saltBytes),
    hash: bytesToBase64(new Uint8Array(derivedBits)),
  };
}

export async function verifyPin(pin: string, profile: UserProfile): Promise<boolean> {
  if (!profile.pinHash || !profile.pinSalt) return true;
  const { hash } = await hashPin(pin, profile.pinSalt);
  return hash === profile.pinHash;
}

/* ---------- Client-side image compression for Android gallery photos ---------- */

export function compressImageToDataUrl(file: File, maxDimension = 512, quality = 0.84): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("कृपया सही इमेज फ़ाइल चुनें (JPG, PNG, या WebP)।"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("तस्वीर पढ़ी नहीं जा सकी।"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("इमेज फ़ॉर्मैट सही नहीं है।"));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("तस्वीर प्रोसेस नहीं हो सकी।"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- Profiles ---------- */

function migrateProfile(p: Partial<UserProfile> & { id: string }): UserProfile {
  const now = Date.now();
  return {
    id: p.id,
    role: p.role || "friend",
    displayName: p.displayName || "Friend",
    nickname: p.nickname,
    label: p.label,
    photoDataUrl: p.photoDataUrl,
    preferredLanguage: p.preferredLanguage || "hindi_awadhi",
    voiceName: p.voiceName || DEFAULT_VOICE_ID,
    personalityTone: p.personalityTone || "warm",
    outputVolume: typeof p.outputVolume === "number" ? p.outputVolume : 1,
    voiceSpeed: typeof p.voiceSpeed === "number" ? Math.max(0.75, Math.min(1.35, p.voiceSpeed)) : 1,
    voicePitch: typeof p.voicePitch === "number" ? Math.max(-3, Math.min(3, p.voicePitch)) : 0,
    autoSaveConversations: p.autoSaveConversations ?? true,
    saveTranscriptions: p.saveTranscriptions ?? true,
    allowAudioStorage: p.allowAudioStorage ?? false,
    autoExtractMemories: p.autoExtractMemories ?? true,
    memoryPaused: p.memoryPaused ?? false,
    requireConsentForSensitiveMemory: p.requireConsentForSensitiveMemory ?? true,
    proactiveNotificationsEnabled: p.proactiveNotificationsEnabled ?? true,
    faceRecognitionPaused: p.faceRecognitionPaused ?? false,
    voiceRecognitionPaused: p.voiceRecognitionPaused ?? false,
    pinSalt: p.pinSalt,
    pinHash: p.pinHash,
    createdAt: p.createdAt || now,
    updatedAt: p.updatedAt || now,
  };
}

export function buildDefaultOwnerProfile(): UserProfile {
  const now = Date.now();
  return {
    id: OWNER_PROFILE_ID,
    role: "owner",
    displayName: CREATOR_NAME,
    nickname: "छोटू",
    label: "Creator & Owner",
    preferredLanguage: "hindi_awadhi",
    voiceName: DEFAULT_VOICE_ID,
    personalityTone: "warm",
    outputVolume: 1,
    autoSaveConversations: true,
    saveTranscriptions: true,
    allowAudioStorage: false,
    autoExtractMemories: true,
    memoryPaused: false,
    requireConsentForSensitiveMemory: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildGuestProfile(guestId = createId("guest")): UserProfile {
  const now = Date.now();
  return {
    id: guestId,
    role: "guest",
    displayName: "Guest",
    label: "Temporary Guest Session",
    preferredLanguage: "hindi_awadhi",
    voiceName: DEFAULT_VOICE_ID,
    personalityTone: "warm",
    outputVolume: 1,
    autoSaveConversations: false,
    saveTranscriptions: false,
    allowAudioStorage: false,
    autoExtractMemories: false,
    memoryPaused: true,
    requireConsentForSensitiveMemory: true,
    createdAt: now,
    updatedAt: now,
  };
}

export async function seedOwnerMasterMemoriesIfNeeded(force = false): Promise<number> {
  let alreadySeeded = false;
  try {
    alreadySeeded =
      typeof localStorage !== "undefined" &&
      localStorage.getItem(OWNER_MASTER_SEED_FLAG_KEY) === OWNER_MASTER_MEMORY_VERSION;
  } catch {
    alreadySeeded = false;
  }
  if (alreadySeeded && !force) return 0;

  const existing = await idbGetAllByIndex<MemoryItem>(STORES.MEMORIES, "by_user", OWNER_PROFILE_ID);
  const existingIds = new Set(existing.map((m) => m.id));
  const items = buildOwnerMasterMemoryItems();
  let added = 0;

  for (const item of items) {
    if (existingIds.has(item.id)) continue;
    await idbPut(STORES.MEMORIES, item);
    added += 1;
  }

  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(OWNER_MASTER_SEED_FLAG_KEY, OWNER_MASTER_MEMORY_VERSION);
    }
  } catch {
    // ignore storage errors
  }
  return added;
}

export async function ensureOwnerProfile(): Promise<UserProfile> {
  const existing = await idbGet<UserProfile>(STORES.PROFILES, OWNER_PROFILE_ID);
  let owner: UserProfile;
  if (existing) {
    owner = migrateProfile(existing);
  } else {
    owner = buildDefaultOwnerProfile();
    await idbPut(STORES.PROFILES, owner);
  }
  await seedOwnerMasterMemoriesIfNeeded().catch(() => 0);
  return owner;
}

export async function ensureGuestProfileForAccount(account: {
  id: string;
  displayName: string;
  nickname?: string;
}): Promise<UserProfile> {
  if (!account.id || account.id === OWNER_PROFILE_ID) {
    throw new Error("अमान्य Guest अकाउंट आईडी।");
  }
  const existing = await idbGet<UserProfile>(STORES.PROFILES, account.id);
  if (existing) {
    return migrateProfile({
      ...existing,
      role: "guest",
      displayName: existing.displayName || account.displayName,
    });
  }
  const now = Date.now();
  const profile: UserProfile = {
    id: account.id,
    role: "guest",
    displayName: account.displayName.trim().slice(0, 80) || "Guest",
    nickname: account.nickname?.trim().slice(0, 40) || undefined,
    label: "Private Guest Account",
    preferredLanguage: "hindi_awadhi",
    voiceName: DEFAULT_VOICE_ID,
    personalityTone: "warm",
    outputVolume: 1,
    autoSaveConversations: true,
    saveTranscriptions: true,
    allowAudioStorage: false,
    autoExtractMemories: true,
    memoryPaused: false,
    requireConsentForSensitiveMemory: true,
    createdAt: now,
    updatedAt: now,
  };
  await idbPut(STORES.PROFILES, profile);
  return profile;
}

export async function listProfiles(): Promise<UserProfile[]> {
  await ensureOwnerProfile();
  const all = await idbGetAll<UserProfile>(STORES.PROFILES);
  return all
    .map(migrateProfile)
    .sort((a, b) => {
      if (a.role === "owner") return -1;
      if (b.role === "owner") return 1;
      return a.createdAt - b.createdAt;
    });
}

export async function saveProfile(profile: UserProfile): Promise<UserProfile> {
  const updated: UserProfile = { ...profile, updatedAt: Date.now() };
  await idbPut(STORES.PROFILES, updated);
  return updated;
}

export async function createFriendProfile(params: {
  displayName: string;
  nickname?: string;
  preferredLanguage?: UserProfile["preferredLanguage"];
  pin?: string;
}): Promise<UserProfile> {
  const now = Date.now();
  const profile: UserProfile = {
    id: createId("user"),
    role: "friend",
    displayName: params.displayName.trim().slice(0, 60),
    nickname: params.nickname?.trim().slice(0, 40) || undefined,
    label: "Personal Profile",
    preferredLanguage: params.preferredLanguage || "hindi_awadhi",
    voiceName: DEFAULT_VOICE_ID,
    personalityTone: "warm",
    outputVolume: 1,
    autoSaveConversations: true,
    saveTranscriptions: true,
    allowAudioStorage: false,
    autoExtractMemories: true,
    memoryPaused: false,
    requireConsentForSensitiveMemory: true,
    createdAt: now,
    updatedAt: now,
  };
  if (params.pin && params.pin.trim().length >= 4) {
    const { salt, hash } = await hashPin(params.pin.trim());
    profile.pinSalt = salt;
    profile.pinHash = hash;
  }
  await idbPut(STORES.PROFILES, profile);
  return profile;
}

export async function deleteFriendProfileAndData(userId: string): Promise<void> {
  if (userId === OWNER_PROFILE_ID) {
    throw new Error("The primary owner profile cannot be deleted.");
  }
  await clearAllMemoriesForUser(userId);
  await clearAllConversationsForUser(userId);
  const rems = await listReminders(userId);
  for (const r of rems) await idbDelete(STORES.REMINDERS, r.id);
  const projs = await listProjects(userId);
  for (const p of projs) await idbDelete(STORES.PROJECTS, p.id);
  await clearAllFaceProfilesForUser(userId);
  await clearAllVoiceProfilesForUser(userId);
  await clearRecognitionHistory(userId);
  await idbDelete(STORES.PROFILES, userId);
}

/* ---------- Memories (strictly isolated by userId + secret guard + auto-update) ---------- */

export async function listMemories(userId: string): Promise<MemoryItem[]> {
  if (!userId) return [];
  const items = await idbGetAllByIndex<MemoryItem>(STORES.MEMORIES, "by_user", userId);
  const isOwner = userId === OWNER_PROFILE_ID;
  return items
    .filter((m) => m.userId === userId)
    .map((m) => ({ ...m, category: normalizeMemoryCategory(m.category) }))
    // Strict defense-in-depth: owner-only private relationship records never leak outside owner profile
    .filter((m) => isOwner || !isOwnerOnlyPrivateCategory(m.category))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveMemory(item: MemoryItem): Promise<MemoryItem> {
  if (containsSensitiveSecret(item.content)) {
    throw new Error("Security guard: passwords, OTPs, tokens, and payment details are never stored.");
  }
  const clean: MemoryItem = {
    ...item,
    category: normalizeMemoryCategory(item.category),
    content: item.content.trim().slice(0, 400),
    updatedAt: Date.now(),
  };
  try {
    await idbPut(STORES.MEMORIES, clean);
  } catch (err) {
    await queueRetry(STORES.MEMORIES, clean, clean.id);
    throw err;
  }
  return clean;
}

export async function addMemory(params: {
  userId: string;
  category: MemoryCategory;
  content: string;
  sensitivity?: "normal" | "sensitive";
  approved?: boolean;
  source?: MemoryItem["source"];
  sourceConversationId?: string;
  replacesMemoryId?: string;
}): Promise<MemoryItem | null> {
  const content = params.content.trim().slice(0, 400);
  if (!content || !params.userId) return null;
  if (containsSensitiveSecret(content)) return null;

  const existing = await listMemories(params.userId);

  // If this corrects/updates an older memory, update that exact record in place
  if (params.replacesMemoryId) {
    const target = existing.find((m) => m.id === params.replacesMemoryId);
    if (target) {
      return saveMemory({
        ...target,
        category: normalizeMemoryCategory(params.category),
        content,
        sensitivity: params.sensitivity || target.sensitivity,
        sourceConversationId: params.sourceConversationId || target.sourceConversationId,
      });
    }
  }

  // Duplicate prevention within the same user profile
  const normalizedNew = content.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim();
  const duplicate = existing.find((m) => {
    const norm = m.content.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim();
    return norm === normalizedNew;
  });
  if (duplicate) return duplicate;

  const now = Date.now();
  const item: MemoryItem = {
    id: createId("mem"),
    userId: params.userId,
    category: normalizeMemoryCategory(params.category),
    content,
    sensitivity: params.sensitivity || "normal",
    approved: params.approved ?? true,
    source: params.source || "manual",
    sourceConversationId: params.sourceConversationId,
    createdAt: now,
    updatedAt: now,
  };
  await saveMemory(item);
  return item;
}

export async function deleteMemory(id: string): Promise<void> {
  await idbDelete(STORES.MEMORIES, id);
}

export async function hydrateMemoryRecordFromServer(
  verifiedUserId: string,
  rec: {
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
  },
): Promise<void> {
  // Never ingest any record whose userId does not strictly match the authenticated user
  if (!verifiedUserId || rec.userId !== verifiedUserId) return;
  if (containsSensitiveSecret(rec.content)) return;
  const isOwner = verifiedUserId === OWNER_PROFILE_ID;
  const cat = normalizeMemoryCategory(rec.category);
  if (!isOwner && isOwnerOnlyPrivateCategory(cat)) return;
  await idbPut(STORES.MEMORIES, { ...rec, category: cat });
}

export async function hydrateConversationFromServer(
  verifiedUserId: string,
  rec: ConversationRecord,
): Promise<void> {
  if (!verifiedUserId || rec.userId !== verifiedUserId) return;
  await idbPut(STORES.CONVERSATIONS, rec);
}

export async function hydrateMessageFromServer(
  verifiedUserId: string,
  rec: ConversationMessage,
): Promise<void> {
  if (!verifiedUserId || rec.userId !== verifiedUserId) return;
  await idbPut(STORES.MESSAGES, rec);
}

export async function clearAllMemoriesForUser(userId: string): Promise<void> {
  const items = await listMemories(userId);
  for (const item of items) {
    await idbDelete(STORES.MEMORIES, item.id);
  }
}

export async function retrieveRelevantMemories(userId: string, query = "", limit = 100): Promise<MemoryItem[]> {
  const all = (await listMemories(userId)).filter((m) => m.approved);
  if (!query.trim()) return all.slice(0, limit);
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const scored = all.map((m) => {
    const hay = `${m.category} ${m.content}`.toLowerCase();
    let score = 0;
    for (const t of tokens) if (hay.includes(t)) score += 3;
    if (
      m.category === "user_profile" ||
      m.category === "projects_dev" ||
      m.category === "creator_goals" ||
      m.category === "communication_prefs"
    ) {
      score += 1;
    }
    return { m, score };
  });
  return scored
    .sort((a, b) => b.score - a.score || b.m.updatedAt - a.m.updatedAt)
    .slice(0, limit)
    .map((x) => x.m);
}

/* ---------- Projects (strictly isolated by userId) ---------- */

export async function listProjects(userId: string): Promise<ProjectItem[]> {
  if (!userId) return [];
  const items = await idbGetAllByIndex<ProjectItem>(STORES.PROJECTS, "by_user", userId);
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(project: ProjectItem): Promise<ProjectItem> {
  const clean: ProjectItem = {
    ...project,
    name: project.name.trim().slice(0, 100),
    description: project.description.trim().slice(0, 500),
    currentStage: project.currentStage.trim().slice(0, 140),
    nextStep: project.nextStep.trim().slice(0, 200),
    progress: Math.max(0, Math.min(100, Math.round(project.progress))),
    updatedAt: Date.now(),
  };
  await idbPut(STORES.PROJECTS, clean);
  return clean;
}

export async function deleteProject(id: string): Promise<void> {
  await idbDelete(STORES.PROJECTS, id);
}

/* ---------- Conversations & Complete Automatic Message History ---------- */

export async function listConversations(userId: string): Promise<ConversationRecord[]> {
  if (!userId) return [];
  const items = await idbGetAllByIndex<ConversationRecord>(STORES.CONVERSATIONS, "by_user", userId);
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveConversation(conv: ConversationRecord): Promise<ConversationRecord> {
  try {
    await idbPut(STORES.CONVERSATIONS, conv);
  } catch (err) {
    await queueRetry(STORES.CONVERSATIONS, conv, conv.id);
    throw err;
  }
  return conv;
}

export async function listMessages(conversationId: string): Promise<ConversationMessage[]> {
  if (!conversationId) return [];
  const items = await idbGetAllByIndex<ConversationMessage>(
    STORES.MESSAGES,
    "by_conversation",
    conversationId,
  );
  return items.sort((a, b) => a.sequence - b.sequence || a.timestamp - b.timestamp);
}

export async function saveMessage(msg: ConversationMessage): Promise<ConversationMessage> {
  try {
    await idbPut(STORES.MESSAGES, msg);
  } catch (err) {
    await queueRetry(STORES.MESSAGES, msg, msg.id);
    throw err;
  }
  return msg;
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const msgs = await listMessages(conversationId);
  for (const m of msgs) await idbDelete(STORES.MESSAGES, m.id);
  await idbDelete(STORES.CONVERSATIONS, conversationId);
}

export async function clearAllConversationsForUser(userId: string): Promise<void> {
  const convs = await listConversations(userId);
  for (const c of convs) {
    await deleteConversation(c.id);
  }
}

export async function searchUserHistory(
  userId: string,
  query: string,
  timeframe: HistoryTimeframe = "all",
): Promise<{
  timeframe: HistoryTimeframe;
  dateRangeLabel: string;
  conversations: Array<{ id: string; title: string; dateKey: string; summary: string; snippet: string }>;
  memories: Array<{ category: string; content: string }>;
  projects: Array<{ name: string; status: string; progress: number; currentStage: string }>;
}> {
  const q = query.trim().toLowerCase();
  const range = computeHistoryDateRange(timeframe);
  const [convs, allMsgs, mems, projs] = await Promise.all([
    listConversations(userId),
    idbGetAllByIndex<ConversationMessage>(STORES.MESSAGES, "by_user", userId),
    listMemories(userId),
    listProjects(userId),
  ]);

  const msgByConv = new Map<string, ConversationMessage[]>();
  for (const m of allMsgs) {
    const arr = msgByConv.get(m.conversationId) || [];
    arr.push(m);
    msgByConv.set(m.conversationId, arr);
  }

  const terms = q.split(/\s+/).filter((t) => t.length >= 2);
  const matchedConvs: Array<{
    score: number;
    updatedAt: number;
    id: string;
    title: string;
    dateKey: string;
    summary: string;
    snippet: string;
  }> = [];

  for (const c of convs) {
    if (range.startKey && c.dateKey < range.startKey) continue;
    if (range.endKey && c.dateKey > range.endKey) continue;
    const msgs = msgByConv.get(c.id) || [];
    const hitMsg = msgs.find((m) =>
      terms.length > 0 ? terms.some((t) => m.text.toLowerCase().includes(t)) : true,
    );
    const haystack = `${c.title} ${c.summary} ${msgs.map((m) => m.text).join(" ")}`.toLowerCase();
    const score = terms.reduce((acc, t) => acc + (haystack.includes(t) ? 1 : 0), 0);
    if (terms.length === 0 || score > 0) {
      matchedConvs.push({
        score,
        updatedAt: c.updatedAt,
        id: c.id,
        title: c.title,
        dateKey: c.dateKey,
        summary: c.summary,
        snippet: hitMsg ? hitMsg.text.slice(0, 180) : c.summary.slice(0, 180),
      });
    }
  }

  const matchedMems = mems
    .filter((m) => m.approved)
    .filter((m) => (terms.length === 0 ? true : terms.some((t) => m.content.toLowerCase().includes(t))))
    .slice(0, 10)
    .map((m) => ({ category: m.category, content: m.content }));

  const matchedProjects = projs
    .filter((p) => (terms.length === 0 ? true : terms.some((t) => `${p.name} ${p.description} ${p.currentStage}`.toLowerCase().includes(t))))
    .slice(0, 5)
    .map((p) => ({ name: p.name, status: p.status, progress: p.progress, currentStage: p.currentStage }));

  return {
    timeframe,
    dateRangeLabel: range.labelHi,
    conversations: matchedConvs
      .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
      .slice(0, 8)
      .map(({ id, title, dateKey, summary, snippet }) => ({ id, title, dateKey, summary, snippet })),
    memories: matchedMems,
    projects: matchedProjects,
  };
}

/* ---------- Reminders, Notes & Tasks ---------- */

export async function listReminders(userId: string): Promise<ReminderItem[]> {
  if (!userId) return [];
  const items = await idbGetAllByIndex<ReminderItem>(STORES.REMINDERS, "by_user", userId);
  return items.sort((a, b) => Number(a.done) - Number(b.done) || b.updatedAt - a.updatedAt);
}

export async function saveReminder(item: ReminderItem): Promise<ReminderItem> {
  const updated = { ...item, updatedAt: Date.now() };
  await idbPut(STORES.REMINDERS, updated);
  return updated;
}

export async function deleteReminder(id: string): Promise<void> {
  await idbDelete(STORES.REMINDERS, id);
}

/* ---------- Export History ---------- */

export async function buildHistoryExport(
  userId: string,
  displayName: string,
  format: "json" | "markdown",
): Promise<{ filename: string; mimeType: string; content: string }> {
  const [convs, memories, reminders, projects] = await Promise.all([
    listConversations(userId),
    listMemories(userId),
    listReminders(userId),
    listProjects(userId),
  ]);
  const fullConversations = await Promise.all(
    convs.map(async (c) => ({
      ...c,
      messages: await listMessages(c.id),
    })),
  );

  const safeSlug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "user";
  const dateStamp = todayDateKey();

  if (format === "json") {
    return {
      filename: `zoya-ai-history-${safeSlug}-${dateStamp}.json`,
      mimeType: "application/json",
      content: JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          app: "ZOYA AI",
          creator: CREATOR_NAME,
          profileName: displayName,
          memories,
          projects,
          reminders,
          conversations: fullConversations,
        },
        null,
        2,
      ),
    };
  }

  const lines: string[] = [
    `# ZOYA AI — Exported History (${displayName})`,
    `Exported on ${new Date().toLocaleString()}`,
    "",
    "## Saved Long-Term Memories",
  ];
  if (memories.length === 0) {
    lines.push("_No saved memories yet._");
  } else {
    for (const m of memories) {
      lines.push(`- **${m.category}**: ${m.content}`);
    }
  }
  lines.push("", "## Projects");
  for (const p of projects) {
    lines.push(`- **${p.name}** (${p.status}, ${p.progress}%) — ${p.currentStage}`);
  }
  lines.push("", "## Conversation History");
  for (const c of fullConversations) {
    lines.push("", `### ${c.title} (${c.dateKey})`);
    if (c.summary) lines.push(`> ${c.summary}`, "");
    for (const m of c.messages) {
      const time = new Date(m.timestamp).toLocaleTimeString();
      const speaker = m.role === "user" ? displayName : m.role === "assistant" ? "Zoya" : `Tool (${m.toolName || ""})`;
      lines.push(`- **[${time}] ${speaker}:** ${m.text}`);
    }
  }

  return {
    filename: `zoya-ai-history-${safeSlug}-${dateStamp}.md`,
    mimeType: "text/markdown",
    content: lines.join("\n"),
  };
}

/* ---------- Social Media Drafts & Activity Logs (strictly isolated by userId) ---------- */

export async function listSocialDrafts(userId: string): Promise<SocialContentDraft[]> {
  if (!userId) return [];
  const items = await idbGetAllByIndex<SocialContentDraft>(STORES.SOCIAL_DRAFTS, "by_user", userId);
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveSocialDraft(draft: SocialContentDraft): Promise<SocialContentDraft> {
  const clean: SocialContentDraft = {
    ...draft,
    title: draft.title.trim().slice(0, 120),
    description: draft.description.trim().slice(0, 4900),
    caption: draft.caption.trim().slice(0, 2200),
    updatedAt: Date.now(),
  };
  await idbPut(STORES.SOCIAL_DRAFTS, clean);
  return clean;
}

export async function deleteSocialDraft(id: string): Promise<void> {
  await idbDelete(STORES.SOCIAL_DRAFTS, id);
}

export async function listSocialLogs(userId: string): Promise<SocialActivityLog[]> {
  if (!userId) return [];
  const items = await idbGetAllByIndex<SocialActivityLog>(STORES.SOCIAL_LOGS, "by_user", userId);
  return items.sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
}

export async function addSocialLog(params: {
  userId: string;
  platform: SocialActivityLog["platform"];
  channelName: string;
  action: string;
  status: SocialActivityLog["status"];
}): Promise<SocialActivityLog> {
  const entry: SocialActivityLog = {
    id: createId("slog"),
    userId: params.userId,
    platform: params.platform,
    channelName: params.channelName.slice(0, 80),
    action: params.action.slice(0, 300),
    status: params.status,
    createdAt: Date.now(),
  };
  await idbPut(STORES.SOCIAL_LOGS, entry);
  return entry;
}

/* ---------- On-Device Visual Memory / Face Profiles (consent-gated & isolated by ownerUserId) ---------- */

export async function listFaceProfiles(ownerUserId: string): Promise<FaceProfile[]> {
  if (!ownerUserId) return [];
  const items = await idbGetAllByIndex<FaceProfile>(STORES.FACE_PROFILES, "by_owner", ownerUserId);
  return items.sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || b.updatedAt - a.updatedAt);
}

export async function saveFaceProfile(profile: FaceProfile): Promise<FaceProfile> {
  if (!profile.consentGiven) {
    throw new Error("बिना स्पष्ट सहमति के किसी का फेस प्रोफ़ाइल सेव नहीं किया जा सकता।");
  }
  const cleanName = profile.personName.trim().slice(0, 60);
  if (!cleanName) {
    throw new Error("कृपया व्यक्ति का नाम लिखें।");
  }
  const descriptors = profile.descriptors
    .filter((d) => Array.isArray(d) && d.length === 128 && d.every((n) => Number.isFinite(n)))
    .slice(-5); // Cap at 5 diverse samples per person for accuracy & compact storage
  if (descriptors.length === 0) {
    throw new Error("मान्य चेहरा डेटा उपलब्ध नहीं है। कृपया स्पष्ट रोशनी में दोबारा प्रयास करें।");
  }
  const clean: FaceProfile = {
    ...profile,
    personName: cleanName,
    nickname: profile.nickname?.trim().slice(0, 40) || undefined,
    notes: profile.notes?.trim().slice(0, 240) || undefined,
    descriptors,
    sampleCount: descriptors.length,
    updatedAt: Date.now(),
  };
  await idbPut(STORES.FACE_PROFILES, clean);
  return clean;
}

export async function touchFaceProfileLastSeen(profileId: string): Promise<void> {
  const existing = await idbGet<FaceProfile>(STORES.FACE_PROFILES, profileId);
  if (!existing) return;
  const now = Date.now();
  // Avoid hammering IndexedDB if updated recently
  if (existing.lastSeenAt && now - existing.lastSeenAt < 30_000) return;
  await idbPut(STORES.FACE_PROFILES, { ...existing, lastSeenAt: now });
}

export async function deleteFaceProfile(id: string): Promise<void> {
  await idbDelete(STORES.FACE_PROFILES, id);
}

export async function clearAllFaceProfilesForUser(ownerUserId: string): Promise<void> {
  const items = await listFaceProfiles(ownerUserId);
  for (const item of items) {
    await idbDelete(STORES.FACE_PROFILES, item.id);
  }
}

/* ---------- On-Device Voice Profiles (consent-gated & isolated by ownerUserId) ---------- */

export async function listVoiceProfiles(ownerUserId: string): Promise<VoiceProfile[]> {
  if (!ownerUserId) return [];
  try {
    const items = await idbGetAllByIndex<VoiceProfile>(STORES.VOICE_PROFILES, "by_owner", ownerUserId);
    return items.sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function saveVoiceProfile(profile: VoiceProfile): Promise<VoiceProfile> {
  if (!profile.consentGiven) {
    throw new Error("बिना स्पष्ट सहमति के किसी का वॉइस प्रोफ़ाइल सेव नहीं किया जा सकता।");
  }
  const cleanName = profile.personName.trim().slice(0, 60);
  if (!cleanName) {
    throw new Error("कृपया व्यक्ति का नाम लिखें।");
  }
  const embeddings = profile.embeddings
    .filter((e) => Array.isArray(e) && e.length === 20 && e.every((n) => Number.isFinite(n)))
    .slice(-5);
  if (embeddings.length === 0) {
    throw new Error("मान्य आवाज़ डेटा उपलब्ध नहीं है। कृपया स्पष्ट और शांत जगह पर दोबारा रिकॉर्ड करें।");
  }
  const clean: VoiceProfile = {
    ...profile,
    personName: cleanName,
    nickname: profile.nickname?.trim().slice(0, 40) || undefined,
    notes: profile.notes?.trim().slice(0, 240) || undefined,
    embeddings,
    sampleCount: embeddings.length,
    meanF0Hz: Number.isFinite(profile.meanF0Hz) ? Math.round(profile.meanF0Hz * 10) / 10 : 0,
    updatedAt: Date.now(),
  };
  await idbPut(STORES.VOICE_PROFILES, clean);
  return clean;
}

export async function touchVoiceProfileLastSeen(profileId: string): Promise<void> {
  const existing = await idbGet<VoiceProfile>(STORES.VOICE_PROFILES, profileId);
  if (!existing) return;
  const now = Date.now();
  if (existing.lastSeenAt && now - existing.lastSeenAt < 30_000) return;
  await idbPut(STORES.VOICE_PROFILES, { ...existing, lastSeenAt: now });
}

export async function deleteVoiceProfile(id: string): Promise<void> {
  await idbDelete(STORES.VOICE_PROFILES, id);
}

export async function clearAllVoiceProfilesForUser(ownerUserId: string): Promise<void> {
  const items = await listVoiceProfiles(ownerUserId);
  for (const item of items) {
    await idbDelete(STORES.VOICE_PROFILES, item.id);
  }
}

/* ---------- On-Device Recognition History (Face / Voice / Combined) ---------- */

export async function addRecognitionHistory(input: {
  userId: string;
  modality: RecognitionHistoryEntry["modality"];
  status: string;
  personName?: string;
  detail: string;
  confidence?: number;
}): Promise<RecognitionHistoryEntry> {
  const entry: RecognitionHistoryEntry = {
    id: createId("rec"),
    userId: input.userId,
    modality: input.modality,
    status: input.status.slice(0, 40),
    personName: input.personName?.trim().slice(0, 60) || undefined,
    detail: input.detail.trim().slice(0, 220),
    confidence: typeof input.confidence === "number" ? Math.round(input.confidence) : undefined,
    timestamp: Date.now(),
  };
  await idbPut(STORES.RECOGNITION_HISTORY, entry).catch(() => {});
  return entry;
}

export async function listRecognitionHistory(userId: string): Promise<RecognitionHistoryEntry[]> {
  try {
    const items = await idbGetAllByIndex<RecognitionHistoryEntry>(
      STORES.RECOGNITION_HISTORY,
      "by_user",
      userId,
    );
    return items.sort((a, b) => b.timestamp - a.timestamp).slice(0, 80);
  } catch {
    return [];
  }
}

export async function clearRecognitionHistory(userId: string): Promise<void> {
  const items = await listRecognitionHistory(userId);
  for (const item of items) {
    await idbDelete(STORES.RECOGNITION_HISTORY, item.id);
  }
}

/* ---------- On-Device Contacts & Call History ---------- */

export async function listContacts(userId: string): Promise<ContactEntry[]> {
  try {
    const items = await idbGetAllByIndex<ContactEntry>(STORES.CONTACTS, "by_user", userId);
    return items.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function saveContact(input: {
  id?: string;
  userId: string;
  name: string;
  relationship?: string;
  phone: string;
  source?: "manual" | "device_picker";
}): Promise<ContactEntry> {
  const cleanName = input.name.trim().slice(0, 60);
  if (!cleanName) {
    throw new Error("कृपया कॉन्टैक्ट का नाम लिखें।");
  }
  const cleanPhone = sanitizePhoneNumber(input.phone);
  if (!cleanPhone) {
    throw new Error("कृपया सही मोबाइल नंबर दर्ज करें (3 से 15 अंक)।");
  }
  const now = Date.now();
  const entry: ContactEntry = {
    id: input.id || createId("cnt"),
    userId: input.userId,
    name: cleanName,
    relationship: input.relationship?.trim().slice(0, 40) || undefined,
    phone: cleanPhone,
    source: input.source || "manual",
    createdAt: now,
    updatedAt: now,
  };
  await idbPut(STORES.CONTACTS, entry);
  return entry;
}

export async function deleteContact(id: string): Promise<void> {
  await idbDelete(STORES.CONTACTS, id);
}

export async function findMatchingContacts(userId: string, query: string): Promise<ContactEntry[]> {
  const all = await listContacts(userId);
  return matchContactsByQuery(all, query);
}

export async function listCallLogs(userId: string): Promise<CallLogEntry[]> {
  try {
    const items = await idbGetAllByIndex<CallLogEntry>(STORES.CALL_LOGS, "by_user", userId);
    return items.sort((a, b) => b.timestamp - a.timestamp).slice(0, 50);
  } catch {
    return [];
  }
}

export async function addCallLog(input: {
  userId: string;
  contactName: string;
  phone: string;
  status: "dialer_opened" | "cancelled";
  source: "voice" | "manual";
}): Promise<CallLogEntry> {
  const cleanPhone = sanitizePhoneNumber(input.phone) || input.phone.slice(0, 20);
  const entry: CallLogEntry = {
    id: createId("call"),
    userId: input.userId,
    contactName: (input.contactName || cleanPhone).trim().slice(0, 60),
    phone: cleanPhone,
    status: input.status,
    source: input.source,
    timestamp: Date.now(),
  };
  await idbPut(STORES.CALL_LOGS, entry);
  return entry;
}

export async function clearCallLogs(userId: string): Promise<void> {
  const items = await listCallLogs(userId);
  for (const item of items) {
    await idbDelete(STORES.CALL_LOGS, item.id);
  }
}

/* ---------- Live Calendar Events & Timers / Alarms ---------- */

export async function listCalendarEvents(userId: string): Promise<CalendarEventItem[]> {
  try {
    const items = await idbGetAllByIndex<CalendarEventItem>(STORES.CALENDAR_EVENTS, "by_user", userId);
    return items.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || (a.timeText || "").localeCompare(b.timeText || ""));
  } catch {
    return [];
  }
}

export async function saveCalendarEvent(input: {
  id?: string;
  userId: string;
  title: string;
  dateKey: string;
  timeText?: string;
  category?: CalendarEventItem["category"];
  notes?: string;
}): Promise<CalendarEventItem> {
  const cleanTitle = input.title.trim().slice(0, 120);
  if (!cleanTitle) throw new Error("कृपया इवेंट का नाम लिखें।");
  const now = Date.now();
  const entry: CalendarEventItem = {
    id: input.id || createId("evt"),
    userId: input.userId,
    title: cleanTitle,
    dateKey: input.dateKey,
    timeText: input.timeText?.trim().slice(0, 10) || undefined,
    category: input.category || "event",
    notes: input.notes?.trim().slice(0, 240) || undefined,
    createdAt: now,
    updatedAt: now,
  };
  await idbPut(STORES.CALENDAR_EVENTS, entry);
  return entry;
}

export async function deleteCalendarEvent(id: string): Promise<void> {
  await idbDelete(STORES.CALENDAR_EVENTS, id);
}

export async function listTimers(userId: string): Promise<TimerAlarmItem[]> {
  try {
    const items = await idbGetAllByIndex<TimerAlarmItem>(STORES.TIMERS, "by_user", userId);
    return items.sort((a, b) => a.targetAt - b.targetAt);
  } catch {
    return [];
  }
}

export async function saveTimer(item: TimerAlarmItem): Promise<TimerAlarmItem> {
  await idbPut(STORES.TIMERS, item);
  return item;
}

export async function deleteTimer(id: string): Promise<void> {
  await idbDelete(STORES.TIMERS, id);
}

/* ---------- Sensitive Action Audit Logs & Per-User Safe Export ---------- */

export async function addAuditLog(input: {
  userId: string;
  action: string;
  detail: string;
  status: AuditLogEntry["status"];
}): Promise<AuditLogEntry> {
  const entry: AuditLogEntry = {
    id: createId("aud"),
    userId: input.userId,
    action: input.action.trim().slice(0, 60),
    detail: input.detail.trim().slice(0, 200),
    status: input.status,
    timestamp: Date.now(),
  };
  await idbPut(STORES.AUDIT_LOGS, entry).catch(() => {});
  return entry;
}

export async function listAuditLogs(userId: string): Promise<AuditLogEntry[]> {
  try {
    const items = await idbGetAllByIndex<AuditLogEntry>(STORES.AUDIT_LOGS, "by_user", userId);
    return items.sort((a, b) => b.timestamp - a.timestamp).slice(0, 60);
  } catch {
    return [];
  }
}

export async function clearAuditLogs(userId: string): Promise<void> {
  const items = await listAuditLogs(userId);
  for (const item of items) {
    await idbDelete(STORES.AUDIT_LOGS, item.id);
  }
}

export async function exportUserDataBundle(userId: string): Promise<Record<string, unknown>> {
  const [
    memories,
    conversations,
    messages,
    reminders,
    projects,
    events,
    contacts,
    callLogs,
    faces,
    voices,
    recognitionHistory,
    auditLogs,
  ] = await Promise.all([
    listMemories(userId),
    listConversations(userId),
    idbGetAllByIndex<ConversationMessage>(STORES.MESSAGES, "by_user", userId).catch(() => []),
    listReminders(userId),
    listProjects(userId),
    listCalendarEvents(userId),
    listContacts(userId),
    listCallLogs(userId),
    listFaceProfiles(userId),
    listVoiceProfiles(userId),
    listRecognitionHistory(userId),
    listAuditLogs(userId),
  ]);

  return {
    app: "ZOYA AI",
    exportedAt: new Date().toISOString(),
    userId,
    memories,
    conversations,
    messages,
    reminders,
    projects,
    calendarEvents: events,
    contacts,
    callLogs,
    // Security: export metadata ONLY, never raw biometric 128-d face or 20-d voice embeddings
    consentedFaceProfiles: faces.map((f) => ({
      id: f.id,
      personName: f.personName,
      relationship: f.relationship,
      isOwner: f.isOwner,
      sampleCount: f.sampleCount,
      consentTimestamp: f.consentTimestamp,
      lastSeenAt: f.lastSeenAt,
    })),
    consentedVoiceProfiles: voices.map((v) => ({
      id: v.id,
      personName: v.personName,
      relationship: v.relationship,
      isOwner: v.isOwner,
      sampleCount: v.sampleCount,
      meanF0Hz: v.meanF0Hz,
      consentTimestamp: v.consentTimestamp,
      lastSeenAt: v.lastSeenAt,
    })),
    recognitionHistory,
    auditLogs,
  };
}
