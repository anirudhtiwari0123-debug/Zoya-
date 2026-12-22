import type { SafeAuthUser } from "./authTypes";

export type { SafeAuthUser };

export interface AuthStatusResponse {
  ownerConfigured: boolean;
  canClaimOwner: boolean;
  ownerEmailLocked?: boolean;
  googleConfigured: boolean;
  phoneOtpConfigured: boolean;
  sessionTtlHours: number;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: number;
  user: SafeAuthUser;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  displayName: string;
  role: "owner" | "guest";
  disabled: boolean;
  createdAt: number;
  lastLoginAt?: number;
  memoryCount: number;
  conversationCount: number;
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

export interface SecurityOverviewResponse {
  totalUsers: number;
  guestUsers: number;
  disabledUsers: number;
  blockedAttempts: number;
  logs: SecurityAuditEntry[];
}

// Bearer token is stored strictly in JS memory (NEVER localStorage or sessionStorage)
let inMemoryToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (inMemoryToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${inMemoryToken}`);
  }
  const resp = await fetch(input, {
    ...init,
    headers,
    credentials: init.credentials || "include",
  });
  if (resp.status === 401 && inMemoryToken) {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    if (!urlStr.includes("/api/auth/login") && !urlStr.includes("/api/auth/change-password")) {
      inMemoryToken = null;
      onUnauthorizedHandler?.();
    }
  }
  return resp;
}

async function parseJsonOrThrow<T>(resp: Response): Promise<T> {
  const data = (await resp.json().catch(() => ({}))) as { error?: string; code?: string } & T;
  if (!resp.ok) {
    const err = new Error(data.error || `Request failed (${resp.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = resp.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const resp = await fetch("/api/auth/status", { cache: "no-store" });
  return parseJsonOrThrow<AuthStatusResponse>(resp);
}

export async function restoreAuthenticatedSession(): Promise<{ user: SafeAuthUser; token?: string } | null> {
  try {
    const resp = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
    if (!resp.ok) {
      setAuthToken(null);
      return null;
    }
    const data = (await resp.json()) as { user?: SafeAuthUser; token?: string };
    if (!data?.user) {
      setAuthToken(null);
      return null;
    }
    if (data.token) setAuthToken(data.token);
    return { user: data.user, token: data.token };
  } catch {
    return null;
  }
}

export async function loginWithEmail(email: string, password: string): Promise<AuthSessionResponse> {
  const resp = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await parseJsonOrThrow<AuthSessionResponse>(resp);
  setAuthToken(data.token);
  return data;
}

export async function registerGuestAccount(params: {
  displayName: string;
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const resp = await fetch("/api/auth/register", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<AuthSessionResponse>(resp);
  setAuthToken(data.token);
  return data;
}

export async function claimOwnerAccount(params: {
  displayName: string;
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const resp = await fetch("/api/auth/owner/claim", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<AuthSessionResponse>(resp);
  setAuthToken(data.token);
  return data;
}

export async function requestGoogleLoginStart(): Promise<void> {
  const resp = await fetch("/api/auth/google/start", { method: "POST", credentials: "include" });
  await parseJsonOrThrow(resp);
}

export async function requestMobileOtp(phone: string): Promise<void> {
  const resp = await fetch("/api/auth/mobile/send-otp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  });
  await parseJsonOrThrow(resp);
}

export async function logoutServerSession(): Promise<void> {
  try {
    await authFetch("/api/auth/logout", { method: "POST" });
  } catch {
    // Clear local session regardless of network errors
  } finally {
    setAuthToken(null);
  }
}

export async function changeAccountPassword(currentPassword: string, newPassword: string): Promise<void> {
  const resp = await authFetch("/api/auth/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; token?: string }>(resp);
  if (data.token) setAuthToken(data.token);
}

export async function syncMemoryToServer(input: {
  id: string;
  category: string;
  content: string;
  sensitivity?: "normal" | "sensitive";
  approved?: boolean;
  source?: "auto" | "voice_tool" | "manual";
  sourceConversationId?: string;
}): Promise<void> {
  if (!inMemoryToken) return;
  try {
    await authFetch("/api/user/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    // Local IndexedDB copy stays intact
  }
}

export async function deleteMemoryOnServer(id: string): Promise<void> {
  if (!inMemoryToken) return;
  try {
    await authFetch(`/api/user/memories/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch {
    // Ignore transient failure
  }
}

export interface ServerMemoryRecord {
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

export interface ServerConversationRecord {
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

export interface ServerMessageRecord {
  id: string;
  conversationId: string;
  userId: string;
  role: "user" | "assistant" | "tool";
  text: string;
  sequence: number;
  timestamp: number;
}

export async function fetchServerMemories(): Promise<ServerMemoryRecord[]> {
  if (!inMemoryToken) return [];
  try {
    const resp = await authFetch("/api/user/memories");
    if (!resp.ok) return [];
    const data = (await resp.json()) as { memories?: ServerMemoryRecord[] };
    return Array.isArray(data.memories) ? data.memories : [];
  } catch {
    return [];
  }
}

export async function syncConversationToServer(input: Omit<ServerConversationRecord, "userId">): Promise<void> {
  if (!inMemoryToken) return;
  try {
    await authFetch("/api/user/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    // Local copy stays intact
  }
}

export async function syncMessageToServer(
  conversationId: string,
  input: { id: string; role: "user" | "assistant" | "tool"; text: string; sequence: number; timestamp: number },
): Promise<void> {
  if (!inMemoryToken) return;
  try {
    await authFetch(`/api/user/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    // Local copy stays intact
  }
}

export async function deleteConversationOnServer(id: string): Promise<void> {
  if (!inMemoryToken) return;
  try {
    await authFetch(`/api/user/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch {
    // Ignore transient failure
  }
}

export async function fetchServerConversations(): Promise<ServerConversationRecord[]> {
  if (!inMemoryToken) return [];
  try {
    const resp = await authFetch("/api/user/conversations");
    if (!resp.ok) return [];
    const data = (await resp.json()) as { conversations?: ServerConversationRecord[] };
    return Array.isArray(data.conversations) ? data.conversations : [];
  } catch {
    return [];
  }
}

export async function fetchServerMessages(conversationId: string): Promise<ServerMessageRecord[]> {
  if (!inMemoryToken) return [];
  try {
    const resp = await authFetch(`/api/user/conversations/${encodeURIComponent(conversationId)}/messages`);
    if (!resp.ok) return [];
    const data = (await resp.json()) as { messages?: ServerMessageRecord[] };
    return Array.isArray(data.messages) ? data.messages : [];
  } catch {
    return [];
  }
}

export async function fetchAdminUsers(): Promise<AdminUserSummary[]> {
  const resp = await authFetch("/api/admin/users");
  const data = await parseJsonOrThrow<{ users: AdminUserSummary[] }>(resp);
  return data.users || [];
}

export async function updateAdminUserStatus(
  userId: string,
  action: "disable" | "enable" | "revoke_sessions",
): Promise<void> {
  const resp = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
  await parseJsonOrThrow(resp);
}

export async function fetchAdminSecurityOverview(): Promise<SecurityOverviewResponse> {
  const resp = await authFetch("/api/admin/security");
  return parseJsonOrThrow<SecurityOverviewResponse>(resp);
}

export async function revokeAllGuestSessions(): Promise<{ affectedUsers: number }> {
  const resp = await authFetch("/api/admin/security/revoke-all", { method: "POST" });
  return parseJsonOrThrow<{ affectedUsers: number }>(resp);
}
