import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Square,
} from "lucide-react";
import type { VoiceAssistantState } from "../types/zoya";

interface MicrophoneButtonProps {
  state: VoiceAssistantState;
  isMuted: boolean;
  isConnected: boolean;
  cameraActive: boolean;
  onStart: () => void;
  onStop: () => void;
  onStopSpeaking: () => void;
  onToggleMute: () => void;
  onReconnect: () => void;
  onToggleCamera: () => void;
}

export function MicrophoneButton({
  state,
  isMuted,
  isConnected,
  cameraActive,
  onStart,
  onStop,
  onStopSpeaking,
  onToggleMute,
  onReconnect,
  onToggleCamera,
}: MicrophoneButtonProps) {
  const isBusy = state === "CONNECTING";
  const isLive = isConnected || state === "LISTENING" || state === "THINKING" || state === "SPEAKING";

  return (
    <div className="flex flex-col items-center gap-2 w-full max-w-full min-w-0">
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-2 sm:gap-4 px-2.5 sm:px-4 py-2 sm:py-2.5 max-w-full rounded-3xl sm:rounded-full bg-white/[0.05] backdrop-blur-xl border border-amber-200/[0.12] shadow-[0_12px_40px_rgba(0,0,0,0.48)]">
        {/* Mute / Unmute */}
        <button
          type="button"
          onClick={onToggleMute}
          disabled={!isLive}
          aria-label={isMuted ? "माइक चालू करें" : "माइक म्यूट करें"}
          title={isMuted ? "Unmute microphone" : "Mute microphone"}
          className={`flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full transition-all duration-150 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 ${
            !isLive
              ? "text-purple-200/30 bg-white/[0.03] cursor-not-allowed"
              : isMuted
                ? "text-rose-200 bg-rose-500/25 border border-rose-400/40"
                : "text-purple-100 bg-white/[0.07] hover:bg-white/[0.14]"
          }`}
        >
          {isMuted ? <MicOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Mic className="w-4 h-4 sm:w-5 sm:h-5" />}
        </button>

        {/* Dedicated Stop Speaking button when Zoya is actively speaking */}
        {state === "SPEAKING" && (
          <button
            type="button"
            onClick={onStopSpeaking}
            aria-label="बोलना रोकें"
            title="Stop speaking"
            className="flex items-center justify-center gap-1.5 h-10 sm:h-12 px-3 sm:px-4 rounded-full bg-amber-500/25 hover:bg-amber-500/35 border border-amber-300/45 text-amber-100 text-[11px] sm:text-xs font-medium active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <Square className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
            <span>रोकें</span>
          </button>
        )}

        {/* Primary Start / End Conversation Button */}
        {isLive || isBusy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="बातचीत बंद करें"
            title="End conversation"
            className="flex items-center justify-center w-14 h-14 sm:w-[70px] sm:h-[70px] rounded-full bg-gradient-to-br from-rose-500 via-pink-600 to-fuchsia-700 text-white shadow-[0_0_32px_rgba(244,63,94,0.48)] hover:brightness-110 active:scale-95 transition-all duration-150 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
          >
            <PhoneOff className="w-5 h-5 sm:w-7 sm:h-7" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onStart}
            aria-label="जोया से बात शुरू करें"
            title="Start conversation"
            className="flex items-center justify-center w-14 h-14 sm:w-[70px] sm:h-[70px] rounded-full bg-gradient-to-br from-amber-300/90 via-pink-500 to-fuchsia-700 text-white shadow-[0_0_36px_rgba(244,114,182,0.52)] hover:brightness-110 active:scale-95 transition-all duration-150 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
          >
            <Mic className="w-6 h-6 sm:w-7 sm:h-7" />
          </button>
        )}

        {/* Camera Vision Toggle */}
        <button
          type="button"
          onClick={onToggleCamera}
          disabled={!isLive}
          aria-label={cameraActive ? "कैमरा बंद करें" : "कैमरा समझ चालू करें"}
          title={cameraActive ? "Turn off camera vision" : "Turn on camera vision"}
          className={`flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full transition-all duration-150 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 ${
            !isLive
              ? "text-purple-200/30 bg-white/[0.03] cursor-not-allowed"
              : cameraActive
                ? "text-amber-100 bg-fuchsia-500/35 border border-amber-300/45"
                : "text-purple-100 bg-white/[0.07] hover:bg-white/[0.14]"
          }`}
        >
          {cameraActive ? <Camera className="w-4 h-4 sm:w-5 sm:h-5" /> : <CameraOff className="w-4 h-4 sm:w-5 sm:h-5" />}
        </button>

        {/* Reconnect Button */}
        {(isLive || state === "ERROR") && (
          <button
            type="button"
            onClick={onReconnect}
            aria-label="फिर से जोड़ें"
            title="Reconnect session"
            className="flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full text-purple-100 bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 transition-all duration-150 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
          >
            <RefreshCw className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        )}
      </div>
      <span className="text-[10px] sm:text-[11px] text-amber-100/65 tracking-wide text-center px-2 leading-snug">
        {isLive
          ? "बोलकर कभी भी टोक सकते हैं · लाल बटन से बंद करें"
          : state === "ERROR"
            ? "दोबारा जुड़ने के लिए माइक या रीकनेक्ट दबाएं"
            : "हिंदी व अवधी में बात शुरू करने के लिए माइक दबाएं"}
      </span>
    </div>
  );
}
