import { useEffect, useState } from "react";
import { authFetch } from "../services/authClient";
import {
  Activity,
  AlarmClock,
  BatteryCharging,
  Bell,
  BellOff,
  Bluetooth,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Flashlight,
  FlashlightOff,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Info,
  Languages,
  MapPin,
  MessageCircle,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Signal,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  Wifi,
  WifiOff,
  AlertCircle,
  BookOpen,
} from "lucide-react";
import {
  addAuditLog,
  clearAuditLogs,
  createId,
  deleteCalendarEvent,
  deleteTimer,
  exportUserDataBundle,
  listAuditLogs,
  listCalendarEvents,
  listContacts,
  listTimers,
  saveCalendarEvent,
  saveTimer,
} from "../services/memoryStore";
import {
  readDeviceHealthSnapshot,
  requestNotificationPermission,
  resolveExternalAppAction,
  type ExternalAppTarget,
} from "../services/deviceControl";
import {
  buildMonthGrid,
  computeNextAlarmTimestamp,
  formatCountdown,
  formatIstDateLong,
  formatIstTime,
  INDIA_FESTIVAL_REFS,
  istDateKey,
} from "../services/timeAndCalendar";
import { formatPhoneDisplay, matchContactsByQuery, sanitizePhoneNumber } from "../services/phoneUtils";
import type {
  AuditLogEntry,
  AutomationMode,
  AutomationRunResult,
  CalendarEventItem,
  ContactEntry,
  DeviceHealthSnapshot,
  PendingWhatsAppMessage,
  TimerAlarmItem,
  UserProfile,
} from "../types/zoya";

interface AndroidControlPanelProps {
  activeProfile: UserProfile;
  dataRevision: number;
  torchOn: boolean;
  onToggleTorch: (next: boolean) => Promise<{ ok: boolean; active: boolean; note: string }>;
  onRunAutomation: (mode: AutomationMode) => Promise<AutomationRunResult>;
  lastAutomation: AutomationRunResult | null;
  onPrepareWhatsApp: (req: PendingWhatsAppMessage) => void;
  onDataChanged: () => void;
  onRunOfflineCommand: (text: string) => Promise<string>;
}

type HubTab = "actions" | "whatsapp" | "calendar" | "timers" | "health";

const MONTH_NAMES_HI = [
  "जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून",
  "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर",
];

const QUICK_APPS: ExternalAppTarget[] = [
  "chrome",
  "google_search",
  "youtube",
  "instagram",
  "whatsapp",
  "dialer",
  "maps",
];

const QUICK_APP_LABELS: Partial<Record<ExternalAppTarget, string>> = {
  chrome: "Chrome",
  google_search: "Google",
  youtube: "YouTube",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  dialer: "Dialer",
  maps: "Maps",
};

export function AndroidControlPanel({
  activeProfile,
  dataRevision,
  torchOn,
  onToggleTorch,
  onRunAutomation,
  lastAutomation,
  onPrepareWhatsApp,
  onDataChanged,
  onRunOfflineCommand,
}: AndroidControlPanelProps) {
  const [tab, setTab] = useState<HubTab>("actions");
  const [now, setNow] = useState(() => new Date());
  const [torchBusy, setTorchBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [offlineCmd, setOfflineCmd] = useState("");

  // WhatsApp composer & translation state
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [waTarget, setWaTarget] = useState("");
  const [waMessage, setWaMessage] = useState("");
  const [waLang, setWaLang] = useState<"hindi" | "english" | "awadhi" | "hinglish" | "bhojpuri">("english");
  const [waTranslating, setWaTranslating] = useState(false);

  // Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(() => istDateKey());
  const [evtTitle, setEvtTitle] = useState("");
  const [evtTime, setEvtTime] = useState("");
  const [evtCategory, setEvtCategory] = useState<CalendarEventItem["category"]>("event");

  // Timers / Alarms state
  const [timers, setTimers] = useState<TimerAlarmItem[]>([]);
  const [timerLabel, setTimerLabel] = useState("");
  const [timerMinutes, setTimerMinutes] = useState(15);
  const [alarmTime, setAlarmTime] = useState("06:30");

  // Health & Audit state
  const [health, setHealth] = useState<DeviceHealthSnapshot | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [exportBusy, setExportBusy] = useState(false);

  // Live 1-second IST clock & countdown tick
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const reloadAll = async () => {
    const [cList, eList, tList, aList] = await Promise.all([
      listContacts(activeProfile.id),
      listCalendarEvents(activeProfile.id),
      listTimers(activeProfile.id),
      listAuditLogs(activeProfile.id),
    ]);
    setContacts(cList);
    setEvents(eList);
    setTimers(tList);
    setAuditLogs(aList);
  };

  useEffect(() => {
    void reloadAll();
  }, [activeProfile.id, dataRevision]);

  const refreshHealth = async () => {
    setHealthLoading(true);
    try {
      const snap = await readDeviceHealthSnapshot();
      setHealth(snap);
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => {
    if (!health) {
      void refreshHealth();
    }
  }, [tab, health]);

  const handleExportData = async () => {
    setExportBusy(true);
    setFeedback(null);
    try {
      const bundle = await exportUserDataBundle(activeProfile.id);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `zoya-ai-data-${istDateKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await addAuditLog({
        userId: activeProfile.id,
        action: "data_export",
        detail: "JSON डेटा एक्सपोर्ट किया गया (चेहरा एम्बेडिंग बाहर रखे गए)",
        status: "allowed",
      });
      await reloadAll();
      setFeedback("आपका डेटा JSON फ़ाइल के रूप में डाउनलोड हो गया (बायोमेट्रिक फेस एम्बेडिंग सुरक्षित रखे गए)।");
    } catch {
      setFeedback("डेटा डाउनलोड करने में समस्या आई।");
    } finally {
      setExportBusy(false);
    }
  };

  const handleTorchClick = async () => {
    setTorchBusy(true);
    setFeedback(null);
    try {
      const res = await onToggleTorch(!torchOn);
      setFeedback(res.note);
    } finally {
      setTorchBusy(false);
    }
  };

  const handleWhatsAppPrepare = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanMsg = waMessage.trim();
    if (!cleanMsg) {
      setFeedback("कृपया पहले संदेश लिखें।");
      return;
    }
    const target = waTarget.trim();
    if (!target) {
      setFeedback("कृपया कॉन्टैक्ट का नाम या मोबाइल नंबर लिखें।");
      return;
    }

    const directPhone = sanitizePhoneNumber(target);
    if (directPhone && /^\+?[\d\s\-()]+$/.test(target)) {
      onPrepareWhatsApp({
        id: createId("wa"),
        query: target,
        message: cleanMsg,
        selected: { name: formatPhoneDisplay(directPhone), phone: directPhone },
        candidates: [{ name: formatPhoneDisplay(directPhone), phone: directPhone }],
        createdAt: Date.now(),
      });
      return;
    }

    const matches = matchContactsByQuery(contacts, target);
    if (matches.length === 0) {
      setFeedback(`"${target}" नाम से कोई सेव्ड कॉन्टैक्ट नहीं मिला। Calling टैब में नंबर जोड़ें या सीधे नंबर लिखें।`);
      return;
    }
    if (matches.length === 1) {
      const m = matches[0];
      onPrepareWhatsApp({
        id: createId("wa"),
        query: target,
        message: cleanMsg,
        selected: { id: m.id, name: m.name, relationship: m.relationship, phone: m.phone },
        candidates: [{ id: m.id, name: m.name, relationship: m.relationship, phone: m.phone }],
        createdAt: Date.now(),
      });
      return;
    }
    onPrepareWhatsApp({
      id: createId("wa"),
      query: target,
      message: cleanMsg,
      candidates: matches.slice(0, 6).map((m) => ({
        id: m.id,
        name: m.name,
        relationship: m.relationship,
        phone: m.phone,
      })),
      createdAt: Date.now(),
    });
  };

  const handleTranslateWaMessage = async () => {
    const cleanMsg = waMessage.trim();
    if (!cleanMsg) {
      setFeedback("अनुवाद के लिए पहले संदेश लिखें।");
      return;
    }
    setWaTranslating(true);
    setFeedback(null);
    try {
      const res = await authFetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanMsg, targetLanguage: waLang }),
      });
      const data = (await res.json()) as { translated?: string; error?: string };
      if (!res.ok || !data.translated) {
        throw new Error(data.error || "अनुवाद नहीं हो सका।");
      }
      setWaMessage(data.translated);
      setFeedback("संदेश सफलतापूर्वक अनुवादित हो गया — भेजने से पहले जांच लें।");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "अनुवाद विफल रहा।");
    } finally {
      setWaTranslating(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evtTitle.trim()) return;
    try {
      await saveCalendarEvent({
        userId: activeProfile.id,
        title: evtTitle,
        dateKey: selectedDate,
        timeText: evtTime || undefined,
        category: evtCategory,
      });
      setEvtTitle("");
      setEvtTime("");
      onDataChanged();
      await reloadAll();
      setFeedback("कैलेंडर इवेंट सुरक्षित रूप से सेव हो गया।");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "इवेंट सेव नहीं हो सका।");
    }
  };

  const handleStartTimer = async (mins: number, label?: string) => {
    const safeMins = Math.max(1, Math.min(720, Math.round(mins)));
    const item: TimerAlarmItem = {
      id: createId("tmr"),
      userId: activeProfile.id,
      kind: "timer",
      label: (label || timerLabel || `${safeMins} मिनट टाइमर`).trim().slice(0, 80),
      targetAt: Date.now() + safeMins * 60_000,
      durationSec: safeMins * 60,
      active: true,
      fired: false,
      createdAt: Date.now(),
    };
    await saveTimer(item);
    setTimerLabel("");
    onDataChanged();
    await reloadAll();
    setFeedback(`टाइमर चालू हो गया: ${item.label} (${safeMins} मिनट)।`);
  };

  const handleCreateAlarm = async () => {
    const targetAt = computeNextAlarmTimestamp(alarmTime);
    if (!targetAt) {
      setFeedback("सही समय चुनें (HH:mm)।");
      return;
    }
    const item: TimerAlarmItem = {
      id: createId("alm"),
      userId: activeProfile.id,
      kind: "alarm",
      label: (timerLabel || `अलार्म (${alarmTime})`).trim().slice(0, 80),
      targetAt,
      timeHHMM: alarmTime,
      active: true,
      fired: false,
      createdAt: Date.now(),
    };
    await saveTimer(item);
    setTimerLabel("");
    onDataChanged();
    await reloadAll();
    setFeedback(`अलार्म सेट हुआ: ${alarmTime} IST (ध्यान रहे: वेब ऐप बंद होने पर अलार्म नहीं बज सकता)।`);
  };

  const handleOfflineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offlineCmd.trim()) return;
    const reply = await onRunOfflineCommand(offlineCmd.trim());
    setFeedback(reply);
    setOfflineCmd("");
    await reloadAll();
  };

  const monthCells = buildMonthGrid(viewYear, viewMonth);
  const selectedEvents = events.filter((ev) => ev.dateKey === selectedDate);
  const selectedFestivals = INDIA_FESTIVAL_REFS.filter((f) => f.dateKey === selectedDate);

  return (
    <div className="space-y-4 pb-6">
      {/* Live IST Clock Banner */}
      <div className="rounded-2xl border border-amber-300/20 bg-gradient-to-r from-fuchsia-950/60 via-[#1a0d2e] to-violet-950/60 px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-amber-200/80">लाइव समय (IST · Asia/Kolkata)</p>
          <p className="font-display text-2xl font-semibold text-white tabular-nums tracking-tight">
            {formatIstTime(now, true)}
          </p>
          <p className="text-xs text-purple-200/75">{formatIstDateLong(now)}</p>
        </div>
        <button
          type="button"
          disabled={torchBusy}
          onClick={() => void handleTorchClick()}
          className={`flex flex-col items-center justify-center rounded-2xl border px-3.5 py-2.5 text-[11px] font-medium cursor-pointer shrink-0 transition ${
            torchOn
              ? "border-amber-300/70 bg-amber-400/25 text-amber-100"
              : "border-white/15 bg-white/[0.06] text-purple-100 hover:bg-white/[0.12]"
          }`}
        >
          {torchOn ? <Flashlight className="h-4 w-4 mb-0.5" /> : <FlashlightOff className="h-4 w-4 mb-0.5" />}
          {torchOn ? "टॉर्च ON" : "टॉर्च"}
        </button>
      </div>

      {/* Offline / Quick Local Command Input */}
      <form onSubmit={(e) => void handleOfflineSubmit(e)} className="flex gap-2">
        <input
          type="text"
          value={offlineCmd}
          onChange={(e) => setOfflineCmd(e.target.value)}
          placeholder="ऑफ़लाइन कमांड (जैसे: समय, तारीख, बैटरी, टॉर्च जलाओ, 5 मिनट टाइमर)..."
          className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-xl bg-white/[0.09] hover:bg-white/[0.15] border border-white/10 px-3.5 py-2 text-xs font-medium text-white cursor-pointer shrink-0"
        >
          चलाएं
        </button>
      </form>

      {feedback && (
        <div className="rounded-xl border border-pink-400/30 bg-pink-500/10 px-3.5 py-2 text-xs text-pink-100 leading-relaxed">
          {feedback}
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex overflow-x-auto zoya-scroll sm:grid sm:grid-cols-5 gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1 min-w-0">
        {(
          [
            { id: "actions", label: "कंट्रोल", icon: <Sparkles className="h-3.5 w-3.5 shrink-0" /> },
            { id: "whatsapp", label: "WhatsApp", icon: <MessageCircle className="h-3.5 w-3.5 shrink-0" /> },
            { id: "calendar", label: "कैलेंडर", icon: <Calendar className="h-3.5 w-3.5 shrink-0" /> },
            { id: "timers", label: "टाइमर", icon: <AlarmClock className="h-3.5 w-3.5 shrink-0" /> },
            { id: "health", label: "हेल्थ", icon: <Activity className="h-3.5 w-3.5 shrink-0" /> },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 sm:px-1 py-2 text-[10px] font-medium whitespace-nowrap shrink-0 sm:shrink cursor-pointer transition min-w-[58px] sm:min-w-0 ${
              tab === t.id ? "bg-pink-600/80 text-white" : "text-purple-200/70 hover:text-white"
            }`}
          >
            {t.icon}
            <span className="truncate max-w-full">{t.label}</span>
          </button>
        ))}
      </div>

      {/* ---------- ACTIONS & MULTI-STEP MODES ---------- */}
      {tab === "actions" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-white">मल्टी-स्टेप मोड (Smart Automation)</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void onRunAutomation("creator")}
                className="flex items-center gap-2.5 rounded-2xl border border-fuchsia-400/35 bg-fuchsia-500/15 hover:bg-fuchsia-500/25 p-3 text-left cursor-pointer"
              >
                <Sparkles className="h-5 w-5 text-fuchsia-300 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-white">Creator Mode</p>
                  <p className="text-[10px] text-purple-200/70">स्टूडियो, आइडिया व कैमरा</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void onRunAutomation("study")}
                className="flex items-center gap-2.5 rounded-2xl border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 p-3 text-left cursor-pointer"
              >
                <BookOpen className="h-5 w-5 text-sky-300 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-white">Study Mode</p>
                  <p className="text-[10px] text-sky-100/70">25m टाइमर व 11वीं नोट्स</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void onRunAutomation("good_night")}
                className="flex items-center gap-2.5 rounded-2xl border border-indigo-400/35 bg-indigo-500/15 hover:bg-indigo-500/25 p-3 text-left cursor-pointer"
              >
                <Moon className="h-5 w-5 text-indigo-300 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-white">Good Night</p>
                  <p className="text-[10px] text-indigo-100/70">स्लीप टाइमर व अलार्म</p>
                </div>
              </button>
            </div>
          </div>

          {lastAutomation && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
              <p className="text-xs font-semibold text-amber-200">
                पिछला रूटीन: {lastAutomation.title}
              </p>
              <div className="space-y-1.5">
                {lastAutomation.steps.map((s, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-[11px]">
                    {s.status === "completed" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : s.status === "needs_action" ? (
                      <AlertCircle className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="h-3.5 w-3.5 text-zinc-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-medium text-white">{s.label}</span>{" "}
                      <span className="text-zinc-400">— {s.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Honest 10-Tile Device Control Center */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-white">डिवाइस कंट्रोल सेंटर (Real vs OS Limit)</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                type="button"
                disabled={torchBusy}
                onClick={() => void handleTorchClick()}
                className={`flex flex-col items-start gap-1 rounded-2xl border p-2.5 text-left cursor-pointer transition ${
                  torchOn
                    ? "border-amber-300/70 bg-amber-400/20 text-amber-100"
                    : "border-white/10 bg-white/[0.04] text-purple-100 hover:bg-white/[0.08]"
                }`}
              >
                {torchOn ? <Flashlight className="h-4 w-4 text-amber-300" /> : <FlashlightOff className="h-4 w-4 text-zinc-300" />}
                <span className="text-[11px] font-semibold text-white">Flashlight</span>
                <span className="text-[9px] text-emerald-300">{torchOn ? "चालू (Live)" : "रियल कंट्रोल"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab("health");
                  void refreshHealth();
                }}
                className="flex flex-col items-start gap-1 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 hover:bg-emerald-500/15 p-2.5 text-left cursor-pointer"
              >
                <BatteryCharging className="h-4 w-4 text-emerald-300" />
                <span className="text-[11px] font-semibold text-white">Battery</span>
                <span className="text-[9px] text-emerald-200 tabular-nums">
                  {health?.batteryLevel !== null && health?.batteryLevel !== undefined
                    ? `${health.batteryLevel}%`
                    : "हेल्थ देखें"}
                </span>
              </button>

              {(
                [
                  { target: "wifi_settings", label: "Wi-Fi", icon: <Wifi className="h-4 w-4 text-sky-300" /> },
                  { target: "mobile_data_settings", label: "Mobile Data", icon: <Signal className="h-4 w-4 text-cyan-300" /> },
                  { target: "hotspot_settings", label: "Hotspot", icon: <Radio className="h-4 w-4 text-amber-300" /> },
                  { target: "bluetooth_settings", label: "Bluetooth", icon: <Bluetooth className="h-4 w-4 text-indigo-300" /> },
                  { target: "brightness", label: "Brightness", icon: <Sun className="h-4 w-4 text-yellow-300" /> },
                  { target: "silent_mode", label: "Volume", icon: <Volume2 className="h-4 w-4 text-pink-300" /> },
                  { target: "location_settings", label: "Location", icon: <MapPin className="h-4 w-4 text-rose-300" /> },
                  { target: "dnd_settings", label: "Do Not Disturb", icon: <BellOff className="h-4 w-4 text-purple-300" /> },
                ] as Array<{ target: ExternalAppTarget; label: string; icon: React.ReactNode }>
              ).map((tile) => (
                <button
                  key={tile.target}
                  type="button"
                  onClick={() => setFeedback(resolveExternalAppAction(tile.target).note)}
                  className="flex flex-col items-start gap-1 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] p-2.5 text-left cursor-pointer"
                >
                  {tile.icon}
                  <span className="text-[11px] font-semibold text-white">{tile.label}</span>
                  <span className="text-[9px] text-zinc-400">OS सेटिंग</span>
                </button>
              ))}
            </div>
          </div>

          {/* Real External App Links */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-white">त्वरित ऐप लिंक (Safe Deep Links)</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {QUICK_APPS.map((target) => {
                const res = resolveExternalAppAction(target);
                if (!res.url) return null;
                return (
                  <a
                    key={target}
                    href={res.url}
                    target={res.url.startsWith("tel:") ? undefined : "_blank"}
                    rel={res.url.startsWith("tel:") ? undefined : "noopener noreferrer"}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] px-3 py-2.5 text-xs font-medium text-purple-100"
                  >
                    {target === "chrome" && <Globe className="h-3.5 w-3.5 text-sky-300" />}
                    {target === "google_search" && <Search className="h-3.5 w-3.5 text-amber-300" />}
                    <span>{QUICK_APP_LABELS[target] || target}</span>
                    <ExternalLink className="h-3 w-3 opacity-60" />
                  </a>
                );
              })}
              <button
                type="button"
                onClick={() => setFeedback(resolveExternalAppAction("gallery").note)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] px-3 py-2.5 text-xs font-medium text-zinc-300 cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5 text-pink-300" />
                <span>Gallery</span>
              </button>
            </div>
          </div>

          {/* Honest Android Capability Disclosure */}
          <div className="rounded-2xl border border-sky-400/20 bg-sky-500/10 p-3.5 text-[11px] leading-relaxed text-sky-100/90 space-y-1">
            <p className="font-semibold text-white">Android सिस्टम सीमाएँ (ईमानदार स्थिति)</p>
            <p>
              वेब ब्राउज़र सुरक्षा के कारण <strong className="text-white">Wi-Fi, Mobile Data, Hotspot, Bluetooth, Brightness, Location, DND, Silent Mode, Gallery, फ़ोन लॉक, स्क्रीनशॉट, बाहरी ऐप्स स्क्रॉल और कॉल काटना</strong> सीधे नहीं चला सकता—इनके लिए नेटिव Android ऐप (Kotlin / Intent / Accessibility) आवश्यक होता है। बाकी सभी टूल्स सीधे यहाँ काम करते हैं।
            </p>
          </div>
        </div>
      )}

      {/* ---------- WHATSAPP SMART MESSAGE ---------- */}
      {tab === "whatsapp" && (
        <form onSubmit={handleWhatsAppPrepare} className="space-y-3">
          <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-[11px] text-emerald-100 leading-relaxed">
            ZOYA बिना पुष्टि कोई संदेश नहीं भेजती। Preview कार्ड पर पुष्टि के बाद आधिकारिक{" "}
            <strong className="text-white">WhatsApp (wa.me)</strong> चैट खुलेगा जहाँ आप अंतिम बार Send दबाते हैं।
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-purple-100">कॉन्टैक्ट नाम या नंबर</label>
            <input
              type="text"
              value={waTarget}
              onChange={(e) => setWaTarget(e.target.value)}
              placeholder="जैसे: श्याम, पापा, नीरज, अमन या +91 9876543210"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-purple-100">संदेश (हिंदी / अंग्रेज़ी)</label>
            <textarea
              rows={3}
              value={waMessage}
              onChange={(e) => setWaMessage(e.target.value)}
              placeholder="जैसे: मैं आज स्कूल नहीं जाऊँगा।"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none resize-none"
            />
            <div className="flex items-center gap-2 pt-0.5">
              <select
                value={waLang}
                onChange={(e) =>
                  setWaLang(e.target.value as "hindi" | "english" | "awadhi" | "hinglish" | "bhojpuri")
                }
                className="rounded-xl border border-white/10 bg-[#190f2f] px-2.5 py-1.5 text-[11px] text-white"
              >
                <option value="english">English में बदलें</option>
                <option value="hindi">हिंदी में बदलें</option>
                <option value="awadhi">अवधी में बदलें</option>
                <option value="hinglish">Hinglish में बदलें</option>
                <option value="bhojpuri">भोजपुरी में बदलें</option>
              </select>
              <button
                type="button"
                disabled={waTranslating}
                onClick={() => void handleTranslateWaMessage()}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-[11px] font-medium text-emerald-100 cursor-pointer disabled:opacity-50"
              >
                <Languages className="h-3.5 w-3.5" />
                {waTranslating ? "अनुवाद हो रहा..." : "अनुवाद करें"}
              </button>
            </div>
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            Preview व पुष्टि खोलें
          </button>
          <p className="text-[11px] text-zinc-400">
            बोलकर कहें: “ZOYA, पापा को WhatsApp पर Good Morning भेजो।”
          </p>
        </form>
      )}

      {/* ---------- LIVE IST CALENDAR ---------- */}
      {tab === "calendar" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (viewMonth === 0) {
                  setViewMonth(11);
                  setViewYear((y) => y - 1);
                } else setViewMonth((m) => m - 1);
              }}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 cursor-pointer"
              aria-label="पिछला महीना"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <p className="text-sm font-semibold text-white">
              {MONTH_NAMES_HI[viewMonth]} {viewYear}
            </p>
            <button
              type="button"
              onClick={() => {
                if (viewMonth === 11) {
                  setViewMonth(0);
                  setViewYear((y) => y + 1);
                } else setViewMonth((m) => m + 1);
              }}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 cursor-pointer"
              aria-label="अगला महीना"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-zinc-400">
            {["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
            {monthCells.map((cell, idx) => {
              if (!cell.dateKey || !cell.day) return <div key={idx} />;
              const hasEvent = events.some((e) => e.dateKey === cell.dateKey);
              const hasFest = INDIA_FESTIVAL_REFS.some((f) => f.dateKey === cell.dateKey);
              const isSelected = selectedDate === cell.dateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateKey!)}
                  className={`relative rounded-xl py-2 text-xs font-medium cursor-pointer transition tabular-nums ${
                    isSelected
                      ? "bg-pink-600 text-white"
                      : cell.isToday
                        ? "border border-amber-300/70 bg-amber-400/15 text-amber-100"
                        : "bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08]"
                  }`}
                >
                  {cell.day}
                  {(hasEvent || hasFest) && (
                    <span
                      className={`absolute bottom-1 left-1/2 -translate-x-1/2 h-1 w-1 rounded-full ${
                        hasEvent ? "bg-emerald-300" : "bg-amber-300"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected Date Details & Add Event */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-white">तारीख: {selectedDate}</p>
            {selectedFestivals.map((f) => (
              <div key={f.name} className="text-[11px] text-amber-200">
                विशेष / त्योहार: {f.name} (संदर्भ सूची)
              </div>
            ))}
            {selectedEvents.length === 0 ? (
              <p className="text-[11px] text-zinc-400">इस तारीख के लिए कोई इवेंट नहीं है।</p>
            ) : (
              <div className="space-y-1.5">
                {selectedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.05] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{ev.title}</p>
                      <p className="text-[10px] text-zinc-400">
                        {ev.category} {ev.timeText ? `· ${ev.timeText}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCalendarEvent(ev.id);
                        onDataChanged();
                        await reloadAll();
                      }}
                      className="text-zinc-400 hover:text-rose-300 cursor-pointer"
                      aria-label="इवेंट हटाएं"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={(e) => void handleAddEvent(e)} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
              <input
                type="text"
                value={evtTitle}
                onChange={(e) => setEvtTitle(e.target.value)}
                placeholder="नया इवेंट / जन्मदिन / कार्य..."
                className="sm:col-span-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
              />
              <input
                type="time"
                value={evtTime}
                onChange={(e) => setEvtTime(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white focus:border-pink-400 focus:outline-none"
              />
              <select
                value={evtCategory}
                onChange={(e) => setEvtCategory(e.target.value as CalendarEventItem["category"])}
                className="rounded-xl border border-white/10 bg-[#190f2f] px-2.5 py-2 text-xs text-white focus:border-pink-400 focus:outline-none"
              >
                <option value="event">इवेंट</option>
                <option value="birthday">जन्मदिन</option>
                <option value="study">पढ़ाई</option>
                <option value="creator">क्रिएटर</option>
                <option value="medicine">दवाई (तय समय)</option>
                <option value="task">टास्क</option>
              </select>
              <button
                type="submit"
                className="sm:col-span-4 inline-flex items-center justify-center gap-1 rounded-xl bg-pink-600 hover:bg-pink-500 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                इवेंट जोड़ें
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ---------- TIMERS & ALARMS ---------- */}
      {tab === "timers" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-purple-100">
              <Bell className="h-3.5 w-3.5 text-amber-300" />
              ब्राउज़र सूचनाएँ (Notifications)
            </span>
            <button
              type="button"
              onClick={async () => {
                const perm = await requestNotificationPermission();
                setFeedback(
                  perm === "granted"
                    ? "सूचना अनुमति मिल गई।"
                    : "सूचना अनुमति उपलब्ध नहीं या अस्वीकार की गई। ऐप खुला रहने पर साउंड अलर्ट बजेगा।",
                );
              }}
              className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-white cursor-pointer"
            >
              अनुमति दें
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
            <input
              type="text"
              value={timerLabel}
              onChange={(e) => setTimerLabel(e.target.value)}
              placeholder="लेबल (जैसे: पढ़ाई टाइमर, स्कूल अलार्म, दवाई)..."
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {[5, 15, 25, 30, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => void handleStartTimer(m)}
                  className="rounded-lg border border-white/10 bg-white/[0.05] hover:bg-pink-500/20 px-2.5 py-1.5 text-[11px] text-white cursor-pointer tabular-nums"
                >
                  {m} min
                </button>
              ))}
            </div>
            <div className="flex gap-2 items-center">
              <input
                type="number"
                min={1}
                max={720}
                value={timerMinutes}
                onChange={(e) => setTimerMinutes(Number(e.target.value))}
                className="w-24 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white tabular-nums"
              />
              <button
                type="button"
                onClick={() => void handleStartTimer(timerMinutes)}
                className="flex-1 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                टाइमर चालू करें
              </button>
            </div>
            <div className="flex gap-2 items-center border-t border-white/10 pt-2.5">
              <input
                type="time"
                value={alarmTime}
                onChange={(e) => setAlarmTime(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => void handleCreateAlarm()}
                className="flex-1 rounded-xl bg-amber-600 hover:bg-amber-500 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                अलार्म सेट करें (IST)
              </button>
            </div>
          </div>

          {timers.length === 0 ? (
            <p className="text-center text-xs text-zinc-400 py-4">कोई सक्रिय टाइमर या अलार्म नहीं है।</p>
          ) : (
            <div className="space-y-2">
              {timers.map((t) => {
                const rem = t.targetAt - now.getTime();
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{t.label}</p>
                      <p className="text-[11px] text-amber-200 tabular-nums inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {t.fired || rem <= 0 ? "समय पूरा हो गया" : formatCountdown(rem)}
                        {t.timeHHMM ? ` · ${t.timeHHMM} IST` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteTimer(t.id);
                        onDataChanged();
                        await reloadAll();
                      }}
                      aria-label="हटाएं"
                      className="p-1.5 text-zinc-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-[10px] text-zinc-500 leading-relaxed">
            ध्यान दें: वेब ऐप टैब बंद होने पर ब्राउज़र अलार्म नहीं बजा सकता। बैकग्राउंड अलार्म के लिए Android का नेटिव `AlarmManager` ऐप आवश्यक होता है।
          </p>
        </div>
      )}

      {/* ---------- DEVICE HEALTH & PERMISSIONS ---------- */}
      {tab === "health" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-white">डिवाइस हेल्थ व अनुमतियाँ (Live)</p>
            <button
              type="button"
              disabled={healthLoading}
              onClick={() => void refreshHealth()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] text-white cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${healthLoading ? "animate-spin" : ""}`} />
              ताज़ा करें
            </button>
          </div>

          {health && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <BatteryCharging className="h-3.5 w-3.5 text-emerald-300" />
                  बैटरी
                </div>
                <p className="mt-1 text-sm font-semibold text-white tabular-nums">
                  {health.batteryLevel !== null
                    ? `${health.batteryLevel}% ${health.batteryCharging ? "(चार्जिंग)" : ""}`
                    : "ब्राउज़र में उपलब्ध नहीं"}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  {health.online ? (
                    <Wifi className="h-3.5 w-3.5 text-sky-300" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5 text-rose-300" />
                  )}
                  इंटरनेट
                </div>
                <p className="mt-1 text-sm font-semibold text-white">
                  {health.online ? `ऑनलाइन${health.connectionType ? ` (${health.connectionType})` : ""}` : "ऑफ़लाइन"}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <HardDrive className="h-3.5 w-3.5 text-pink-300" />
                  स्टोरेज
                </div>
                <p className="mt-1 text-sm font-semibold text-white tabular-nums">
                  {health.storageUsedMb !== null && health.storageQuotaMb !== null
                    ? `${health.storageUsedMb} / ${health.storageQuotaMb} MB`
                    : "उपलब्ध नहीं"}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <p className="text-[11px] text-zinc-400">अनुमानित RAM</p>
                <p className="mt-1 text-sm font-semibold text-white tabular-nums">
                  {health.deviceMemoryGb !== null ? `${health.deviceMemoryGb} GB` : "उपलब्ध नहीं"}
                </p>
              </div>
              <div className="col-span-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-1 text-xs">
                <p className="font-semibold text-white mb-1">ऐप अनुमतियाँ</p>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Microphone:</span>
                  <span className="text-purple-100">{health.micPermission}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Camera:</span>
                  <span className="text-purple-100">{health.cameraPermission}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Notifications:</span>
                  <span className="text-purple-100">{health.notificationPermission}</span>
                </div>
              </div>
            </div>
          )}

          {/* Per-User Safe JSON Data Export */}
          <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">मेरा डेटा डाउनलोड करें (Export)</p>
              <p className="text-[10px] text-emerald-100/80 leading-snug">
                आपकी मेमोरी, चैट, कैलेंडर, कॉन्टैक्ट्स व लॉग JSON में डाउनलोड होते हैं (रॉ बायोमेट्रिक फेस डेटा सुरक्षित बाहर रखा जाता है)।
              </p>
            </div>
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => void handleExportData()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-[11px] font-semibold text-white cursor-pointer shrink-0 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {exportBusy ? "बना रहा है..." : "JSON"}
            </button>
          </div>

          {/* Security & Sensitive Action Audit Log */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-sky-300" />
                <span>सुरक्षा व एक्शन लॉग ({auditLogs.length})</span>
              </div>
              {auditLogs.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await clearAuditLogs(activeProfile.id);
                    await reloadAll();
                    setFeedback("सुरक्षा लॉग साफ़ कर दिया गया।");
                  }}
                  className="text-[10px] text-zinc-400 hover:text-rose-300 cursor-pointer"
                >
                  साफ़ करें
                </button>
              )}
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-[11px] text-zinc-400">
                अभी कोई संवेदनशील एक्शन लॉग नहीं है। कॉल, WhatsApp, टॉर्च या डेटा एक्सपोर्ट करने पर यहाँ सुरक्षित रिकॉर्ड बनेगा।
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto zoya-scroll">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-2 rounded-xl bg-black/30 px-2.5 py-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-purple-100 truncate">{log.detail}</p>
                      <p className="text-[9px] text-zinc-400 tabular-nums">
                        {log.action} · {new Date(log.timestamp).toLocaleString("hi-IN")}
                      </p>
                    </div>
                    <span
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        log.status === "confirmed" || log.status === "allowed"
                          ? "bg-emerald-500/20 text-emerald-200"
                          : log.status === "cancelled"
                            ? "bg-zinc-500/25 text-zinc-200"
                            : "bg-rose-500/20 text-rose-200"
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
