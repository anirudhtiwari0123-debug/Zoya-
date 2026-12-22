import { useEffect, useRef } from "react";
import type { VoiceAssistantState } from "../types/zoya";

interface WaveformProps {
  state: VoiceAssistantState;
  getAudioLevels: () => { inLevel: number; outLevel: number; bins: number[] };
}

export function Waveform({ state, getAudioLevels }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bars = 32;
    const heights = new Float32Array(bars);
    let rafId = 0;
    let phase = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const { inLevel, outLevel, bins } = getAudioLevels();
      phase += state === "CONNECTING" || state === "THINKING" ? 0.11 : 0.06;

      const gap = w / bars;
      const barWidth = Math.max(2.5, gap * 0.48);
      const centerY = h / 2;

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      if (state === "ERROR") {
        grad.addColorStop(0, "rgba(244, 63, 94, 0.35)");
        grad.addColorStop(0.5, "rgba(251, 113, 133, 0.9)");
        grad.addColorStop(1, "rgba(244, 63, 94, 0.35)");
      } else {
        grad.addColorStop(0, "rgba(168, 85, 247, 0.32)");
        grad.addColorStop(0.35, "rgba(217, 70, 239, 0.88)");
        grad.addColorStop(0.5, "rgba(244, 114, 182, 0.96)");
        grad.addColorStop(0.65, "rgba(217, 70, 239, 0.88)");
        grad.addColorStop(1, "rgba(168, 85, 247, 0.32)");
      }

      ctx.fillStyle = grad;

      for (let i = 0; i < bars; i++) {
        const distFromCenter = Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
        const envelope = Math.cos(distFromCenter * Math.PI * 0.46);

        let target = 0.06;
        if (state === "SPEAKING") {
          const binVal = bins.length > 0 ? bins[Math.min(bins.length - 1, Math.floor((i / bars) * bins.length))] : 0;
          const wave = Math.sin(phase * 1.4 + i * 0.45) * 0.14;
          target = Math.max(0.1, (outLevel * 0.72 + binVal * 0.55 + Math.abs(wave)) * envelope);
        } else if (state === "LISTENING") {
          const wave = Math.abs(Math.sin(phase + i * 0.38)) * (0.14 + inLevel * 0.95);
          target = Math.max(0.08, wave * envelope);
        } else if (state === "CONNECTING" || state === "THINKING") {
          const ripple = (Math.sin(phase * 1.7 - i * 0.34) + 1) * 0.22;
          target = Math.max(0.08, ripple * envelope + 0.06);
        } else if (state === "IDLE") {
          const gentle = (Math.sin(phase * 0.55 + i * 0.28) + 1) * 0.05;
          target = Math.max(0.05, gentle * envelope + 0.04);
        }

        heights[i] += (target - heights[i]) * 0.22;
        const barH = Math.max(3, Math.min(h - 4, heights[i] * (h - 4)));
        const x = i * gap + (gap - barWidth) / 2;
        const y = centerY - barH / 2;
        const radius = Math.min(barWidth / 2, barH / 2);

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, radius);
        ctx.fill();
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [state, getAudioLevels]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="w-full max-w-xs sm:max-w-sm h-12 sm:h-14"
    />
  );
}
