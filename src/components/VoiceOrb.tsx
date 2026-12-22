import { useEffect, useRef } from "react";
import type { VoiceAssistantState } from "../types/zoya";

interface VoiceOrbProps {
  state: VoiceAssistantState;
  getAudioLevels: () => { inLevel: number; outLevel: number; bins: number[] };
  onClick: () => void;
}

const STATE_PALETTES: Record<
  VoiceAssistantState,
  { core: string; halo: string; ring: string; shadow: string }
> = {
  IDLE: {
    core: "radial-gradient(circle at 34% 30%, #f5d0fe 0%, #c026d3 36%, #6d28d9 72%, #2e1065 100%)",
    halo: "radial-gradient(circle, rgba(192,38,211,0.34) 0%, rgba(109,40,217,0.16) 48%, transparent 74%)",
    ring: "border-fuchsia-300/25",
    shadow: "0 0 60px rgba(192, 38, 211, 0.36), inset 0 0 28px rgba(255,255,255,0.22)",
  },
  CONNECTING: {
    core: "radial-gradient(circle at 34% 30%, #ede9fe 0%, #a855f7 38%, #5b21b6 76%, #1e1b4b 100%)",
    halo: "radial-gradient(circle, rgba(168,85,247,0.42) 0%, rgba(99,102,241,0.18) 50%, transparent 75%)",
    ring: "border-violet-300/45",
    shadow: "0 0 70px rgba(139, 92, 246, 0.48), inset 0 0 24px rgba(255,255,255,0.28)",
  },
  LISTENING: {
    core: "radial-gradient(circle at 34% 30%, #fce7f3 0%, #ec4899 34%, #9333ea 74%, #3b0764 100%)",
    halo: "radial-gradient(circle, rgba(236,72,153,0.42) 0%, rgba(147,51,234,0.22) 48%, transparent 74%)",
    ring: "border-pink-300/45",
    shadow: "0 0 85px rgba(236, 72, 153, 0.48), inset 0 0 32px rgba(255,255,255,0.3)",
  },
  THINKING: {
    core: "radial-gradient(circle at 34% 30%, #f3e8ff 0%, #a855f7 35%, #c026d3 68%, #311042 100%)",
    halo: "radial-gradient(circle, rgba(192,38,211,0.44) 0%, rgba(124,58,237,0.22) 52%, transparent 76%)",
    ring: "border-purple-200/50",
    shadow: "0 0 78px rgba(168, 85, 247, 0.56), inset 0 0 30px rgba(255,255,255,0.28)",
  },
  SPEAKING: {
    core: "radial-gradient(circle at 32% 28%, #fff1f2 0%, #f472b6 30%, #c026d3 62%, #6d28d9 100%)",
    halo: "radial-gradient(circle, rgba(244,114,182,0.52) 0%, rgba(168,85,247,0.26) 50%, transparent 76%)",
    ring: "border-rose-200/55",
    shadow: "0 0 110px rgba(236, 72, 153, 0.62), inset 0 0 38px rgba(255,255,255,0.38)",
  },
  ERROR: {
    core: "radial-gradient(circle at 34% 30%, #ffe4e6 0%, #e11d48 40%, #881337 78%, #2e0614 100%)",
    halo: "radial-gradient(circle, rgba(225,29,72,0.38) 0%, rgba(136,19,55,0.16) 50%, transparent 74%)",
    ring: "border-rose-400/40",
    shadow: "0 0 68px rgba(225, 29, 72, 0.42), inset 0 0 24px rgba(255,255,255,0.2)",
  },
};

export function VoiceOrb({ state, getAudioLevels, onClick }: VoiceOrbProps) {
  const coreRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;
    let smoothed = 0;

    const tick = () => {
      const { inLevel, outLevel } = getAudioLevels();
      const target =
        state === "SPEAKING"
          ? Math.max(0.08, outLevel)
          : state === "LISTENING"
            ? Math.max(0.03, inLevel)
            : state === "THINKING" || state === "CONNECTING"
              ? 0.14
              : 0;

      smoothed += (target - smoothed) * 0.2;

      if (coreRef.current) {
        const scale = 1 + smoothed * 0.18;
        coreRef.current.style.transform = `scale(${scale.toFixed(4)})`;
      }
      if (haloRef.current) {
        const hScale = 1 + smoothed * 0.42;
        haloRef.current.style.transform = `scale(${hScale.toFixed(4)})`;
        haloRef.current.style.opacity = String(Math.min(1, 0.72 + smoothed * 0.45));
      }
      if (ringRef.current) {
        const rScale = 1 + smoothed * 0.26;
        ringRef.current.style.transform = `scale(${rScale.toFixed(4)})`;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [state, getAudioLevels]);

  const palette = STATE_PALETTES[state];
  const isActive = state !== "IDLE" && state !== "ERROR";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        state === "IDLE" || state === "ERROR"
          ? "Tap orb to start talking with Zoya"
          : "Tap orb to end voice conversation"
      }
      className="group relative flex items-center justify-center w-[min(224px,34dvh)] h-[min(224px,34dvh)] sm:w-72 sm:h-72 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400/70 select-none"
    >
      {/* Ambient diffused halo */}
      <div
        ref={haloRef}
        className="pointer-events-none absolute inset-[-24%] rounded-full transition-opacity duration-500 will-change-transform"
        style={{ background: palette.halo }}
      />

      {/* Pulse waves when actively listening or speaking */}
      {(state === "SPEAKING" || state === "LISTENING") && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-6 rounded-full border border-fuchsia-300/35 animate-orb-pulse-ring"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-6 rounded-full border border-pink-300/25 animate-orb-pulse-ring"
            style={{ animationDelay: "1.1s" }}
          />
        </>
      )}

      {/* Rotating orbital glass arcs */}
      <div
        ref={ringRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full will-change-transform"
      >
        <div
          className={`absolute inset-0 rounded-full border ${palette.ring} animate-orb-spin-slow`}
          style={{
            borderTopColor: "rgba(244, 114, 182, 0.72)",
            borderRightColor: "transparent",
          }}
        />
        <div
          className="absolute inset-3 rounded-full border border-violet-300/18 animate-orb-spin-reverse"
          style={{
            borderBottomColor: "rgba(192, 132, 252, 0.65)",
            borderLeftColor: "transparent",
          }}
        />
      </div>

      {/* Main luminous sphere */}
      <div
        ref={coreRef}
        className={`relative flex items-center justify-center w-[min(156px,24dvh)] h-[min(156px,24dvh)] sm:w-52 sm:h-52 rounded-full transition-transform duration-150 will-change-transform ${
          !isActive ? "animate-orb-breathe" : ""
        }`}
        style={{
          background: palette.core,
          boxShadow: palette.shadow,
        }}
      >
        {/* Inner liquid specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-full opacity-75"
          style={{
            background:
              "radial-gradient(circle at 30% 22%, rgba(255,255,255,0.68) 0%, rgba(255,255,255,0.12) 28%, transparent 56%)",
          }}
        />
        {/* Secondary violet caustic rim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full animate-orb-spin-slow opacity-45"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, rgba(244,114,182,0.5) 85deg, transparent 170deg, rgba(167,139,250,0.45) 265deg, transparent 360deg)",
          }}
        />
        {/* Core crisp monogram */}
        <span className="relative z-10 font-display text-2xl sm:text-3xl font-semibold tracking-wider text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:scale-105">
          ZOYA
        </span>
      </div>
    </button>
  );
}
