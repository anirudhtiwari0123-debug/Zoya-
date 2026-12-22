import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  ExternalLink,
  Instagram,
  Link2,
  Loader2,
  RefreshCw,
  TrendingUp,
  Youtube,
} from "lucide-react";
import { authFetch } from "../services/authClient";
import type { DashboardSection, UnifiedAnalyticsResponse } from "../types/zoya";

interface AnalyticsDashboardPanelProps {
  onNavigate: (section: DashboardSection) => void;
}

function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "उपलब्ध नहीं";
  return n.toLocaleString("en-IN");
}

export function AnalyticsDashboardPanel({ onNavigate }: AnalyticsDashboardPanelProps) {
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly">("monthly");
  const [data, setData] = useState<UnifiedAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (p: "daily" | "weekly" | "monthly") => {
    setLoading(true);
    setError(null);
    try {
      const resp = await authFetch(`/api/social/analytics/unified?period=${p}`);
      const json = (await resp.json()) as UnifiedAnalyticsResponse & { error?: string };
      if (!resp.ok) throw new Error(json.error || "रिपोर्ट लोड नहीं हो सकी।");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "एनालिटिक्स लोड करने में दिक्कत आई।");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(period);
  }, [period, load]);

  const metricCards = data
    ? [
        { label: "कुल Views", val: fmt(data.totals.views) },
        { label: "Likes", val: fmt(data.totals.likes) },
        { label: "Comments", val: fmt(data.totals.comments) },
        { label: "Shares", val: fmt(data.totals.shares) },
        { label: "Subscribers (YT)", val: fmt(data.totals.subscribers) },
        { label: "Followers (IG)", val: fmt(data.totals.followers) },
        { label: "Reach (IG)", val: fmt(data.totals.reach) },
        { label: "Impressions (IG)", val: fmt(data.totals.impressions) },
      ]
    : [];

  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">यूनिफाइड सोशल एनालिटिक्स</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Tech Chhotu Tiwari · Chhotu Vlogs 40 · Chhotu Vlogs 360 — केवल आधिकारिक API का वास्तविक डेटा।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(period)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          रिफ्रेश
        </button>
      </div>

      {/* Period Toggle */}
      <div className="flex items-center gap-2">
        {(
          [
            { id: "daily", label: "दैनिक (Daily)" },
            { id: "weekly", label: "साप्ताहिक (7 दिन)" },
            { id: "monthly", label: "मासिक (30 दिन)" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPeriod(item.id)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
              period === item.id
                ? "border-amber-300/45 bg-gradient-to-r from-fuchsia-600/35 to-amber-500/20 text-white"
                : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.02] py-12 text-xs text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-pink-400" />
          असली चैनल आंकड़े लोड हो रहे हैं...
        </div>
      ) : data && !data.anyConnected ? (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-6 text-center space-y-3">
          <BarChart3 className="w-9 h-9 text-amber-300/80 mx-auto" />
          <p className="text-sm font-medium text-white">अभी कोई सोशल अकाउंट कनेक्ट नहीं है</p>
          <p className="text-xs text-zinc-300 max-w-md mx-auto leading-relaxed">
            जोया कभी नकली या डेमो व्यूज़ नहीं दिखाती। अपने असली YouTube और Instagram आंकड़े देखने के लिए पहले <strong>Creator Studio</strong> में जाकर OAuth से अकाउंट जोड़ें।
          </p>
          <button
            type="button"
            onClick={() => onNavigate("social")}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Link2 className="h-3.5 w-3.5" />
            अकाउंट कनेक्ट करें
          </button>
        </div>
      ) : data ? (
        <>
          {/* Unified KPI Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {metricCards.map((c) => (
              <div key={c.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <p className="text-[11px] text-zinc-400">{c.label}</p>
                <p className="mt-1 text-base font-semibold text-white tabular-nums">{c.val}</p>
              </div>
            ))}
          </div>

          {/* Connected Accounts Breakdown */}
          <div className="grid gap-3 md:grid-cols-2">
            {data.youtube.map((yt) => {
              const maxViews = Math.max(1, ...yt.dailySeries.map((d) => d.views));
              return (
                <div key={yt.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Youtube className="h-4 w-4 text-red-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{yt.title}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{yt.handle || yt.channelId}</p>
                      </div>
                    </div>
                    {yt.channelUrl && (
                      <a
                        href={yt.channelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-red-300 hover:underline text-xs inline-flex items-center gap-1 shrink-0"
                      >
                        चैनल
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center text-xs">
                    <div className="rounded-xl bg-black/30 p-1.5 sm:p-2 min-w-0">
                      <div className="text-[10px] text-zinc-400 truncate">Subscribers</div>
                      <div className="font-semibold text-white tabular-nums truncate">{fmt(yt.subscriberCount)}</div>
                    </div>
                    <div className="rounded-xl bg-black/30 p-1.5 sm:p-2 min-w-0">
                      <div className="text-[10px] text-zinc-400 truncate">Views</div>
                      <div className="font-semibold text-white tabular-nums truncate">{fmt(yt.periodViews)}</div>
                    </div>
                    <div className="rounded-xl bg-black/30 p-1.5 sm:p-2 min-w-0">
                      <div className="text-[10px] text-zinc-400 truncate">Watch (मिनट)</div>
                      <div className="font-semibold text-white tabular-nums truncate">{fmt(yt.watchMinutes)}</div>
                    </div>
                  </div>
                  {yt.dailySeries.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] text-zinc-400">दैनिक Views ट्रेंड</p>
                      <div className="flex items-end gap-1 h-16">
                        {yt.dailySeries.slice(-14).map((d) => (
                          <div
                            key={d.date}
                            title={`${d.date}: ${d.views} views`}
                            className="flex-1 rounded-t bg-gradient-to-t from-red-600/80 to-pink-400/90"
                            style={{ height: `${Math.max(8, Math.round((d.views / maxViews) * 100))}%` }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {data.instagram.map((ig) => (
              <div key={ig.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Instagram className="h-4 w-4 text-pink-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{ig.name}</p>
                      <p className="text-[11px] text-zinc-400 truncate">@{ig.username}</p>
                    </div>
                  </div>
                  {ig.profileUrl && (
                    <a
                      href={ig.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-pink-300 hover:underline text-xs inline-flex items-center gap-1 shrink-0"
                    >
                      प्रोफ़ाइल
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center text-xs">
                  <div className="rounded-xl bg-black/30 p-1.5 sm:p-2 min-w-0">
                    <div className="text-[10px] text-zinc-400 truncate">Followers</div>
                    <div className="font-semibold text-white tabular-nums truncate">{fmt(ig.followersCount)}</div>
                  </div>
                  <div className="rounded-xl bg-black/30 p-1.5 sm:p-2 min-w-0">
                    <div className="text-[10px] text-zinc-400 truncate">Reach</div>
                    <div className="font-semibold text-white tabular-nums truncate">{fmt(ig.periodReach)}</div>
                  </div>
                  <div className="rounded-xl bg-black/30 p-1.5 sm:p-2 min-w-0">
                    <div className="text-[10px] text-zinc-400 truncate">Impressions</div>
                    <div className="font-semibold text-white tabular-nums truncate">{fmt(ig.periodImpressions)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Top Performing Content */}
          {data.topContent.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <TrendingUp className="h-4 w-4 text-amber-300" />
                सबसे अच्छा प्रदर्शन करने वाले वीडियो व रील्स
              </div>
              <div className="space-y-2">
                {data.topContent.slice(0, 8).map((item, idx) => (
                  <div
                    key={`${item.platform}_${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.thumbnailUrl && (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-10 w-16 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">{item.title}</p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {item.accountName} · Views: {fmt(item.views)} · Likes: {fmt(item.likes)} · Comments: {fmt(item.comments)}
                        </p>
                      </div>
                    </div>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-violet-300 shrink-0"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Honest API Notes */}
          {data.notes.length > 0 && (
            <div className="space-y-1 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] text-amber-200">
              {data.notes.map((n, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{n}</span>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
