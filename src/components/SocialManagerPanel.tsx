import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch } from "../services/authClient";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  Instagram,
  Link2,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  Video,
  X,
  Youtube,
} from "lucide-react";
import {
  addSocialLog,
  createId,
  deleteSocialDraft,
  listSocialDrafts,
  listSocialLogs,
  saveSocialDraft,
} from "../services/memoryStore";
import type {
  SocialActivityLog,
  SocialAgentPlan,
  SocialCommentItem,
  SocialContentDraft,
  SocialPlatform,
  SocialStatusResponse,
  SocialTab,
  UserProfile,
} from "../types/zoya";

interface SocialVideoItem {
  id: string;
  title: string;
  publishedAt?: string;
  thumbnailUrl?: string;
  privacyStatus: string;
  publishAt?: string;
  views: number;
  likes: number;
  comments: number;
  url: string;
}

interface SocialIgMediaItem {
  id: string;
  caption: string;
  mediaType: string;
  thumbnailUrl?: string;
  permalink?: string;
  timestamp?: string;
  likes: number | null;
  comments: number | null;
}

interface YouTubeAnalyticsData {
  available: boolean;
  unavailableReason?: string;
  range?: { startDate: string; endDate: string };
  metrics: {
    subscribers: number | null;
    totalViews: number | null;
    videoCount: number | null;
    views28d: number | null;
    watchTimeMinutes28d: number | null;
    avgViewDurationSec: number | null;
    likes28d: number | null;
    comments28d: number | null;
    subscribersGained28d: number | null;
  };
}

interface InstagramInsightsData {
  available: boolean;
  unavailableReason?: string;
  unavailableNote?: string;
  metrics: {
    followers: number | null;
    mediaCount: number | null;
    reachRecent: number | null;
    profileViewsRecent: number | null;
    watchTime: number | null;
  };
}

type ConfirmAction =
  | { kind: "youtube_upload"; channelName: string; title: string; summary: string }
  | { kind: "instagram_publish"; channelName: string; summary: string }
  | { kind: "comment_reply"; comment: SocialCommentItem; replyText: string }
  | { kind: "comment_delete"; comment: SocialCommentItem };

interface SocialManagerPanelProps {
  activeProfile: UserProfile;
  initialTab?: SocialTab;
  requestedChannel?: string;
  draftRefreshTick?: number;
  onStatusLoaded?: (status: SocialStatusResponse) => void;
}

const TAB_ITEMS: Array<{ id: SocialTab; label: string; icon: typeof Link2 }> = [
  { id: "accounts", label: "चैनल", icon: Link2 },
  { id: "publish", label: "अपलोड व कैलेंडर", icon: Upload },
  { id: "comments", label: "कमेंट्स", icon: MessageSquare },
  { id: "analytics", label: "रिपोर्ट", icon: BarChart3 },
  { id: "agent", label: "एजेंट व लॉग", icon: Bot },
];

const CATEGORY_STYLE: Record<string, { label: string; cls: string }> = {
  praise: { label: "सराहना", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  question: { label: "सवाल", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  suggestion: { label: "सुझाव", cls: "bg-violet-500/15 text-violet-300 border-violet-500/30" },
  spam: { label: "स्पैम", cls: "bg-rose-500/20 text-rose-300 border-rose-500/40" },
  unwanted: { label: "अवांछित", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  neutral: { label: "सामान्य", cls: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30" },
};

function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "उपलब्ध नहीं";
  return n.toLocaleString("en-IN");
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export function SocialManagerPanel({
  activeProfile,
  initialTab = "accounts",
  requestedChannel,
  draftRefreshTick = 0,
  onStatusLoaded,
}: SocialManagerPanelProps) {
  const [tab, setTab] = useState<SocialTab>(initialTab);
  const [status, setStatus] = useState<SocialStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [banner, setBanner] = useState<{ kind: "info" | "error" | "success"; text: string } | null>(null);
  const [connectingKey, setConnectingKey] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Local persistent drafts & logs (IndexedDB)
  const [drafts, setDrafts] = useState<SocialContentDraft[]>([]);
  const [logs, setLogs] = useState<SocialActivityLog[]>([]);

  // Composer state
  const [platform, setPlatform] = useState<SocialPlatform>("youtube");
  const [channelName, setChannelName] = useState("Tech Chhotu Tiwari");
  const [format, setFormat] = useState<"video" | "short" | "reel" | "image">("video");
  const [topic, setTopic] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [caption, setCaption] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [hashtagsText, setHashtagsText] = useState("");
  const [privacyStatus, setPrivacyStatus] = useState<"private" | "unlisted" | "public">("private");
  const [scheduledFor, setScheduledFor] = useState("");
  const [igMediaUrl, setIgMediaUrl] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [preparingAi, setPreparingAi] = useState(false);
  const [submittingPublish, setSubmittingPublish] = useState(false);
  const [aiTips, setAiTips] = useState<{ hookLine?: string; thumbnailIdea?: string; bestTimeHint?: string } | null>(null);

  // Comments state
  const [comments, setComments] = useState<SocialCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [classifyingComments, setClassifyingComments] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Analytics & real media state
  const [ytVideos, setYtVideos] = useState<SocialVideoItem[]>([]);
  const [ytAnalytics, setYtAnalytics] = useState<YouTubeAnalyticsData | null>(null);
  const [igMedia, setIgMedia] = useState<SocialIgMediaItem[]>([]);
  const [igInsights, setIgInsights] = useState<InstagramInsightsData | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [selectedYtAccountId, setSelectedYtAccountId] = useState<string>("");
  const [selectedIgAccountId, setSelectedIgAccountId] = useState<string>("");

  // Autonomous agent state
  const [agentPlan, setAgentPlan] = useState<SocialAgentPlan | null>(null);
  const [runningAgent, setRunningAgent] = useState(false);

  // Mandatory explicit confirmation modal
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // OAuth popup refs
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (requestedChannel) {
      setChannelName(requestedChannel);
      if (/vlogs/i.test(requestedChannel)) {
        setPlatform("instagram");
        setFormat("reel");
      } else {
        setPlatform("youtube");
        setFormat("video");
      }
    }
  }, [requestedChannel]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const refreshLocalData = useCallback(async () => {
    const [d, l] = await Promise.all([
      listSocialDrafts(activeProfile.id).catch(() => []),
      listSocialLogs(activeProfile.id).catch(() => []),
    ]);
    setDrafts(d);
    setLogs(l);
  }, [activeProfile.id]);

  const refreshStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const resp = await authFetch("/api/social/status", { credentials: "include" });
      if (!resp.ok) throw new Error("Unable to check social account status.");
      const data = (await resp.json()) as SocialStatusResponse;
      setStatus(data);
      onStatusLoaded?.(data);
      if (data.connected.youtube.length > 0 && !selectedYtAccountId) {
        setSelectedYtAccountId(data.connected.youtube[0].id);
      }
      if (data.connected.instagram.length > 0 && !selectedIgAccountId) {
        setSelectedIgAccountId(data.connected.instagram[0].id);
      }
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to load social status.",
      });
    } finally {
      setLoadingStatus(false);
    }
  }, [onStatusLoaded, selectedIgAccountId, selectedYtAccountId]);

  useEffect(() => {
    void refreshStatus();
    void refreshLocalData();
  }, [refreshStatus, refreshLocalData, draftRefreshTick]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        setConnectingKey(null);
        const prov = event.data.provider === "instagram" ? "Instagram" : "YouTube";
        setBanner({ kind: "success", text: `${prov} अकाउंट सफलतापूर्वक कनेक्ट हो गया!` });
        void refreshStatus();
        void addSocialLog({
          userId: activeProfile.id,
          platform: event.data.provider === "instagram" ? "instagram" : "youtube",
          channelName: prov,
          action: `${prov} OAuth से सुरक्षित रूप से कनेक्ट हुआ।`,
          status: "completed",
        }).then(refreshLocalData);
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setConnectingKey(null);
        setBanner({
          kind: "error",
          text: event.data.error || "अकाउंट कनेक्ट नहीं हो सका। कृपया दोबारा प्रयास करें।",
        });
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      stopPolling();
    };
  }, [activeProfile.id, refreshLocalData, refreshStatus]);

  const startOAuth = async (targetPlatform: SocialPlatform, presetId?: string, keyLabel?: string) => {
    setBanner(null);
    const key = keyLabel || presetId || targetPlatform;
    setConnectingKey(key);
    try {
      const qs = presetId ? `?presetId=${encodeURIComponent(presetId)}` : "";
      const resp = await authFetch(`/api/auth/${targetPlatform}/url${qs}`, { credentials: "include" });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || `${targetPlatform} OAuth अभी कॉन्फ़िगर नहीं है।`);
      }

      // Must open provider's authorization URL directly from click handler
      const popup = window.open(data.url, "zoya_oauth_popup", "width=600,height=720");
      if (!popup) {
        setConnectingKey(null);
        setBanner({
          kind: "error",
          text: "कृपया इस साइट के लिए पॉपअप अनुमति (Allow Popups) चालू करें ताकि अकाउंट कनेक्ट हो सके।",
        });
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingKey(null);
        // Re-check status in case COOP severed window.opener
        void refreshStatus();
      }, 500);
    } catch (err) {
      setConnectingKey(null);
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "OAuth शुरू नहीं हो सका।" });
    }
  };

  const handleDisconnect = async (targetPlatform: SocialPlatform, accountId: string, label: string) => {
    try {
      const resp = await authFetch("/api/social/disconnect", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: targetPlatform, accountId }),
      });
      if (!resp.ok) throw new Error("Disconnect failed.");
      setBanner({ kind: "info", text: `${label} डिस्कनेक्ट हो गया।` });
      await addSocialLog({
        userId: activeProfile.id,
        platform: targetPlatform,
        channelName: label,
        action: "अकाउंट डिस्कनेक्ट किया गया।",
        status: "info",
      });
      await refreshStatus();
      await refreshLocalData();
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "डिस्कनेक्ट नहीं हो सका।" });
    }
  };

  const handleCopy = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedUrl(val);
      window.setTimeout(() => setCopiedUrl(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePrepareWithAI = async () => {
    if (!topic.trim()) {
      setBanner({ kind: "error", text: "पहले वीडियो या रील का विषय (Topic) लिखें।" });
      return;
    }
    setPreparingAi(true);
    setBanner(null);
    try {
      const resp = await authFetch("/api/social/prepare-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          channelName,
          format,
          topic: topic.trim(),
          language: activeProfile.preferredLanguage,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "कंटेंट तैयार नहीं हो सका।");
      setTitle(data.title || "");
      setDescription(data.description || "");
      setCaption(data.caption || "");
      setTagsText(Array.isArray(data.tags) ? data.tags.join(", ") : "");
      setHashtagsText(
        Array.isArray(data.hashtags)
          ? data.hashtags.map((h: string) => (h.startsWith("#") ? h : `#${h}`)).join(" ")
          : "",
      );
      setAiTips({
        hookLine: data.hookLine,
        thumbnailIdea: data.thumbnailIdea,
        bestTimeHint: data.bestTimeHint,
      });
      setBanner({ kind: "success", text: "जोया ने शीर्षक, कैप्शन और हैशटैग तैयार कर दिए! पहले जांच लें।" });
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "AI तैयारी विफल रही।" });
    } finally {
      setPreparingAi(false);
    }
  };

  const handleSaveDraft = async (nextStatus: SocialContentDraft["status"] = "pending_approval") => {
    const cleanTitle = title.trim() || topic.trim() || `${channelName} ${format}`;
    const now = Date.now();
    const draft: SocialContentDraft = {
      id: activeDraftId || createId("draft"),
      userId: activeProfile.id,
      platform,
      channelName,
      format,
      title: cleanTitle,
      description: description.trim(),
      caption: caption.trim(),
      tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
      hashtags: hashtagsText.split(/\s+/).map((h) => h.trim()).filter(Boolean),
      mediaUrl: igMediaUrl.trim() || undefined,
      privacyStatus,
      scheduledFor: scheduledFor.trim() || undefined,
      status: scheduledFor.trim() ? "scheduled" : nextStatus,
      source: "manual",
      createdAt: now,
      updatedAt: now,
    };
    await saveSocialDraft(draft);
    await addSocialLog({
      userId: activeProfile.id,
      platform,
      channelName,
      action: scheduledFor.trim()
        ? `शेड्यूल ड्राफ्ट सेव हुआ: "${cleanTitle}" (${scheduledFor})`
        : `पेंडिंग ड्राफ्ट सेव हुआ: "${cleanTitle}"`,
      status: "pending_approval",
    });
    setActiveDraftId(draft.id);
    setBanner({ kind: "success", text: "ड्राफ्ट कैलेंडर में सेव हो गया (पब्लिश से पहले आपकी पुष्टि ज़रूरी है)।" });
    await refreshLocalData();
  };

  const loadDraftIntoComposer = (d: SocialContentDraft) => {
    setActiveDraftId(d.id);
    setPlatform(d.platform);
    setChannelName(d.channelName);
    setFormat(d.format);
    setTitle(d.title);
    setDescription(d.description);
    setCaption(d.caption);
    setTagsText(d.tags.join(", "));
    setHashtagsText(d.hashtags.join(" "));
    setIgMediaUrl(d.mediaUrl || "");
    setPrivacyStatus(d.privacyStatus || "private");
    setScheduledFor(d.scheduledFor || "");
    setTab("publish");
  };

  const requestPublishConfirmation = () => {
    if (platform === "youtube") {
      if (!status?.connected.youtube.length) {
        setBanner({ kind: "error", text: "पहले YouTube अकाउंट कनेक्ट करें।" });
        return;
      }
      if (!videoFile) {
        setBanner({ kind: "error", text: "YouTube अपलोड के लिए वीडियो फ़ाइल चुनें।" });
        return;
      }
      if (!title.trim()) {
        setBanner({ kind: "error", text: "वीडियो का शीर्षक (Title) आवश्यक है।" });
        return;
      }
      setConfirmAction({
        kind: "youtube_upload",
        channelName,
        title: title.trim(),
        summary: `Visibility: ${scheduledFor ? `Scheduled (${scheduledFor}) as Private until publish` : privacyStatus}${format === "short" ? " • YouTube Short" : ""}`,
      });
    } else {
      if (!status?.connected.instagram.length) {
        setBanner({ kind: "error", text: "पहले Instagram अकाउंट कनेक्ट करें।" });
        return;
      }
      if (!igMediaUrl.trim().startsWith("https://")) {
        setBanner({
          kind: "error",
          text: "Instagram Graph API के लिए पब्लिक HTTPS मीडिया URL आवश्यक है।",
        });
        return;
      }
      setConfirmAction({
        kind: "instagram_publish",
        channelName,
        summary: `${format === "image" ? "Instagram Image Post" : "Instagram Reel"} • Caption: ${(caption || title).slice(0, 80)}`,
      });
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    setBanner(null);
    try {
      if (confirmAction.kind === "youtube_upload" && videoFile) {
        setSubmittingPublish(true);
        const fd = new FormData();
        fd.append("confirmed", "true");
        fd.append("accountId", selectedYtAccountId || status?.connected.youtube[0]?.id || "");
        fd.append("title", title.trim());
        fd.append("description", description.trim());
        fd.append("tags", tagsText);
        fd.append("isShort", String(format === "short"));
        fd.append("privacyStatus", privacyStatus);
        if (scheduledFor) fd.append("publishAt", new Date(scheduledFor).toISOString());
        fd.append("video", videoFile);
        if (thumbFile) fd.append("thumbnail", thumbFile);

        const resp = await authFetch("/api/social/youtube/upload", {
          method: "POST",
          credentials: "include",
          body: fd,
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "YouTube अपलोड विफल रहा।");
        if (activeDraftId) {
          const existing = drafts.find((d) => d.id === activeDraftId);
          if (existing) {
            await saveSocialDraft({
              ...existing,
              status: scheduledFor ? "scheduled" : "published",
              publishedUrl: data.url,
            });
          }
        }
        await addSocialLog({
          userId: activeProfile.id,
          platform: "youtube",
          channelName: confirmAction.channelName,
          action: `वीडियो अपलोड हुआ: "${confirmAction.title}" (${data.privacyStatus})`,
          status: "completed",
        });
        setVideoFile(null);
        setThumbFile(null);
        setBanner({
          kind: "success",
          text: `YouTube पर सफलतापूर्वक अपलोड हो गया! ${data.thumbnailNote || ""}`,
        });
        await refreshLocalData();
      } else if (confirmAction.kind === "instagram_publish") {
        setSubmittingPublish(true);
        const fullCaption = [caption.trim() || title.trim(), hashtagsText.trim()].filter(Boolean).join("\n\n");
        const resp = await authFetch("/api/social/instagram/publish", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirmed: true,
            accountId: selectedIgAccountId || status?.connected.instagram[0]?.id || "",
            mediaType: format === "image" ? "IMAGE" : "REELS",
            mediaUrl: igMediaUrl.trim(),
            caption: fullCaption,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "Instagram पब्लिश विफल रहा।");
        if (activeDraftId) {
          const existing = drafts.find((d) => d.id === activeDraftId);
          if (existing) {
            await saveSocialDraft({ ...existing, status: "published" });
          }
        }
        await addSocialLog({
          userId: activeProfile.id,
          platform: "instagram",
          channelName: confirmAction.channelName,
          action: `Instagram ${format === "image" ? "पोस्ट" : "रील"} पब्लिश हुई।`,
          status: "completed",
        });
        setBanner({ kind: "success", text: "Instagram पर सफलतापूर्वक पब्लिश हो गया!" });
        await refreshLocalData();
      } else if (confirmAction.kind === "comment_reply") {
        const { comment, replyText } = confirmAction;
        const endpoint =
          comment.platform === "youtube"
            ? "/api/social/youtube/comments/reply"
            : "/api/social/instagram/comments/reply";
        const body =
          comment.platform === "youtube"
            ? { confirmed: true, accountId: comment.accountId, parentId: comment.id, text: replyText }
            : { confirmed: true, accountId: comment.accountId, commentId: comment.id, text: replyText };
        const resp = await fetch(endpoint, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "जवाब भेजा नहीं जा सका।");
        await addSocialLog({
          userId: activeProfile.id,
          platform: comment.platform,
          channelName: comment.accountName,
          action: `${comment.authorName} के कमेंट पर स्वीकृत जवाब भेजा गया।`,
          status: "completed",
        });
        setReplyDrafts((prev) => ({ ...prev, [comment.id]: "" }));
        setBanner({ kind: "success", text: "कमेंट का जवाब सफलतापूर्वक पोस्ट हो गया!" });
        await refreshLocalData();
      } else if (confirmAction.kind === "comment_delete") {
        const { comment } = confirmAction;
        const resp = await authFetch(`/api/social/youtube/comments/${encodeURIComponent(comment.id)}`, {
          method: "DELETE",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmed: true, accountId: comment.accountId }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || "कमेंट डिलीट नहीं हो सका।");
        setComments((prev) => prev.filter((c) => c.id !== comment.id));
        await addSocialLog({
          userId: activeProfile.id,
          platform: "youtube",
          channelName: comment.accountName,
          action: `${comment.authorName} का अवांछित कमेंट आपकी अनुमति से हटाया गया।`,
          status: "completed",
        });
        setBanner({ kind: "success", text: "कमेंट हटा दिया गया।" });
        await refreshLocalData();
      }
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "कार्रवाई विफल रही।" });
    } finally {
      setConfirmBusy(false);
      setSubmittingPublish(false);
      setConfirmAction(null);
    }
  };

  const fetchAllComments = useCallback(async () => {
    if (!status) return;
    setLoadingComments(true);
    setBanner(null);
    try {
      const collected: SocialCommentItem[] = [];
      for (const yt of status.connected.youtube) {
        const resp = await authFetch(`/api/social/youtube/comments?accountId=${encodeURIComponent(yt.id)}`, {
          credentials: "include",
        });
        if (resp.ok) {
          const data = (await resp.json()) as { comments?: SocialCommentItem[] };
          if (data.comments) collected.push(...data.comments);
        }
      }
      for (const ig of status.connected.instagram) {
        const resp = await authFetch(`/api/social/instagram/comments?accountId=${encodeURIComponent(ig.id)}`, {
          credentials: "include",
        });
        if (resp.ok) {
          const data = (await resp.json()) as { comments?: SocialCommentItem[] };
          if (data.comments) collected.push(...data.comments);
        }
      }
      setComments(collected);
      if (collected.length === 0 && (status.connected.youtube.length > 0 || status.connected.instagram.length > 0)) {
        setBanner({ kind: "info", text: "अभी कोई नया कमेंट नहीं मिला।" });
      }
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "कमेंट्स लोड नहीं हो सके।" });
    } finally {
      setLoadingComments(false);
    }
  }, [status]);

  const handleClassifyComments = async () => {
    if (comments.length === 0) return;
    setClassifyingComments(true);
    try {
      const resp = await authFetch("/api/social/classify-comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          comments: comments.map((c) => ({ id: c.id, authorName: c.authorName, text: c.text })),
        }),
      });
      const data = (await resp.json()) as {
        classifications?: Array<{
          id: string;
          category: SocialCommentItem["category"];
          isFlagged: boolean;
          reason?: string;
          suggestedReply: string;
        }>;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || "वर्गीकरण विफल रहा।");
      const map = new Map((data.classifications || []).map((x) => [x.id, x]));
      setComments((prev) =>
        prev.map((c) => {
          const hit = map.get(c.id);
          return hit
            ? {
                ...c,
                category: hit.category,
                isFlagged: hit.isFlagged,
                flagReason: hit.reason,
                suggestedReply: hit.suggestedReply,
              }
            : c;
        }),
      );
      setReplyDrafts((prev) => {
        const next = { ...prev };
        for (const hit of data.classifications || []) {
          if (!next[hit.id] && hit.suggestedReply && !hit.isFlagged) {
            next[hit.id] = hit.suggestedReply;
          }
        }
        return next;
      });
      setBanner({ kind: "success", text: "AI ने कमेंट्स की जांच कर ली। जवाब भेजने से पहले आपकी अनुमति ज़रूरी है।" });
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "AI जांच विफल रही।" });
    } finally {
      setClassifyingComments(false);
    }
  };

  const fetchAnalytics = useCallback(async () => {
    if (!status) return;
    setLoadingAnalytics(true);
    try {
      const ytId = selectedYtAccountId || status.connected.youtube[0]?.id;
      if (ytId) {
        const [vRes, aRes] = await Promise.all([
          authFetch(`/api/social/youtube/videos?accountId=${encodeURIComponent(ytId)}`, { credentials: "include" }),
          authFetch(`/api/social/youtube/analytics?accountId=${encodeURIComponent(ytId)}`, { credentials: "include" }),
        ]);
        if (vRes.ok) {
          const vd = await vRes.json();
          setYtVideos(vd.videos || []);
        }
        if (aRes.ok) {
          setYtAnalytics(await aRes.json());
        }
      } else {
        setYtVideos([]);
        setYtAnalytics(null);
      }

      const igId = selectedIgAccountId || status.connected.instagram[0]?.id;
      if (igId) {
        const [mRes, iRes] = await Promise.all([
          authFetch(`/api/social/instagram/media?accountId=${encodeURIComponent(igId)}`, { credentials: "include" }),
          authFetch(`/api/social/instagram/insights?accountId=${encodeURIComponent(igId)}`, { credentials: "include" }),
        ]);
        if (mRes.ok) {
          const md = await mRes.json();
          setIgMedia(md.media || []);
        }
        if (iRes.ok) {
          setIgInsights(await iRes.json());
        }
      } else {
        setIgMedia([]);
        setIgInsights(null);
      }
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "रिपोर्ट लोड नहीं हो सकी।" });
    } finally {
      setLoadingAnalytics(false);
    }
  }, [selectedIgAccountId, selectedYtAccountId, status]);

  useEffect(() => {
    if (tab === "analytics" && status && (status.connected.youtube.length > 0 || status.connected.instagram.length > 0)) {
      void fetchAnalytics();
    }
    if (tab === "comments" && status && (status.connected.youtube.length > 0 || status.connected.instagram.length > 0)) {
      void fetchAllComments();
    }
  }, [tab, status, fetchAnalytics, fetchAllComments]);

  const handleRunAutonomousAgent = async () => {
    setRunningAgent(true);
    setBanner(null);
    try {
      const pendingDrafts = drafts
        .filter((d) => d.status !== "published")
        .map((d) => ({ channel: d.channelName, platform: d.platform, title: d.title, status: d.status, scheduledFor: d.scheduledFor }));
      const recentPerformance = ytVideos.slice(0, 5).map((v) => ({
        platform: "youtube",
        title: v.title,
        views: v.views,
        likes: v.likes,
        comments: v.comments,
      }));
      const resp = await authFetch("/api/social/agent-plan", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingDrafts, recentPerformance }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "एजेंट प्लान तैयार नहीं हो सका।");
      setAgentPlan({ ...data, generatedAt: Date.now() });
      await addSocialLog({
        userId: activeProfile.id,
        platform: "all",
        channelName: "All Channels",
        action: `ऑटोनॉमस एजेंट ने आज का कार्य प्लान तैयार किया (${data.recommendedChannel})।`,
        status: "info",
      });
      await refreshLocalData();
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof Error ? err.message : "एजेंट त्रुटि।" });
    } finally {
      setRunningAgent(false);
    }
  };

  const anyConnected =
    Boolean(status && (status.connected.youtube.length > 0 || status.connected.instagram.length > 0));

  return (
    <div className="space-y-5 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">सोशल मीडिया मैनेजर</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Tech Chhotu Tiwari · Chhotu Vlogs 40 · Chhotu Vlogs 360 — आपकी अनुमति के बिना कोई सार्वजनिक पोस्ट या जवाब नहीं।
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshStatus()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? "animate-spin" : ""}`} />
          रिफ्रेश
        </button>
      </div>

      {/* Security reminder strip */}
      <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
        <span>सुरक्षित OAuth 2.0: ZOYA कभी पासवर्ड या OTP नहीं मांगती। हर अपलोड, जवाब और डिलीट के लिए आपकी ऑन-स्क्रीन पुष्टि ज़रूरी है।</span>
      </div>

      {banner && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-xs ${
            banner.kind === "error"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
              : banner.kind === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-violet-500/30 bg-violet-500/10 text-violet-200"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TAB_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                active
                  ? "border-violet-400/50 bg-violet-500/20 text-white"
                  : "border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
              {item.id === "publish" && drafts.filter((d) => d.status === "pending_approval" || d.status === "scheduled").length > 0 && (
                <span className="ml-1 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-200">
                  {drafts.filter((d) => d.status === "pending_approval" || d.status === "scheduled").length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ---------- TAB 1: ACCOUNTS ---------- */}
      {tab === "accounts" && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            {(status?.presets || []).map((preset) => {
              const isYt = preset.platform === "youtube";
              const matched = isYt
                ? status?.connected.youtube.find(
                    (a) => a.presetId === preset.presetId || a.title.toLowerCase().includes("tech chhotu"),
                  )
                : status?.connected.instagram.find(
                    (a) =>
                      a.presetId === preset.presetId ||
                      a.username.toLowerCase().includes(preset.expectedHandle.replace("@", "").toLowerCase()),
                  );
              const configured = isYt ? status?.youtubeConfigured : status?.instagramConfigured;

              return (
                <div
                  key={preset.presetId}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                            isYt ? "bg-red-500/15 text-red-400" : "bg-pink-500/15 text-pink-400"
                          }`}
                        >
                          {isYt ? <Youtube className="h-5 w-5" /> : <Instagram className="h-5 w-5" />}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">{preset.displayName}</div>
                          <div className="text-[11px] text-zinc-400">{preset.expectedHandle}</div>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          matched
                            ? "bg-emerald-500/20 text-emerald-300"
                            : configured
                              ? "bg-zinc-500/20 text-zinc-300"
                              : "bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {matched ? "कनेक्टेड" : configured ? "कनेक्ट करें" : "सेटअप बाकी"}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-400">{preset.niche}</p>
                    {matched && (
                      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-200 space-y-1">
                        <div className="flex items-center gap-2">
                          {matched.avatarUrl && (
                            <img
                              src={matched.avatarUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-6 w-6 rounded-full object-cover shrink-0 border border-emerald-400/30"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">
                              {isYt
                                ? `${(matched as SocialStatusResponse["connected"]["youtube"][0]).title}`
                                : `@${(matched as SocialStatusResponse["connected"]["instagram"][0]).username}`}
                            </div>
                            <div className="text-[10px] text-emerald-300/75 truncate">
                              ID: {isYt
                                ? (matched as SocialStatusResponse["connected"]["youtube"][0]).channelId
                                : (matched as SocialStatusResponse["connected"]["instagram"][0]).igUserId}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-emerald-300/85">
                          <span>
                            {isYt
                              ? `${fmtNum((matched as SocialStatusResponse["connected"]["youtube"][0]).subscriberCount)} Subscribers`
                              : `${fmtNum((matched as SocialStatusResponse["connected"]["instagram"][0]).followersCount)} Followers`}
                          </span>
                          {(isYt
                            ? (matched as SocialStatusResponse["connected"]["youtube"][0]).channelUrl
                            : (matched as SocialStatusResponse["connected"]["instagram"][0]).profileUrl) && (
                            <a
                              href={
                                isYt
                                  ? (matched as SocialStatusResponse["connected"]["youtube"][0]).channelUrl
                                  : (matched as SocialStatusResponse["connected"]["instagram"][0]).profileUrl
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-emerald-200 hover:underline"
                            >
                              लिंक
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {matched ? (
                    <button
                      type="button"
                      onClick={() =>
                        void handleDisconnect(preset.platform, matched.id, preset.displayName)
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-200"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      डिस्कनेक्ट करें
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={connectingKey === preset.presetId}
                      onClick={() => void startOAuth(preset.platform, preset.presetId, preset.presetId)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-white transition disabled:opacity-50 ${
                        isYt
                          ? "bg-red-600 hover:bg-red-500"
                          : "bg-gradient-to-r from-pink-600 to-violet-600 hover:from-pink-500 hover:to-violet-500"
                      }`}
                    >
                      {connectingKey === preset.presetId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      {isYt ? "Google OAuth से जोड़ें" : "Meta OAuth से जोड़ें"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add additional accounts */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <div>
              <div className="text-sm font-medium text-white">अतिरिक्त अकाउंट जोड़ें</div>
              <p className="text-xs text-zinc-400">आप बाद में कोई भी और YouTube चैनल या Instagram Business/Creator अकाउंट कनेक्ट कर सकते हैं।</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={connectingKey === "extra_yt"}
                onClick={() => void startOAuth("youtube", undefined, "extra_yt")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                नया YouTube
              </button>
              <button
                type="button"
                disabled={connectingKey === "extra_ig"}
                onClick={() => void startOAuth("instagram", undefined, "extra_ig")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                नया Instagram
              </button>
            </div>
          </div>

          {/* Connected extra accounts if any */}
          {status && (status.connected.youtube.length > 0 || status.connected.instagram.length > 0) && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
                अभी कनेक्टेड अकाउंट्स (Server Session)
              </h3>
              <div className="space-y-2">
                {status.connected.youtube.map((yt) => (
                  <div key={yt.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 text-zinc-100">
                      <Youtube className="h-4 w-4 text-red-400" />
                      <span className="font-medium">{yt.title}</span>
                      <span className="text-zinc-400">{yt.handle}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDisconnect("youtube", yt.id, yt.title)}
                      className="text-rose-300 hover:underline"
                    >
                      हटाएं
                    </button>
                  </div>
                ))}
                {status.connected.instagram.map((ig) => (
                  <div key={ig.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 text-zinc-100">
                      <Instagram className="h-4 w-4 text-pink-400" />
                      <span className="font-medium">{ig.name}</span>
                      <span className="text-zinc-400">@{ig.username}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDisconnect("instagram", ig.id, ig.name)}
                      className="text-rose-300 hover:underline"
                    >
                      हटाएं
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Setup Guide if credentials aren't configured */}
          {status && (!status.youtubeConfigured || !status.instagramConfigured) && (
            <div className="space-y-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-xs">
              <div className="flex items-center gap-2 font-semibold text-amber-200">
                <AlertTriangle className="h-4 w-4" />
                असली YouTube और Instagram API सेटअप के लिए आवश्यक Secrets
              </div>
              <p className="text-zinc-300">
                असली OAuth और अपलोड चालू करने के लिए AI Studio में <strong>Settings → Secrets</strong> में नीचे दिए गए नाम जोड़ें (कोई भी नकली कनेक्शन नहीं दिखाया जाता):
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                {!status.youtubeConfigured && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="font-semibold text-white">YouTube (Google Cloud OAuth)</div>
                    <div className="font-mono text-[11px] text-amber-200">YOUTUBE_CLIENT_ID · YOUTUBE_CLIENT_SECRET</div>
                    <div className="text-[11px] text-zinc-400">Authorized Redirect URI:</div>
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1 font-mono text-[10px] text-zinc-200">
                      <span className="truncate">{status.callbackUrls.youtube}</span>
                      <button type="button" onClick={() => void handleCopy(status.callbackUrls.youtube)} className="shrink-0 text-violet-300">
                        {copiedUrl === status.callbackUrls.youtube ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                )}
                {!status.instagramConfigured && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="font-semibold text-white">Instagram (Meta App OAuth)</div>
                    <div className="font-mono text-[11px] text-amber-200">META_APP_ID · META_APP_SECRET</div>
                    <div className="text-[11px] text-zinc-400">Valid OAuth Redirect URI:</div>
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1 font-mono text-[10px] text-zinc-200">
                      <span className="truncate">{status.callbackUrls.instagram}</span>
                      <button type="button" onClick={() => void handleCopy(status.callbackUrls.instagram)} className="shrink-0 text-violet-300">
                        {copiedUrl === status.callbackUrls.instagram ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------- TAB 2: PUBLISH & CALENDAR ---------- */}
      {tab === "publish" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPlatform("youtube");
                    setChannelName("Tech Chhotu Tiwari");
                    setFormat("video");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ${
                    platform === "youtube" ? "bg-red-600 text-white" : "bg-white/5 text-zinc-300"
                  }`}
                >
                  <Youtube className="h-3.5 w-3.5" />
                  YouTube
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlatform("instagram");
                    setChannelName("Chhotu Vlogs 40");
                    setFormat("reel");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ${
                    platform === "instagram" ? "bg-pink-600 text-white" : "bg-white/5 text-zinc-300"
                  }`}
                >
                  <Instagram className="h-3.5 w-3.5" />
                  Instagram
                </button>
              </div>

              <select
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-white"
              >
                {platform === "youtube" ? (
                  <>
                    <option value="Tech Chhotu Tiwari">Tech Chhotu Tiwari</option>
                    {(status?.connected.youtube || [])
                      .filter((a) => a.title !== "Tech Chhotu Tiwari")
                      .map((a) => (
                        <option key={a.id} value={a.title}>
                          {a.title}
                        </option>
                      ))}
                  </>
                ) : (
                  <>
                    <option value="Chhotu Vlogs 40">Chhotu Vlogs 40</option>
                    <option value="Chhotu Vlogs 360">Chhotu Vlogs 360</option>
                    {(status?.connected.instagram || [])
                      .filter((a) => a.name !== "Chhotu Vlogs 40" && a.name !== "Chhotu Vlogs 360")
                      .map((a) => (
                        <option key={a.id} value={a.name}>
                          {a.name}
                        </option>
                      ))}
                  </>
                )}
              </select>
            </div>

            {/* AI Content Preparer */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="वीडियो या रील का आइडिया लिखें (जैसे: Android के 5 काम के AI ट्रिक्स)..."
                className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={preparingAi}
                onClick={() => void handlePrepareWithAI()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
              >
                {preparingAi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                जोया से तैयार करवाएं
              </button>
            </div>

            {aiTips && (aiTips.hookLine || aiTips.thumbnailIdea || aiTips.bestTimeHint) && (
              <div className="grid gap-2 rounded-xl border border-violet-500/20 bg-violet-500/5 p-3 text-[11px] text-zinc-200 sm:grid-cols-3">
                {aiTips.hookLine && (
                  <div><strong className="text-violet-300">हुक लाइन:</strong> {aiTips.hookLine}</div>
                )}
                {aiTips.thumbnailIdea && (
                  <div><strong className="text-violet-300">थंबनेल आइडिया:</strong> {aiTips.thumbnailIdea}</div>
                )}
                {aiTips.bestTimeHint && (
                  <div><strong className="text-violet-300">सही समय:</strong> {aiTips.bestTimeHint}</div>
                )}
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  {(platform === "youtube" ? (["video", "short"] as const) : (["reel", "image"] as const)).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFormat(f)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] capitalize ${
                        format === f
                          ? "border-violet-400/50 bg-violet-500/20 text-white"
                          : "border-white/10 bg-white/5 text-zinc-400"
                      }`}
                    >
                      {f === "short" ? "YouTube Short" : f === "video" ? "Full Video" : f === "reel" ? "Instagram Reel" : "Image Post"}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="शीर्षक (Title)"
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                />

                {platform === "youtube" ? (
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="YouTube विवरण (Description)..."
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                  />
                ) : (
                  <textarea
                    rows={4}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Instagram कैप्शन..."
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                  />
                )}
              </div>

              <div className="space-y-2.5">
                {platform === "youtube" ? (
                  <>
                    <input
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="टैग्स (कॉमा से अलग करें: tech, ai, hindi)"
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={privacyStatus}
                        onChange={(e) => setPrivacyStatus(e.target.value as "private" | "unlisted" | "public")}
                        className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                      >
                        <option value="private">Private (सुरक्षित)</option>
                        <option value="unlisted">Unlisted</option>
                        <option value="public">Public</option>
                      </select>
                      <input
                        type="datetime-local"
                        value={scheduledFor}
                        onChange={(e) => setScheduledFor(e.target.value)}
                        className="rounded-xl border border-white/10 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                      />
                    </div>
                    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.02] px-3 py-2 text-xs text-zinc-300 hover:border-violet-400/50">
                      <span className="truncate flex items-center gap-1.5">
                        <Video className="h-3.5 w-3.5 text-red-400" />
                        {videoFile ? videoFile.name : "वीडियो फ़ाइल चुनें (अधिकतम 150 MB)"}
                      </span>
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-white/20 bg-white/[0.02] px-3 py-2 text-xs text-zinc-300 hover:border-violet-400/50">
                      <span className="truncate">{thumbFile ? thumbFile.name : "थंबनेल इमेज चुनें (वैकल्पिक)"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      value={hashtagsText}
                      onChange={(e) => setHashtagsText(e.target.value)}
                      placeholder="हैशटैग्स (#ChhotuVlogs #Reels #Hindi)"
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                    />
                    <input
                      type="url"
                      value={igMediaUrl}
                      onChange={(e) => setIgMediaUrl(e.target.value)}
                      placeholder="पब्लिक HTTPS वीडियो/इमेज URL (Meta API के लिए ज़रूरी)"
                      className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                    />
                    <p className="text-[11px] leading-relaxed text-zinc-400">
                      नोट: आधिकारिक Instagram Graph API सीधे ब्राउज़र फ़ाइल अपलोड स्वीकार नहीं करता — रील या पोस्ट पब्लिश करने के लिए पब्लिक HTTPS लिंक देना ज़रूरी है।
                    </p>
                    <input
                      type="datetime-local"
                      value={scheduledFor}
                      onChange={(e) => setScheduledFor(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                    />
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSaveDraft("pending_approval")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10"
              >
                <Calendar className="h-3.5 w-3.5" />
                ड्राफ्ट / शेड्यूल सेव करें
              </button>
              <button
                type="button"
                disabled={submittingPublish}
                onClick={requestPublishConfirmation}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50"
              >
                {submittingPublish ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                समीक्षा व पब्लिश करें
              </button>
            </div>
          </div>

          {/* Content Calendar / Pending & Completed Drafts */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white">अपलोड कैलेंडर और पेंडिंग ड्राफ्ट्स</h3>
            {drafts.length === 0 ? (
              <p className="text-xs text-zinc-400">अभी कोई ड्राफ्ट या शेड्यूल्ड कंटेंट नहीं है। ऊपर से नया तैयार करें या जोया से बोलकर ड्राफ्ट बनवाएं।</p>
            ) : (
              <div className="space-y-2">
                {drafts.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {d.platform === "youtube" ? (
                          <Youtube className="h-3.5 w-3.5 text-red-400" />
                        ) : (
                          <Instagram className="h-3.5 w-3.5 text-pink-400" />
                        )}
                        <span className="font-medium text-white truncate">{d.title}</span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-300">
                          {d.channelName}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            d.status === "published"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : d.status === "scheduled"
                                ? "bg-sky-500/20 text-sky-300"
                                : "bg-amber-500/20 text-amber-200"
                          }`}
                        >
                          {d.status === "published" ? "पब्लिश हो चुका" : d.status === "scheduled" ? "शेड्यूल्ड" : "अनुमोदन बाकी"}
                        </span>
                      </div>
                      {d.scheduledFor && (
                        <div className="text-[11px] text-zinc-400">समय: {d.scheduledFor}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {d.publishedUrl && (
                        <a
                          href={d.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-violet-300 hover:underline inline-flex items-center gap-1"
                        >
                          देखें <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => loadDraftIntoComposer(d)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-white hover:bg-white/15"
                      >
                        खोलें
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void deleteSocialDraft(d.id).then(refreshLocalData);
                        }}
                        className="text-zinc-400 hover:text-rose-300"
                        title="हटाएं"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- TAB 3: COMMENTS ---------- */}
      {tab === "comments" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-zinc-400">
              कोई भी जवाब या डिलीट बिना आपकी स्पष्ट अनुमति के कभी नहीं किया जाता।
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={loadingComments || !anyConnected}
                onClick={() => void fetchAllComments()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingComments ? "animate-spin" : ""}`} />
                कमेंट्स लोड करें
              </button>
              <button
                type="button"
                disabled={classifyingComments || comments.length === 0}
                onClick={() => void handleClassifyComments()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs text-white hover:bg-violet-500 disabled:opacity-50"
              >
                {classifyingComments ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                AI से जांचें व सुझाव बनाएं
              </button>
            </div>
          </div>

          {!anyConnected ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-zinc-400">
              असली कमेंट्स देखने और सुरक्षित जवाब देने के लिए पहले <strong>चैनल</strong> टैब से YouTube या Instagram कनेक्ट करें।
            </div>
          ) : comments.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-zinc-400">
              {loadingComments ? "कमेंट्स लोड हो रहे हैं..." : "अभी कोई नया कमेंट नहीं मिला।"}
            </div>
          ) : (
            <div className="space-y-3">
              {comments.map((c) => {
                const badge = c.category ? CATEGORY_STYLE[c.category] : null;
                return (
                  <div
                    key={c.id}
                    className={`rounded-2xl border p-4 space-y-2.5 ${
                      c.isFlagged ? "border-rose-500/40 bg-rose-500/5" : "border-white/10 bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        {c.platform === "youtube" ? (
                          <Youtube className="h-3.5 w-3.5 text-red-400" />
                        ) : (
                          <Instagram className="h-3.5 w-3.5 text-pink-400" />
                        )}
                        <span className="font-semibold text-white">{c.authorName}</span>
                        <span className="text-zinc-500">· {c.accountName}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {badge && (
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] ${badge.cls}`}>
                            {badge.label}
                          </span>
                        )}
                        {c.isFlagged && (
                          <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-200">
                            समीक्षा ज़रूरी
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-zinc-200">{c.text}</p>

                    <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                      <input
                        type="text"
                        value={replyDrafts[c.id] ?? ""}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                        placeholder="जवाब लिखें या AI सुझाव का उपयोग करें..."
                        className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!(replyDrafts[c.id] || "").trim()}
                          onClick={() =>
                            setConfirmAction({
                              kind: "comment_reply",
                              comment: c,
                              replyText: (replyDrafts[c.id] || "").trim(),
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs text-white hover:bg-violet-500 disabled:opacity-40"
                        >
                          <Send className="h-3.5 w-3.5" />
                          जवाब (पुष्टि)
                        </button>
                        {c.platform === "youtube" && (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ kind: "comment_delete", comment: c })}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------- TAB 4: ANALYTICS ---------- */}
      {tab === "analytics" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">असली चैनल रिपोर्ट (Official APIs)</h3>
            <button
              type="button"
              disabled={loadingAnalytics || !anyConnected}
              onClick={() => void fetchAnalytics()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white hover:bg-white/10 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingAnalytics ? "animate-spin" : ""}`} />
              ताज़ा करें
            </button>
          </div>

          {!anyConnected ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-zinc-400">
              कोई नकली आंकड़े नहीं दिखाए जाते। असली Views, Watch Time, Reach और Followers देखने के लिए पहले <strong>चैनल</strong> टैब से अकाउंट कनेक्ट करें।
            </div>
          ) : (
            <div className="space-y-5">
              {status?.connected.youtube.length ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-red-300">
                    <Youtube className="h-4 w-4" />
                    YouTube रिपोर्ट
                  </div>
                  {ytAnalytics && (
                    <>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {[
                          { label: "Subscribers", val: fmtNum(ytAnalytics.metrics.subscribers) },
                          { label: "कुल Views", val: fmtNum(ytAnalytics.metrics.totalViews) },
                          { label: "28 दिन Views", val: fmtNum(ytAnalytics.metrics.views28d) },
                          {
                            label: "Watch Time (मिनट)",
                            val: fmtNum(ytAnalytics.metrics.watchTimeMinutes28d),
                          },
                        ].map((m) => (
                          <div key={m.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                            <div className="text-[11px] text-zinc-400">{m.label}</div>
                            <div className="mt-1 text-base font-semibold text-white">{m.val}</div>
                          </div>
                        ))}
                      </div>
                      {!ytAnalytics.available && ytAnalytics.unavailableReason && (
                        <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                          {ytAnalytics.unavailableReason}
                        </div>
                      )}
                    </>
                  )}
                  {ytVideos.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-zinc-300">हाल के वीडियो</div>
                      {ytVideos.slice(0, 6).map((v) => (
                        <div key={v.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs">
                          <div className="min-w-0 flex-1">
                            <a href={v.url} target="_blank" rel="noopener noreferrer" className="font-medium text-white hover:underline truncate block">
                              {v.title}
                            </a>
                            <div className="text-[11px] text-zinc-400">
                              {fmtNum(v.views)} views · {fmtNum(v.likes)} likes · {fmtNum(v.comments)} comments · {v.privacyStatus}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {status?.connected.instagram.length ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-pink-300">
                    <Instagram className="h-4 w-4" />
                    Instagram रिपोर्ट
                  </div>
                  {igInsights && (
                    <>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {[
                          { label: "Followers", val: fmtNum(igInsights.metrics.followers) },
                          { label: "कुल Posts", val: fmtNum(igInsights.metrics.mediaCount) },
                          { label: "Reach (हालिया)", val: fmtNum(igInsights.metrics.reachRecent) },
                          { label: "Watch Time", val: "API से उपलब्ध नहीं" },
                        ].map((m) => (
                          <div key={m.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                            <div className="text-[11px] text-zinc-400">{m.label}</div>
                            <div className="mt-1 text-base font-semibold text-white">{m.val}</div>
                          </div>
                        ))}
                      </div>
                      {!igInsights.available && igInsights.unavailableReason && (
                        <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                          {igInsights.unavailableReason}
                        </div>
                      )}
                    </>
                  )}
                  {igMedia.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-zinc-300">हाल की रील्स और पोस्ट्स</div>
                      {igMedia.slice(0, 6).map((m) => (
                        <div key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-white">{m.caption || `${m.mediaType} Post`}</div>
                            <div className="text-[11px] text-zinc-400">
                              {m.mediaType} · {fmtNum(m.likes)} likes · {fmtNum(m.comments)} comments
                            </div>
                          </div>
                          {m.permalink && (
                            <a href={m.permalink} target="_blank" rel="noopener noreferrer" className="text-pink-300">
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}

      {/* ---------- TAB 5: AUTONOMOUS AGENT & LOGS ---------- */}
      {tab === "agent" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-500/25 bg-violet-500/10 p-4">
            <div>
              <h3 className="text-sm font-semibold text-white">ऑटोनॉमस सोशल मीडिया एजेंट</h3>
              <p className="mt-0.5 text-xs text-zinc-300">
                जोया रोज़ाना पेंडिंग काम, अगला सही वीडियो टॉपिक और कैप्शन प्लान तैयार करती है — पब्लिश केवल आपकी अनुमति से।
              </p>
            </div>
            <button
              type="button"
              disabled={runningAgent}
              onClick={() => void handleRunAutonomousAgent()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {runningAgent ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              आज का प्लान तैयार करें
            </button>
          </div>

          {agentPlan && (
            <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs">
              <div className="text-sm font-semibold text-white">आज की सारांश रिपोर्ट</div>
              <p className="text-zinc-300 leading-relaxed">{agentPlan.summary}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-black/30 p-3">
                  <div className="text-[10px] uppercase text-zinc-400">आज के लिए सबसे बेहतर चैनल</div>
                  <div className="mt-1 font-semibold text-violet-300">{agentPlan.recommendedChannel}</div>
                </div>
                <div className="rounded-xl bg-black/30 p-3">
                  <div className="text-[10px] uppercase text-zinc-400">सुझाया गया टॉपिक</div>
                  <div className="mt-1 font-semibold text-white">{agentPlan.recommendedTopic}</div>
                </div>
              </div>
              <div className="space-y-2">
                {agentPlan.dailyTasks.map((t, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                    <div>
                      <div className="font-medium text-white">
                        {t.channel} — {t.action}
                      </div>
                      <div className="mt-0.5 text-[10px] text-zinc-400">
                        Priority: {t.priority} {t.requiresApproval ? "• आपकी अनुमति ज़रूरी" : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-zinc-300">
                <strong className="text-white">एनालिटिक्स सुझाव:</strong> {agentPlan.analyticsInsight}
              </div>
            </div>
          )}

          {/* Activity log */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-white">गतिविधि लॉग (Completed & Pending)</h3>
            {logs.length === 0 ? (
              <p className="text-xs text-zinc-400">अभी कोई गतिविधि दर्ज नहीं हुई है।</p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {logs.map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-3 rounded-xl bg-white/[0.03] px-3 py-2 text-xs">
                    <div>
                      <span className="font-medium text-white">{entry.channelName}:</span>{" "}
                      <span className="text-zinc-300">{entry.action}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-zinc-500">
                      {new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- MANDATORY EXPLICIT APPROVAL MODAL ---------- */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 pt-safe pb-safe backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto zoya-scroll space-y-4 rounded-2xl border border-white/15 bg-zinc-950 p-4 sm:p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-amber-300">
                <ShieldCheck className="h-5 w-5" />
                <h3 className="text-sm font-semibold text-white">आपकी अंतिम पुष्टि आवश्यक है</h3>
              </div>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs text-zinc-200 space-y-1">
              {confirmAction.kind === "youtube_upload" && (
                <>
                  <div><strong>चैनल:</strong> {confirmAction.channelName}</div>
                  <div><strong>शीर्षक:</strong> {confirmAction.title}</div>
                  <div className="text-zinc-400">{confirmAction.summary}</div>
                </>
              )}
              {confirmAction.kind === "instagram_publish" && (
                <>
                  <div><strong>चैनल:</strong> {confirmAction.channelName}</div>
                  <div className="text-zinc-300">{confirmAction.summary}</div>
                </>
              )}
              {confirmAction.kind === "comment_reply" && (
                <>
                  <div><strong>किसके कमेंट पर:</strong> {confirmAction.comment.authorName}</div>
                  <div className="text-zinc-400">"{confirmAction.comment.text}"</div>
                  <div className="pt-1 text-emerald-200"><strong>आपका जवाब:</strong> {confirmAction.replyText}</div>
                </>
              )}
              {confirmAction.kind === "comment_delete" && (
                <>
                  <div className="text-rose-200">क्या आप सच में यह कमेंट हटाना चाहते हैं? यह कार्रवाई वापस नहीं हो सकती।</div>
                  <div className="text-zinc-300">"{confirmAction.comment.text}" — {confirmAction.comment.authorName}</div>
                </>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-white/15 px-3.5 py-2 text-xs text-zinc-200 hover:bg-white/5"
              >
                रद्द करें
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void executeConfirmedAction()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-white disabled:opacity-50 ${
                  confirmAction.kind === "comment_delete" ? "bg-rose-600 hover:bg-rose-500" : "bg-violet-600 hover:bg-violet-500"
                }`}
              >
                {confirmBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {confirmAction.kind === "comment_delete" ? "हाँ, कमेंट हटाएं" : "हाँ, पुष्टि करता हूँ"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
