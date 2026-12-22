import { detectConversationalEmotion, EMOTION_META } from "../services/emotionEngine";
import type { AvatarEmotion, AvatarGesture, AvatarMood, VoiceAssistantState } from "../types/zoya";
import { ZoyaLiveAvatar3D } from "./ZoyaLiveAvatar3D";

const GESTURE_LABELS: Partial<Record<AvatarGesture, string>> = {
  namaste: "नमस्ते",
  thanks: "धन्यवाद",
  bye: "अलविदा",
  wave: "हेलो",
  heart: "खुशी",
  thinking: "सोच रही हूँ",
  cheer: "उत्साह",
  wink: "विंक",
};

interface ZoyaAvatarProps {
  state: VoiceAssistantState;
  mood?: AvatarMood;
  emotion?: AvatarEmotion;
  gesture?: AvatarGesture;
  isLaughing?: boolean;
  animationEnabled?: boolean;
  userGaze?: { x: number; y: number } | null;
  getAudioLevels?: () => { inLevel: number; outLevel: number; bins: number[] };
  onClick?: () => void;
  size?: "stage" | "showcase";
  showLabel?: boolean;
}

/**
 * ZOYA AI's permanent real-time animated 2.5D live character.
 * Renders the background-removed 9-pose transparent sprite atlas extracted from
 * the uploaded character inside a Three.js 2.5D rig with smooth cross-fades,
 * natural blinking, eye gaze contact, breathing, conversational gestures,
 * and live audio-driven viseme lip-sync.
 */
export function ZoyaAvatar({
  state,
  mood = "auto",
  emotion,
  gesture = "none",
  isLaughing = false,
  animationEnabled = true,
  userGaze = null,
  getAudioLevels,
  onClick,
  size = "stage",
  showLabel = true,
}: ZoyaAvatarProps) {
  const analysis =
    emotion && gesture !== undefined
      ? null
      : detectConversationalEmotion({
          state,
          moodOverride: mood,
        });

  const activeEmotion: AvatarEmotion = emotion || analysis?.emotion || "calmness";
  const activeGesture: AvatarGesture = gesture !== "none" ? gesture : analysis?.gesture || "none";
  const meta = EMOTION_META[activeEmotion];
  const gestureLabel = GESTURE_LABELS[activeGesture];

  const statusText =
    state === "SPEAKING"
      ? `बोल रही हूँ · ${gestureLabel || meta.labelHi}`
      : state === "LISTENING"
        ? `सुन रही हूँ · ${gestureLabel || meta.labelHi}`
        : state === "THINKING"
          ? "सोच रही हूँ..."
          : state === "CONNECTING"
            ? "जुड़ रही हूँ..."
            : state === "ERROR"
              ? "मैं साथ हूँ"
              : gestureLabel
                ? `${gestureLabel} · ${meta.labelHi}`
                : `राधे राधे · ${meta.labelHi}`;

  return (
    <div className="flex flex-col items-center select-none">
      <ZoyaLiveAvatar3D
        state={state}
        emotion={activeEmotion}
        gesture={activeGesture}
        isLaughing={isLaughing}
        animationEnabled={animationEnabled}
        userGaze={userGaze}
        getAudioLevels={getAudioLevels}
        size={size}
        onClick={onClick}
      />

      {showLabel && (
        <div className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#140a26]/90 px-3 py-1 text-[11px] font-medium text-pink-100/90">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full shrink-0"
            style={{ backgroundColor: meta.auraHex }}
          />
          <span>{statusText}</span>
        </div>
      )}
    </div>
  );
}
