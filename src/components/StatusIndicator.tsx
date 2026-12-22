import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  Mic,
  PauseCircle,
  Radio,
  Sparkles,
  Volume2,
} from "lucide-react";
import type { SaveSyncStatus, VoiceAssistantState } from "../types/zoya";

interface StatusIndicatorProps {
  state: VoiceAssistantState;
  isMuted: boolean;
  reconnectAttempt: number;
  saveStatus: SaveSyncStatus;
  lastSavedAt: number | null;
}

const STATE_CONFIG: Record<
  VoiceAssistantState,
  { label: string; subtext: string; colorClass: string }
> = {
  IDLE: {
    label: "तैयार (IDLE)",
    subtext: "राधे राधे! आपका स्वागत है। बताइए, आज मैं आपकी क्या मदद करूँ?",
    colorClass: "text-amber-100/85",
  },
  CONNECTING: {
    label: "जुड़ रहे हैं (CONNECTING)",
    subtext: "जोया से आवाज़ कनेक्शन जुड़ रहा है...",
    colorClass: "text-violet-300",
  },
  LISTENING: {
    label: "सुन रही हूँ (LISTENING)",
    subtext: "आराम से हिंदी या अवधी में बोलिए...",
    colorClass: "text-pink-300",
  },
  THINKING: {
    label: "सोच रही हूँ (THINKING)",
    subtext: "आपकी यादें और जानकारी देख रही हूँ...",
    colorClass: "text-fuchsia-300",
  },
  SPEAKING: {
    label: "बोल रही हूँ (SPEAKING)",
    subtext: "बीच में बोलकर या 'रोकें' दबाकर टोक सकते हैं",
    colorClass: "text-amber-200",
  },
  ERROR: {
    label: "त्रुटि (ERROR)",
    subtext: "आवाज़ कनेक्शन रुक गया है",
    colorClass: "text-rose-300",
  },
};

export function StatusIndicator({
  state,
  isMuted,
  reconnectAttempt,
  saveStatus,
  lastSavedAt,
}: StatusIndicatorProps) {
  const cfg = STATE_CONFIG[state];

  const renderIcon = () => {
    switch (state) {
      case "CONNECTING":
        return <Loader2 className="w-4 h-4 animate-spin" />;
      case "LISTENING":
        return <Mic className="w-4 h-4" />;
      case "THINKING":
        return <Sparkles className="w-4 h-4" />;
      case "SPEAKING":
        return <Volume2 className="w-4 h-4" />;
      case "ERROR":
        return <AlertCircle className="w-4 h-4" />;
      default:
        return <Radio className="w-4 h-4" />;
    }
  };

  const formatSaveText = () => {
    if (saveStatus === "temporary") return "अस्थायी गेस्ट मोड";
    if (saveStatus === "paused") return "ऑटो-मेमोरी रुकी हुई है";
    if (saveStatus === "saving") return "सेव हो रहा है...";
    if (saveStatus === "retrying") return "दोबारा सेव हो रहा है...";
    if (saveStatus === "error") return "सेव नहीं हो सका";
    if (saveStatus === "saved" && lastSavedAt) {
      return `सेव हुआ ${new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    }
    return "ऑटो-मेमोरी सक्रिय";
  };

  return (
    <div className="flex flex-col items-center gap-1.5 text-center px-4">
      <div className={`flex items-center gap-2 text-xs font-semibold tracking-wider ${cfg.colorClass}`}>
        {renderIcon()}
        <span>
          {state === "LISTENING" && isMuted
            ? "म्यूट (MUTED)"
            : state === "CONNECTING" && reconnectAttempt > 0
              ? `दोबारा जुड़ रहे हैं (${reconnectAttempt})`
              : cfg.label}
        </span>
      </div>
      <p className="text-sm text-purple-100/80 max-w-md leading-snug">
        {state === "LISTENING" && isMuted
          ? "माइक म्यूट है। बोलने के लिए अनम्यूट करें।"
          : cfg.subtext}
      </p>
      <div className="flex items-center gap-1.5 text-[11px] text-purple-200/55 mt-0.5 tabular-nums">
        {saveStatus === "saved" ? (
          <Check className="w-3 h-3 text-emerald-300/85" />
        ) : saveStatus === "paused" ? (
          <PauseCircle className="w-3 h-3 text-amber-300/80" />
        ) : saveStatus === "saving" || saveStatus === "retrying" ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <Clock className="w-3 h-3" />
        )}
        <span>{formatSaveText()}</span>
      </div>
    </div>
  );
}
