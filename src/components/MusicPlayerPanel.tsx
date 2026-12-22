import { useEffect, useRef, useState } from "react";
import {
  Clock,
  ExternalLink,
  Gauge,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { PLAYBACK_SPEEDS, type MusicTrack, type PlaybackSpeed } from "../types/zoya";

const QUICK_MOODS: Array<{ label: string; query: string }> = [
  { label: "राधा रानी भजन", query: "Radha Rani bhajan devotional" },
  { label: "भक्ति गीत", query: "Hindi bhakti song devotional" },
  { label: "पवन सिंह", query: "Pawan Singh hit song" },
  { label: "भोजपुरी", query: "Bhojpuri hit song" },
  { label: "हिंदी गाने", query: "Hindi hit romantic song" },
  { label: "सैड सॉन्ग", query: "Hindi sad song" },
];

const SPEED_LABELS: Record<PlaybackSpeed, string> = {
  0.5: "0.5x बहुत स्लो",
  0.75: "0.75x स्लो",
  1: "1x नॉर्मल",
  1.25: "1.25x थोड़ा तेज",
  1.5: "1.5x तेज",
  2: "2x बहुत तेज",
};

export interface MusicPlayerState {
  query: string;
  tracks: MusicTrack[];
  currentIndex: number;
  isPlaying: boolean;
  volume: number; // 0..100
  isMuted: boolean;
  lastVolumeBeforeMute: number;
  playbackRate: PlaybackSpeed;
  availableRates: number[];
  playerReady: boolean;
  controlNotice: string | null;
  loading: boolean;
  error: string | null;
  chromeSearchUrl: string;
  /** Incremented whenever an explicit stop command runs */
  stopSignal: number;
  /** Epoch ms when sleep timer will stop playback, or null */
  sleepTimerEndsAt: number | null;
}

interface MusicPlayerPanelProps {
  music: MusicPlayerState;
  onSearch: (query: string) => Promise<void>;
  onSelectTrack: (index: number) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onNext: () => void;
  onPrev: () => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onPlaybackRateChange: (rate: PlaybackSpeed) => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onClearPlayer: () => void;
}

export function MusicPlayerPanel({
  music,
  onSearch,
  onSelectTrack,
  onTogglePlay,
  onStop,
  onNext,
  onPrev,
  onVolumeChange,
  onToggleMute,
  onPlaybackRateChange,
  onSetSleepTimer,
  onClearPlayer,
}: MusicPlayerPanelProps) {
  const [input, setInput] = useState(music.query);
  const currentTrack = music.tracks[music.currentIndex] || null;
  const effectiveVolume = music.isMuted ? 0 : music.volume;

  useEffect(() => {
    if (music.query) setInput(music.query);
  }, [music.query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    void onSearch(input.trim());
  };

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h2 className="text-lg font-semibold text-white">जोया स्मार्ट म्यूज़िक प्लेयर</h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          आवाज़ से गाना चलाएं, रोकें, स्पीड (0.5x–2x) और वॉल्यूम (0–100%) अलग-अलग नियंत्रित करें।
        </p>
      </div>

      {/* Search Form */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="गाना, भजन या कलाकार खोजें (जैसे: राधा रानी भजन)..."
            className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={music.loading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-fuchsia-600 px-4 py-2.5 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
        >
          {music.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "खोजें"}
        </button>
      </form>

      {/* Quick Mood Chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_MOODS.map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={() => {
              setInput(m.query);
              void onSearch(m.query);
            }}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-purple-100 hover:border-pink-400/40 hover:bg-pink-500/15 transition-colors cursor-pointer"
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Status / Error */}
      {music.error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <span>{music.error}</span>
          {music.chromeSearchUrl && (
            <a
              href={music.chromeSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-white underline"
            >
              Chrome/YouTube में खोलें
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {/* Now Playing Card with independent Transport, Speed & Volume Controls */}
      {currentTrack && (
        <div className="rounded-2xl border border-pink-400/25 bg-gradient-to-br from-fuchsia-950/60 via-zinc-950/80 to-violet-950/50 p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={currentTrack.thumbnailUrl}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                className="h-14 w-20 rounded-xl object-cover shrink-0 border border-white/10"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{currentTrack.title}</p>
                <p className="text-xs text-purple-200/70 truncate">
                  {currentTrack.artist}
                  {currentTrack.duration ? ` · ${currentTrack.duration}` : ""}
                </p>
                <p className="mt-0.5 text-[10px] text-amber-200/80">
                  {currentTrack.embeddable
                    ? music.isPlaying
                      ? `सक्रिय · ${music.playbackRate}x · आवाज़ ${effectiveVolume}%`
                      : "पॉज़ है — प्ले दबाएं या बोलें 'गाना फिर चलाओ'"
                    : "यह गाना एम्बेड के लिए सीमित है — Chrome/YouTube में खोलें"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearPlayer}
              aria-label="प्लेयर बंद करें"
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {music.controlNotice && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-100">
              {music.controlNotice}
            </div>
          )}

          {/* Transport Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onPrev}
                disabled={music.tracks.length <= 1}
                aria-label="पिछला गाना"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={music.isPlaying ? "पॉज़" : "प्ले"}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-r from-pink-500 to-fuchsia-600 text-white shadow-lg hover:brightness-110 cursor-pointer"
              >
                {music.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={onStop}
                aria-label="गाना बंद करें"
                title="Stop"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
              <button
                type="button"
                onClick={onNext}
                disabled={music.tracks.length <= 1}
                aria-label="अगला गाना"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            <a
              href={currentTrack.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-white hover:bg-white/10"
            >
              Chrome/YouTube
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* Separate Playback Speed Control (0.5x – 2x) */}
          <div className="space-y-2 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-pink-100">
                <Gauge className="h-3.5 w-3.5 text-pink-300" />
                प्लेबैक स्पीड (पिच सुरक्षित)
              </span>
              <span className="tabular-nums text-amber-200">{music.playbackRate}x</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {PLAYBACK_SPEEDS.map((rate) => {
                const active = music.playbackRate === rate;
                const unsupported =
                  music.availableRates.length > 0 && !music.availableRates.includes(rate);
                return (
                  <button
                    key={rate}
                    type="button"
                    disabled={unsupported}
                    title={SPEED_LABELS[rate]}
                    onClick={() => onPlaybackRateChange(rate)}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium tabular-nums transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      active
                        ? "border-amber-300/70 bg-amber-400/25 text-white"
                        : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]"
                    }`}
                  >
                    {rate}x
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-zinc-400">{SPEED_LABELS[music.playbackRate]}</p>
          </div>

          {/* Separate Volume Control (0–100% + Mute/Unmute) */}
          <div className="space-y-2 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-purple-100">
                {music.isMuted || music.volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5 text-rose-300" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
                )}
                प्लेयर आवाज़ (Volume)
              </span>
              <span className="tabular-nums text-zinc-200">
                {music.isMuted ? "Mute (0%)" : `${music.volume}%`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleMute}
                className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer shrink-0"
              >
                {music.isMuted ? "Unmute" : "Mute"}
              </button>
              <button
                type="button"
                onClick={() => onVolumeChange(Math.max(0, music.volume - 10))}
                className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer shrink-0 tabular-nums"
              >
                -10%
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={effectiveVolume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="प्लेयर वॉल्यूम"
                className="flex-1 accent-pink-500 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => onVolumeChange(Math.min(100, (music.isMuted ? music.lastVolumeBeforeMute : music.volume) + 10))}
                className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer shrink-0 tabular-nums"
              >
                +10%
              </button>
            </div>
          </div>

          {/* Sleep Timer (e.g. "30 मिनट बाद गाना बंद करो") */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-200">
              <Clock className="h-3.5 w-3.5 text-indigo-300" />
              स्लीप टाइमर
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {[null, 15, 30, 60].map((m) => {
                const active = m === null ? !music.sleepTimerEndsAt : false;
                return (
                  <button
                    key={String(m)}
                    type="button"
                    onClick={() => onSetSleepTimer(m)}
                    className={`rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                      active
                        ? "border-indigo-300/60 bg-indigo-500/25 text-white"
                        : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    {m === null ? "बंद" : `${m}m`}
                  </button>
                );
              })}
              {music.sleepTimerEndsAt && (
                <span className="ml-1 text-[10px] text-amber-200 tabular-nums">
                  ({Math.max(1, Math.ceil((music.sleepTimerEndsAt - Date.now()) / 60_000))}m बाकी)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Search Results List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-purple-200/75">
            {music.tracks.length > 0 ? `खोज परिणाम (${music.tracks.length})` : "गाने खोजें"}
          </span>
          {music.chromeSearchUrl && music.tracks.length > 0 && (
            <a
              href={music.chromeSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-pink-300 hover:underline"
            >
              YouTube पर और देखें
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        {music.loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] py-10 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-pink-400" />
            असली गाने खोजे जा रहे हैं...
          </div>
        ) : music.tracks.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center space-y-2">
            <Music className="w-8 h-8 text-pink-300/60 mx-auto" />
            <p className="text-xs text-zinc-300">ऊपर कोई भी भजन या गाना चुनें, या जोया से कहें:</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              “जोया, राधा रानी का भजन चलाओ” · “गाना स्लो करो” · “आवाज़ 20% कम करो” · “अगला गाना चलाओ”
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {music.tracks.map((track, idx) => {
              const active = idx === music.currentIndex;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectTrack(idx)}
                  className={`w-full flex items-center gap-3 rounded-2xl border p-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-pink-400/50 bg-pink-500/15"
                      : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"
                  }`}
                >
                  <div className="relative h-12 w-20 rounded-lg overflow-hidden shrink-0 bg-black/50">
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    {track.duration && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[9px] font-medium text-white tabular-nums">
                        {track.duration}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white line-clamp-2">{track.title}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400 truncate">{track.artist}</p>
                  </div>
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      active ? "bg-pink-500 text-white" : "bg-white/10 text-zinc-200"
                    }`}
                  >
                    {active && music.isPlaying ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5 ml-0.5" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <p className="text-[10px] leading-relaxed text-zinc-500">
        प्लेबैक स्पीड और वॉल्यूम आधिकारिक YouTube IFrame Player API द्वारा सीधे ZOYA के प्लेयर पर लागू होते हैं (स्पीड बदलने पर YouTube पिच को प्राकृतिक रखता है)। किसी बाहरी ऐप (जैसे Spotify या YouTube ऐप) का वॉल्यूम या स्पीड वेब ब्राउज़र से नियंत्रित नहीं किया जा सकता।
      </p>
    </div>
  );
}

/* ---------- Official YouTube IFrame Player API Loader ---------- */

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  setPlaybackRate: (rate: number) => void;
  getAvailablePlaybackRates: () => number[];
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onPlaybackRateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser required"));
  }
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube Player API failed to initialize."));
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error("Could not load YouTube IFrame API."));
      };
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

/* ---------- Persistent Embedded YouTube Mini-Player Bar ---------- */

interface MusicDockPlayerProps {
  music: MusicPlayerState;
  onTogglePlay: () => void;
  onStop: () => void;
  onNext: () => void;
  onPrev: () => void;
  onOpenPlayer: () => void;
  onClose: () => void;
  onPlayerMeta: (meta: {
    ready?: boolean;
    availableRates?: number[];
    notice?: string | null;
    isPlaying?: boolean;
    playbackRate?: PlaybackSpeed;
  }) => void;
}

export function MusicDockPlayer({
  music,
  onTogglePlay,
  onStop,
  onNext,
  onPrev,
  onOpenPlayer,
  onClose,
  onPlayerMeta,
}: MusicDockPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const currentTrack = music.tracks[music.currentIndex];
  const latestStateRef = useRef(music);
  latestStateRef.current = music;
  const onPlayerMetaRef = useRef(onPlayerMeta);
  onPlayerMetaRef.current = onPlayerMeta;

  // Create real YT.Player when the track changes
  useEffect(() => {
    if (!currentTrack || !containerRef.current) return;
    let cancelled = false;
    let instance: YTPlayerInstance | null = null;
    onPlayerMetaRef.current({ ready: false, availableRates: [], notice: null });

    const mountNode = document.createElement("div");
    mountNode.className = "h-full w-full";
    containerRef.current.innerHTML = "";
    containerRef.current.appendChild(mountNode);

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        instance = new YT.Player(mountNode, {
          videoId: currentTrack.videoId,
          host: "https://www.youtube-nocookie.com",
          playerVars: {
            autoplay: latestStateRef.current.isPlaying ? 1 : 0,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              const p = e.target;
              const rates = p.getAvailablePlaybackRates?.() || [];
              const st = latestStateRef.current;
              p.setVolume(st.volume);
              if (st.isMuted) p.mute();
              else p.unMute();
              if (rates.length === 0 || rates.includes(st.playbackRate)) {
                p.setPlaybackRate(st.playbackRate);
              }
              if (st.isPlaying) p.playVideo();
              onPlayerMetaRef.current({ ready: true, availableRates: rates, notice: null });
            },
            onStateChange: (e) => {
              if (cancelled) return;
              // 1 = PLAYING, 2 = PAUSED, 0 = ENDED
              if (e.data === 1) {
                onPlayerMetaRef.current({ isPlaying: true, notice: null });
              } else if (e.data === 2 || e.data === 0) {
                onPlayerMetaRef.current({ isPlaying: false });
              }
            },
            onPlaybackRateChange: (e) => {
              if (cancelled) return;
              const matched = PLAYBACK_SPEEDS.find((s) => s === e.data);
              if (matched) onPlayerMetaRef.current({ playbackRate: matched });
            },
            onError: () => {
              if (cancelled) return;
              onPlayerMetaRef.current({
                ready: false,
                isPlaying: false,
                notice: "इस वीडियो का एम्बेड प्लेबैक उपलब्ध नहीं है। Chrome/YouTube लिंक से खोलें।",
              });
            },
          },
        });
        playerRef.current = instance;
      })
      .catch(() => {
        if (!cancelled) {
          onPlayerMetaRef.current({
            ready: false,
            notice: "YouTube प्लेयर लोड नहीं हो सका। इंटरनेट जांचें या Chrome में खोलें।",
          });
        }
      });

    return () => {
      cancelled = true;
      playerRef.current = null;
      try {
        instance?.destroy();
      } catch {
        // ignore teardown errors
      }
    };
  }, [currentTrack?.videoId]);

  // Apply play/pause updates
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !music.playerReady) return;
    try {
      if (music.isPlaying) p.playVideo();
      else p.pauseVideo();
    } catch {
      // ignore timing edge cases
    }
  }, [music.isPlaying, music.playerReady]);

  // Apply explicit stop signal
  useEffect(() => {
    if (music.stopSignal === 0) return;
    const p = playerRef.current;
    if (!p || !music.playerReady) return;
    try {
      p.stopVideo();
    } catch {
      // ignore timing edge cases
    }
  }, [music.stopSignal, music.playerReady]);

  // Apply volume & mute independently from playback speed
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !music.playerReady) return;
    try {
      p.setVolume(music.volume);
      if (music.isMuted) p.mute();
      else p.unMute();
    } catch {
      // ignore timing edge cases
    }
  }, [music.volume, music.isMuted, music.playerReady]);

  // Apply pitch-preserved playback speed
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !music.playerReady) return;
    try {
      const rates = p.getAvailablePlaybackRates?.() || [];
      if (rates.length > 0 && !rates.includes(music.playbackRate)) {
        onPlayerMetaRef.current({
          notice: `इस वीडियो पर ${music.playbackRate}x स्पीड उपलब्ध नहीं है (उपलब्ध: ${rates.join("x, ")}x)।`,
        });
        return;
      }
      p.setPlaybackRate(music.playbackRate);
      onPlayerMetaRef.current({ notice: null });
    } catch {
      onPlayerMetaRef.current({
        notice: "प्लेबैक स्पीड बदलने में दिक्कत आई — कृपया प्ले शुरू होने के बाद फिर कोशिश करें।",
      });
    }
  }, [music.playbackRate, music.playerReady]);

  if (!currentTrack) return null;

  return (
    <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] left-2 right-2 sm:left-4 sm:right-auto sm:w-96 max-w-[calc(100vw-1rem)] z-40 rounded-2xl border border-pink-400/30 bg-[#120822]/95 backdrop-blur-xl shadow-2xl overflow-hidden">
      {/* Real Official YouTube IFrame Player API Container */}
      <div ref={containerRef} className="relative h-24 sm:h-28 w-full bg-black" />

      {/* Compact Control Strip */}
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={onOpenPlayer}
          className="min-w-0 flex-1 text-left cursor-pointer"
        >
          <p className="truncate text-xs font-semibold text-white">{currentTrack.title}</p>
          <p className="truncate text-[10px] text-purple-200/70 tabular-nums">
            {currentTrack.artist} · {music.playbackRate}x ·{" "}
            {music.isMuted ? "Mute" : `${music.volume}%`}
          </p>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            disabled={music.tracks.length <= 1}
            className="p-1.5 text-zinc-200 hover:text-white disabled:opacity-35 cursor-pointer"
            aria-label="पिछला"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-pink-600 text-white hover:bg-pink-500 cursor-pointer"
            aria-label={music.isPlaying ? "पॉज़" : "प्ले"}
          >
            {music.isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={onStop}
            className="p-1.5 text-rose-200 hover:text-rose-100 cursor-pointer"
            aria-label="गाना बंद करें"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={music.tracks.length <= 1}
            className="p-1.5 text-zinc-200 hover:text-white disabled:opacity-35 cursor-pointer"
            aria-label="अगला"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <a
            href={currentTrack.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 text-zinc-300 hover:text-white"
            aria-label="Chrome/YouTube में खोलें"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-rose-300 cursor-pointer"
            aria-label="म्यूज़िक बंद करें"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
