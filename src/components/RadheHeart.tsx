interface RadheHeartProps {
  compact?: boolean;
  className?: string;
}

/**
 * Serene, luminous Radha Rani devotional emblem featuring an animated glowing heart
 * gracefully paired with "राधे राधे" in warm rose-pink and saffron-gold shimmer.
 */
export function RadheHeart({ compact = false, className = "" }: RadheHeartProps) {
  if (compact) {
    return (
      <div
        className={`inline-flex items-center gap-2 select-none ${className}`}
        aria-label="राधे राधे"
      >
        <div className="relative flex items-center justify-center w-8 h-8 animate-orb-breathe">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full blur-md opacity-70"
            style={{
              background:
                "radial-gradient(circle, rgba(244,114,182,0.85) 0%, rgba(251,191,36,0.45) 55%, transparent 80%)",
            }}
          />
          <svg
            viewBox="0 0 24 24"
            className="relative w-6 h-6 drop-shadow-[0_0_10px_rgba(244,114,182,0.75)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="radheHeartGradSmall" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="48%" stopColor="#f472b6" />
                <stop offset="100%" stopColor="#c026d3" />
              </linearGradient>
            </defs>
            <path
              fill="url(#radheHeartGradSmall)"
              d="M12 21.2s-7.4-4.7-9.6-9.1C.8 8.9 2.4 5 6.3 4.6c2-.2 3.8.8 5 2.4l.7 1 .7-1c1.2-1.6 3-2.6 5-2.4 3.9.4 5.5 4.3 3.9 7.5-2.2 4.4-9.6 9.1-9.6 9.1z"
            />
          </svg>
        </div>
        <span className="font-display text-sm font-semibold tracking-wide bg-gradient-to-r from-amber-200 via-pink-200 to-fuchsia-200 bg-clip-text text-transparent">
          राधे राधे
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center justify-center gap-2 sm:gap-3 px-3.5 sm:px-5 py-1.5 sm:py-2 max-w-full rounded-full border border-amber-200/20 bg-gradient-to-r from-fuchsia-950/45 via-rose-950/40 to-amber-950/35 backdrop-blur-md shadow-[0_0_32px_rgba(244,114,182,0.22)] select-none ${className}`}
      aria-label="राधे राधे"
    >
      {/* Animated glowing heart framing राधे राधे */}
      <div className="relative flex items-center justify-center w-7 h-7 sm:w-9 sm:h-9 animate-orb-breathe shrink-0">
        <span
          aria-hidden="true"
          className="absolute -inset-1 rounded-full blur-lg opacity-75"
          style={{
            background:
              "radial-gradient(circle, rgba(251,191,36,0.55) 0%, rgba(244,114,182,0.65) 48%, transparent 78%)",
          }}
        />
        <svg
          viewBox="0 0 24 24"
          className="relative w-6 h-6 sm:w-8 sm:h-8 drop-shadow-[0_0_12px_rgba(251,191,36,0.55)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="radheHeartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="45%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
          <path
            fill="url(#radheHeartGrad)"
            d="M12 21.3s-7.7-4.8-9.8-9.4C.6 8.5 2.4 4.5 6.4 4.2c2.1-.1 3.9.9 5 2.5l.6.9.6-.9c1.1-1.6 2.9-2.6 5-2.5 4 .3 5.8 4.3 4.2 7.7-2.1 4.6-9.8 9.4-9.8 9.4z"
          />
          <path
            fill="rgba(255,255,255,0.42)"
            d="M7.2 6.8c-1.5.1-2.5 1.3-2.5 2.7 0 .4.4.6.7.4.6-.5 1.3-1.4 2.2-1.8.4-.2.4-.9-.4-1.3z"
          />
        </svg>
      </div>

      <span className="font-display text-base sm:text-xl font-semibold tracking-wide bg-gradient-to-r from-amber-100 via-pink-100 to-rose-200 bg-clip-text text-transparent drop-shadow-[0_0_14px_rgba(244,114,182,0.4)] whitespace-nowrap">
        राधे राधे
      </span>
    </div>
  );
}
