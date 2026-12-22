import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Fan,
  Home,
  Lightbulb,
  Plug,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
} from "lucide-react";
import { addAuditLog, createId, listAuditLogs } from "../services/memoryStore";
import type {
  AuditLogEntry,
  SmartDeviceKind,
  SmartHomeConfig,
  SmartHomeDevice,
  UserProfile,
} from "../types/zoya";

interface SmartHomePanelProps {
  activeProfile: UserProfile;
  dataRevision: number;
  onDataChanged: () => void;
}

const DEFAULT_CONFIG: SmartHomeConfig = {
  bridgeType: "none",
  baseUrl: "",
  devices: [],
  updatedAt: 0,
};

function storageKey(userId: string): string {
  return `zoya_smarthome_v1_${userId}`;
}

function loadConfig(userId: string): SmartHomeConfig {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SmartHomeConfig>;
    return {
      bridgeType: parsed.bridgeType === "home_assistant" ? "home_assistant" : "none",
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : "",
      devices: Array.isArray(parsed.devices) ? parsed.devices : [],
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function saveConfig(userId: string, cfg: SmartHomeConfig): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify({ ...cfg, updatedAt: Date.now() }));
  } catch {
    // ignore storage quota errors
  }
}

function isValidHttpsEndpoint(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

const KIND_META: Record<SmartDeviceKind, { label: string; icon: React.ReactNode }> = {
  light: { label: "Smart Light", icon: <Lightbulb className="h-4 w-4 text-amber-300" /> },
  plug: { label: "Smart Plug", icon: <Plug className="h-4 w-4 text-emerald-300" /> },
  fan: { label: "Smart Fan", icon: <Fan className="h-4 w-4 text-sky-300" /> },
  automation: { label: "Automation", icon: <Workflow className="h-4 w-4 text-fuchsia-300" /> },
};

const AUTOMATION_STEPS = [
  "1. आवाज़/टेक्स्ट कमांड प्राप्त",
  "2. इरादा (Intent) समझ",
  "3. एक्शन पहचान",
  "4. प्रोफ़ाइल व अनुमति जाँच",
  "5. सुरक्षित इनपुट सत्यापन",
  "6. आवश्यक होने पर पुष्टि कार्ड",
  "7. वास्तविक इंटीग्रेशन निष्पादन",
  "8. असली परिणाम की पुष्टि",
  "9. ईमानदार आवाज़ जवाब",
];

export function SmartHomePanel({
  activeProfile,
  dataRevision,
  onDataChanged,
}: SmartHomePanelProps) {
  const [config, setConfig] = useState<SmartHomeConfig>(() => loadConfig(activeProfile.id));
  const [baseUrlInput, setBaseUrlInput] = useState(config.baseUrl);
  const [devName, setDevName] = useState("");
  const [devRoom, setDevRoom] = useState("");
  const [devKind, setDevKind] = useState<SmartDeviceKind>("light");
  const [devEntity, setDevEntity] = useState("");
  const [pendingAction, setPendingAction] = useState<{
    device: SmartHomeDevice;
    desired: "on" | "off";
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [recentAudits, setRecentAudits] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    const next = loadConfig(activeProfile.id);
    setConfig(next);
    setBaseUrlInput(next.baseUrl);
  }, [activeProfile.id]);

  useEffect(() => {
    void listAuditLogs(activeProfile.id).then((list) => setRecentAudits(list.slice(0, 5)));
  }, [activeProfile.id, dataRevision]);

  const handleSaveBridge = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmed = baseUrlInput.trim();
    if (!trimmed) {
      const cleared: SmartHomeConfig = { ...config, bridgeType: "none", baseUrl: "", updatedAt: Date.now() };
      setConfig(cleared);
      saveConfig(activeProfile.id, cleared);
      setFeedback("Smart Home ब्रिज डिस्कनेक्ट किया गया।");
      return;
    }
    if (!isValidHttpsEndpoint(trimmed)) {
      setFeedback("सुरक्षा के लिए केवल मान्य HTTPS URL दर्ज करें (उदा. https://your-home.example.com)।");
      return;
    }
    const next: SmartHomeConfig = {
      ...config,
      bridgeType: "home_assistant",
      baseUrl: trimmed.replace(/\/$/, ""),
      updatedAt: Date.now(),
    };
    setConfig(next);
    saveConfig(activeProfile.id, next);
    void addAuditLog({
      userId: activeProfile.id,
      action: "smarthome_bridge",
      detail: `HTTPS ब्रिज पता सहेजा गया (${new URL(next.baseUrl).hostname})`,
      status: "allowed",
    }).then(onDataChanged);
    setFeedback("HTTPS ब्रिज सहेजा गया। वास्तविक कमांड चलाने के लिए डिवाइस पर Home Assistant टोकन/ऑथोराइज़ेशन आवश्यक होगा।");
  };

  const handleAddDevice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!devName.trim()) {
      setFeedback("कृपया डिवाइस का नाम लिखें।");
      return;
    }
    const cleanEntity = devEntity.trim() || `${devKind}.${devName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    const newDev: SmartHomeDevice = {
      id: createId("shdev"),
      name: devName.trim().slice(0, 60),
      kind: devKind,
      room: devRoom.trim().slice(0, 40) || "कमरा",
      entityId: cleanEntity.slice(0, 80),
      lastKnownState: "unknown",
      requiresConfirmation: true,
    };
    const next: SmartHomeConfig = {
      ...config,
      devices: [newDev, ...config.devices].slice(0, 30),
      updatedAt: Date.now(),
    };
    setConfig(next);
    saveConfig(activeProfile.id, next);
    setDevName("");
    setDevRoom("");
    setDevEntity("");
    setFeedback(`${newDev.name} सूची में जोड़ा गया। (अभी कोई हार्डवेयर ब्रिज सक्रिय नहीं होने पर कमांड नकली रूप से सफल नहीं माने जाएँगे।)`);
  };

  const handleRemoveDevice = (id: string) => {
    const next: SmartHomeConfig = {
      ...config,
      devices: config.devices.filter((d) => d.id !== id),
      updatedAt: Date.now(),
    };
    setConfig(next);
    saveConfig(activeProfile.id, next);
  };

  const handleConfirmDeviceCommand = async () => {
    if (!pendingAction) return;
    const { device, desired } = pendingAction;
    setPendingAction(null);

    if (config.bridgeType === "none" || !config.baseUrl) {
      await addAuditLog({
        userId: activeProfile.id,
        action: "smarthome_command",
        detail: `${device.name} (${desired.toUpperCase()}) रोका गया — कोई अधिकृत Smart Home ब्रिज कनेक्ट नहीं`,
        status: "blocked",
      });
      onDataChanged();
      setFeedback(
        `ईमानदार स्थिति: "${device.name}" को ${desired.toUpperCase()} नहीं किया गया क्योंकि अभी कोई अधिकृत Smart Home ब्रिज (जैसे Home Assistant HTTPS) कनेक्ट नहीं है।`,
      );
      return;
    }

    await addAuditLog({
      userId: activeProfile.id,
      action: "smarthome_command",
      detail: `${device.name} (${desired.toUpperCase()}) — ${new URL(config.baseUrl).hostname} पर अधिकृत OAuth/API टोकन आवश्यक`,
      status: "blocked",
    });
    onDataChanged();
    setFeedback(
      `सुरक्षा सूचना: यह वेब संस्करण सीधे आपके टोकन/पासवर्ड को ब्राउज़र में संग्रहीत नहीं करता। "${device.name}" को ${desired.toUpperCase()} करने के लिए Android/बैकएंड में अधिकृत Home Assistant Access Token जोड़ें।`,
    );
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Honest Bridge Status Banner */}
      <div
        className={`rounded-2xl border p-3.5 text-xs leading-relaxed flex items-start gap-2.5 ${
          config.bridgeType === "home_assistant" && config.baseUrl
            ? "border-amber-300/35 bg-amber-500/10 text-amber-100"
            : "border-sky-400/25 bg-sky-500/10 text-sky-100"
        }`}
      >
        <Home className="h-4 w-4 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-semibold text-white">
            {config.bridgeType === "home_assistant" && config.baseUrl
              ? "ब्रिज URL दर्ज है (ऑथोराइज़ेशन प्रतीक्षित)"
              : "कोई Smart Home ब्रिज कनेक्ट नहीं है"}
          </p>
          <p className="text-[11px] opacity-90">
            ZOYA कभी भी नकली रूप से लाइट/पंखा चालू या बंद नहीं दिखाती। वास्तविक कंट्रोल के लिए Home Assistant HTTPS सर्वर और अधिकृत अनुमति आवश्यक है।
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-pink-400/30 bg-pink-500/10 px-3.5 py-2.5 text-xs text-pink-100 leading-relaxed">
          {feedback}
        </div>
      )}

      {/* Confirmation Prompt before Consequential Smart Home Action */}
      {pendingAction && (
        <div className="rounded-2xl border border-amber-300/60 bg-[#221409] p-4 space-y-2.5">
          <p className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4" />
            पुष्टि आवश्यक (Smart Home Action)
          </p>
          <p className="text-xs text-white">
            क्या आप वाकई <strong>{pendingAction.device.name}</strong> ({pendingAction.device.room}) को{" "}
            <strong>{pendingAction.desired === "on" ? "चालू (ON)" : "बंद (OFF)"}</strong> करना चाहते हैं?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-zinc-200 cursor-pointer"
            >
              रद्द करें
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDeviceCommand()}
              className="rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-black cursor-pointer"
            >
              हाँ, सत्यापित करें
            </button>
          </div>
        </div>
      )}

      {/* Bridge Configuration (Zero Hardcoded Secrets) */}
      <form
        onSubmit={handleSaveBridge}
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-emerald-300" />
          <span>Connected Services · Smart Home ब्रिज (वैकल्पिक)</span>
        </div>
        <input
          type="url"
          value={baseUrlInput}
          onChange={(e) => setBaseUrlInput(e.target.value)}
          placeholder="https://your-home-assistant.example.com"
          className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-zinc-400">
            कोई पासवर्ड या प्राइवेट API कुंजी ब्राउज़र में सेव नहीं होती।
          </span>
          <button
            type="submit"
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer shrink-0"
          >
            सहेजें
          </button>
        </div>
      </form>

      {/* Register Devices */}
      <form
        onSubmit={handleAddDevice}
        className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5"
      >
        <p className="text-xs font-semibold text-white">स्मार्ट डिवाइस सूची में जोड़ें</p>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={devName}
            onChange={(e) => setDevName(e.target.value)}
            placeholder="नाम (जैसे: Study Light)"
            className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
          />
          <input
            type="text"
            value={devRoom}
            onChange={(e) => setDevRoom(e.target.value)}
            placeholder="कमरा (जैसे: Study Room)"
            className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
          />
          <select
            value={devKind}
            onChange={(e) => setDevKind(e.target.value as SmartDeviceKind)}
            className="rounded-xl border border-white/10 bg-[#190f2f] px-3 py-2 text-xs text-white"
          >
            <option value="light">Smart Light</option>
            <option value="plug">Smart Plug</option>
            <option value="fan">Smart Fan</option>
            <option value="automation">Home Automation</option>
          </select>
          <input
            type="text"
            value={devEntity}
            onChange={(e) => setDevEntity(e.target.value)}
            placeholder="Entity ID (वैकल्पिक)"
            className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          डिवाइस जोड़ें
        </button>
      </form>

      {/* Registered Devices List */}
      {config.devices.length === 0 ? (
        <p className="text-center text-xs text-zinc-400 py-3">
          अभी कोई स्मार्ट डिवाइस पंजीकृत नहीं है।
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {config.devices.map((dev) => (
            <div
              key={dev.id}
              className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {KIND_META[dev.kind].icon}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{dev.name}</p>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {KIND_META[dev.kind].label} · {dev.room} · स्थिति: {dev.lastKnownState}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveDevice(dev.id)}
                  aria-label="हटाएं"
                  className="text-zinc-500 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPendingAction({ device: dev, desired: "on" })}
                  className="flex-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 py-1.5 text-[11px] font-medium text-emerald-100 cursor-pointer"
                >
                  ON अनुरोध
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction({ device: dev, desired: "off" })}
                  className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] py-1.5 text-[11px] font-medium text-zinc-200 cursor-pointer"
                >
                  OFF अनुरोध
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Secure 9-Step Natural Command Automation Router */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Sparkles className="h-4 w-4 text-fuchsia-300" />
          <span>सुरक्षित Automation Engine (9-Step Router)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          {AUTOMATION_STEPS.map((step) => (
            <div
              key={step}
              className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2.5 py-1.5 text-[10px] text-purple-100/90"
            >
              <CheckCircle2 className="h-3 w-3 text-emerald-400 shrink-0" />
              <span>{step}</span>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-zinc-400">
          सुरक्षा नियम: कभी कोई मनमाना कोड (arbitrary code) निष्पादित नहीं होता और संवेदनशील काम हमेशा आपकी अनुमति के बिना नहीं होते।
        </p>
        {recentAudits.length > 0 && (
          <div className="border-t border-white/10 pt-2 space-y-1">
            <p className="text-[10px] font-semibold text-zinc-300">हाल के सत्यापित एक्शन</p>
            {recentAudits.map((log) => (
              <p key={log.id} className="text-[10px] text-zinc-400 truncate">
                • [{log.status}] {log.detail}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
