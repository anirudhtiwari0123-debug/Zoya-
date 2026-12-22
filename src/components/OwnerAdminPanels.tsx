import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Crown,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  fetchAdminSecurityOverview,
  fetchAdminUsers,
  revokeAllGuestSessions,
  updateAdminUserStatus,
  type AdminUserSummary,
  type SecurityOverviewResponse,
} from "../services/authClient";

export function UserManagementPanel() {
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "यूज़र्स की सूची लोड नहीं हो सकी।");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleAction = async (userId: string, action: "disable" | "enable" | "revoke_sessions") => {
    setBusyId(userId);
    setError(null);
    try {
      await updateAdminUserStatus(userId, action);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "कार्रवाई विफल रही।");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm sm:text-base">
            <Users className="h-5 w-5 shrink-0" />
            <span>User Management (Owner Only)</span>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            यहाँ केवल अकाउंट मेटाडेटा दिखता है — किसी Guest का निजी चैट या मेमोरी टेक्स्ट यहाँ नहीं खुलता।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10 transition shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          रिफ्रेश
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-100">
          {error}
        </div>
      )}

      {loading && users.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center text-xs text-slate-400">
          अकाउंट लोड हो रहे हैं...
        </div>
      ) : (
        <div className="space-y-2.5">
          {users.map((u) => (
            <div
              key={u.id}
              className="rounded-2xl border border-white/10 bg-[#0f1629]/80 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-white truncate">{u.displayName}</span>
                  {u.role === "owner" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      <Crown className="h-3 w-3" /> Owner
                    </span>
                  ) : (
                    <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-200">
                      Guest
                    </span>
                  )}
                  {u.disabled && (
                    <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200">
                      बंद
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400 truncate">{u.email}</div>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                  <span>ID: {u.id.slice(0, 18)}</span>
                  <span>मेमोरी: {u.memoryCount}</span>
                  <span>चैट: {u.conversationCount}</span>
                </div>
              </div>

              {u.role !== "owner" && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => void handleAction(u.id, "revoke_sessions")}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    सेशन रद्द
                  </button>
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => void handleAction(u.id, u.disabled ? "enable" : "disable")}
                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
                      u.disabled
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                        : "border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                    }`}
                  >
                    {u.disabled ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> चालू करें
                      </>
                    ) : (
                      <>
                        <Ban className="h-3.5 w-3.5" /> बंद करें
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SecuritySettingsPanel() {
  const [data, setData] = useState<SecurityOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminSecurityOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "सुरक्षा जानकारी लोड नहीं हो सकी।");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRevokeAll = async () => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await revokeAllGuestSessions();
      setMessage(`${res.affectedUsers} Guest अकाउंट्स के सभी सक्रिय सेशन रद्द कर दिए गए।`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "सेशन रद्द नहीं हो सके।");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-200 font-semibold text-sm sm:text-base">
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <span>Security Settings & Audit Log (Owner Only)</span>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            अवैध पहुँच प्रयास, गलत पासवर्ड लॉगिन, और Guest सेशन नियंत्रण।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleRevokeAll()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-100 hover:bg-rose-500/25 transition disabled:opacity-50 shrink-0"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          सभी Guest लॉगआउट करें
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 p-3 text-xs text-emerald-100">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-100">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="कुल अकाउंट" value={data.totalUsers} />
          <StatCard label="Guest अकाउंट" value={data.guestUsers} />
          <StatCard label="बंद अकाउंट" value={data.disabledUsers} />
          <StatCard label="रोके गए प्रयास" value={data.blockedAttempts} accent="rose" />
        </div>
      )}

      <div className="rounded-2xl border border-white/10 bg-[#0f1629]/80 p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs sm:text-sm font-semibold text-white">ताज़ा सुरक्षा लॉग</h3>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="text-xs text-cyan-300 hover:underline flex items-center gap-1"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> रिफ्रेश
          </button>
        </div>

        {!data || data.logs.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">अभी कोई सुरक्षा घटना दर्ज नहीं हुई।</p>
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {data.logs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        log.status === "blocked"
                          ? "bg-rose-500/20 text-rose-200 border border-rose-400/30"
                          : log.status === "ok"
                          ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                          : "bg-sky-500/20 text-sky-200 border border-sky-400/30"
                      }`}
                    >
                      {log.event}
                    </span>
                    {log.email && <span className="text-slate-400 truncate">{log.email}</span>}
                  </div>
                  <p className="text-slate-200 mt-1">{log.detail}</p>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {new Date(log.timestamp).toLocaleString("hi-IN")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, accent }: { label: string; value: number; accent?: "rose" }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0f1629]/80 p-3.5 text-center">
      <div className={`text-xl sm:text-2xl font-bold ${accent === "rose" ? "text-rose-300" : "text-white"}`}>
        {value}
      </div>
      <div className="text-[11px] text-slate-400 mt-0.5">{label}</div>
    </div>
  );
}
