import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  AlarmClock,
  Brain,
  Camera,
  ExternalLink,
  LayoutGrid,
  MessageCircle,
  Music,
  Pause,
  PhoneCall,
  PhoneOff,
  Play,
  Send,
  SwitchCamera,
  User,
  X,
} from "lucide-react";
import { ControlCenter } from "./components/ControlCenter";
import { LoginScreen } from "./components/LoginScreen";
import { MicrophoneButton } from "./components/MicrophoneButton";
import { MusicDockPlayer, type MusicPlayerState } from "./components/MusicPlayerPanel";
import { RadheHeart } from "./components/RadheHeart";
import { StatusIndicator } from "./components/StatusIndicator";
import { VoiceOrb } from "./components/VoiceOrb";
import { Waveform } from "./components/Waveform";
import { ZoyaAvatar } from "./components/ZoyaAvatar";
import { useVoiceAssistant } from "./hooks/useVoiceAssistant";
import {
  authFetch,
  fetchServerConversations,
  fetchServerMemories,
  fetchServerMessages,
  logoutServerSession,
  restoreAuthenticatedSession,
  setAuthToken,
  setOnUnauthorized,
  type SafeAuthUser,
} from "./services/authClient";
import { detectConversationalEmotion } from "./services/emotionEngine";
import {
  addAuditLog,
  addCallLog,
  buildGuestProfile,
  createId,
  ensureGuestProfileForAccount,
  ensureOwnerProfile,
  hydrateConversationFromServer,
  hydrateMemoryRecordFromServer,
  hydrateMessageFromServer,
  listProfiles,
  listTimers,
  saveTimer,
} from "./services/memoryStore";
import {
  buildWhatsAppUri,
  playTimerChime,
  readDeviceHealthSnapshot,
  setTorchEnabled,
  showLocalNotification,
} from "./services/deviceControl";
import { formatIstDateLong, formatIstTime } from "./services/timeAndCalendar";
import { buildTelUri, formatPhoneDisplay } from "./services/phoneUtils";
import {
  APP_NAME,
  CREATOR_NAME,
  PLAYBACK_SPEEDS,
  type AutomationMode,
  type AutomationRunResult,
  type AvatarGesture,
  type AvatarMood,
  type CallCandidate,
  type DashboardSection,
  type MusicControlCommand,
  type MusicControlResult,
  type MusicTrack,
  type PendingCallConfirmation,
  type PendingWhatsAppMessage,
  type PlaybackSpeed,
  type SocialTab,
  type TimerAlarmItem,
  type UserProfile,
} from "./types/zoya";

const BACKDROP_URL = "/src/assets/images/zoya_stage_backdrop_1797858859624.jpg";

export default function App() {
  const [authUser, setAuthUser] = useState<SafeAuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<UserProfile>(() => buildGuestProfile("unauthenticated"));
  const [guestSaveConsent, setGuestSaveConsent] = useState(false);
  const [dataRevision, setDataRevision] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSection, setDrawerSection] = useState<DashboardSection>("home");
  const [socialTab, setSocialTab] = useState<SocialTab>("accounts");
  const [socialChannel, setSocialChannel] = useState<string | undefined>(undefined);
  const [stageVisual, setStageVisual] = useState<"avatar" | "orb">("avatar");
  const [avatarMood, setAvatarMood] = useState<AvatarMood>("auto");
  const [manualGesture, setManualGesture] = useState<AvatarGesture>("none");
  const [animationEnabled, setAnimationEnabled] = useState(true);
  const [music, setMusic] = useState<MusicPlayerState>({
    query: "",
    tracks: [],
    currentIndex: -1,
    isPlaying: false,
    volume: 80,
    isMuted: false,
    lastVolumeBeforeMute: 80,
    playbackRate: 1,
    availableRates: [],
    playerReady: false,
    controlNotice: null,
    loading: false,
    error: null,
    chromeSearchUrl: "",
    stopSignal: 0,
    sleepTimerEndsAt: null,
  });
  const [pendingCall, setPendingCall] = useState<PendingCallConfirmation | null>(null);
  const [pendingWhatsApp, setPendingWhatsApp] = useState<PendingWhatsAppMessage | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [lastAutomation, setLastAutomation] = useState<AutomationRunResult | null>(null);
  const [firedTimerAlert, setFiredTimerAlert] = useState<TimerAlarmItem | null>(null);
  const [callBanner, setCallBanner] = useState<string | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [voiceFaceConsentChecked, setVoiceFaceConsentChecked] = useState(false);
  const [voiceFaceFeedback, setVoiceFaceFeedback] = useState<string | null>(null);
  const [voiceFaceBusy, setVoiceFaceBusy] = useState(false);

  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<MusicPlayerState>(music);
  musicRef.current = music;
  const pendingCallRef = useRef<PendingCallConfirmation | null>(pendingCall);
  pendingCallRef.current = pendingCall;

  const bumpDataRevision = useCallback(() => {
    setDataRevision((n) => n + 1);
  }, []);

  const reloadProfiles = useCallback(async () => {
    if (!authUser || authUser.role !== "owner") {
      setProfiles([]);
      return;
    }
    const list = await listProfiles();
    setProfiles(list);
    setActiveProfile((prev) => {
      if (prev.role === "guest") return prev;
      return list.find((p) => p.id === prev.id) || list[0] || prev;
    });
  }, [authUser]);

  // Restore verified session cookie on page reload (never flashes dashboard or Owner data)
  useEffect(() => {
    let mounted = true;
    void restoreAuthenticatedSession()
      .then((res) => {
        if (!mounted) return;
        if (res?.user) {
          setAuthUser(res.user);
        } else {
          setAuthUser(null);
        }
      })
      .finally(() => {
        if (mounted) setAuthChecking(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Bootstrap strictly ONLY the authenticated user's isolated profile after verified Login
  useEffect(() => {
    let mounted = true;
    if (!authUser) {
      setProfiles([]);
      setActiveProfile(buildGuestProfile("unauthenticated"));
      return;
    }
    void (async () => {
      let localProfileId = authUser.id;
      try {
        if (authUser.role === "owner") {
          const owner = await ensureOwnerProfile();
          localProfileId = owner.id;
          const all = await listProfiles();
          if (!mounted) return;
          setProfiles(all);
          setActiveProfile(owner);
        } else {
          const guestProf = await ensureGuestProfileForAccount({
            id: authUser.id,
            displayName: authUser.displayName,
            nickname: authUser.nickname,
          });
          localProfileId = guestProf.id;
          if (!mounted) return;
          setProfiles([guestProf]);
          setGuestSaveConsent(true);
          setActiveProfile(guestProf);
        }
        bumpDataRevision();

        // Hydrate cross-device memories, conversations, and messages strictly for verified authUser.id
        const [serverMems, serverConvs] = await Promise.all([
          fetchServerMemories(),
          fetchServerConversations(),
        ]);
        if (!mounted) return;
        let hydratedAny = false;
        for (const rec of serverMems) {
          if (rec.userId !== authUser.id) continue;
          await hydrateMemoryRecordFromServer(localProfileId, { ...rec, userId: localProfileId });
          hydratedAny = true;
        }
        for (const conv of serverConvs) {
          if (conv.userId !== authUser.id) continue;
          await hydrateConversationFromServer(localProfileId, { ...conv, userId: localProfileId });
          hydratedAny = true;
          const msgs = await fetchServerMessages(conv.id);
          if (!mounted) return;
          for (const msg of msgs) {
            if (msg.userId !== authUser.id || msg.conversationId !== conv.id) continue;
            await hydrateMessageFromServer(localProfileId, { ...msg, userId: localProfileId });
          }
        }
        if (mounted && hydratedAny) {
          bumpDataRevision();
        }
      } catch {
        // Fallback strictly to isolated Guest profile for non-owners
        if (mounted) {
          setActiveProfile(buildGuestProfile(authUser.id));
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [authUser, bumpDataRevision]);

  const handleOpenSocialManager = useCallback((tab: SocialTab, channelName?: string) => {
    setSocialTab(tab);
    setSocialChannel(channelName);
    setDrawerSection(tab === "analytics" ? "analytics" : "social");
    setDrawerOpen(true);
  }, []);

  const handleMusicSearch = useCallback(async (query: string) => {
    setMusic((prev) => ({ ...prev, query, loading: true, error: null }));
    try {
      const resp = await authFetch(`/api/music/search?q=${encodeURIComponent(query)}`);
      const data = (await resp.json()) as {
        query?: string;
        tracks?: MusicTrack[];
        chromeSearchUrl?: string;
        note?: string;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || "गाने खोजने में दिक्कत आई।");
      const tracks = Array.isArray(data.tracks) ? data.tracks : [];
      setMusic((prev) => ({
        ...prev,
        query: data.query || query,
        tracks,
        currentIndex: tracks.length > 0 ? 0 : prev.currentIndex,
        isPlaying: false,
        loading: false,
        error: tracks.length === 0 ? data.note || "कोई गाना नहीं मिला।" : null,
        chromeSearchUrl: data.chromeSearchUrl || "",
      }));
    } catch (err) {
      setMusic((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : "गाने लोड नहीं हो सके।",
      }));
    }
  }, []);

  const handleMusicResults = useCallback(
    (payload: {
      query: string;
      tracks: MusicTrack[];
      autoPlay: boolean;
      chromeSearchUrl: string;
      note?: string;
    }) => {
      setMusic((prev) => ({
        ...prev,
        query: payload.query,
        tracks: payload.tracks,
        currentIndex: payload.tracks.length > 0 ? 0 : -1,
        isPlaying: payload.autoPlay && payload.tracks.length > 0,
        loading: false,
        error: payload.tracks.length === 0 ? payload.note || "परिणाम नहीं मिले।" : null,
        chromeSearchUrl: payload.chromeSearchUrl,
      }));
      setDrawerSection("music");
      setDrawerOpen(true);
    },
    [],
  );

  const handleMusicControl = useCallback((cmd: MusicControlCommand): MusicControlResult => {
    const cur = musicRef.current;
    const hasTrack = cur.tracks.length > 0 && cur.currentIndex >= 0;
    const baseResult = (overrides?: Partial<MusicControlResult>): MusicControlResult => ({
      ok: true,
      action: cmd.action,
      hasTrack,
      isPlaying: cur.isPlaying,
      playbackRate: cur.playbackRate,
      volume: cur.volume,
      isMuted: cur.isMuted,
      availableRates: cur.availableRates,
      ...overrides,
    });

    if (cmd.action === "open_player") {
      setDrawerSection("music");
      setDrawerOpen(true);
      return baseResult();
    }
    if (cmd.action === "close") {
      setMusic((prev) => ({
        ...prev,
        currentIndex: -1,
        isPlaying: false,
        controlNotice: null,
        stopSignal: prev.stopSignal + 1,
      }));
      return baseResult({ hasTrack: false, isPlaying: false });
    }

    if (
      !hasTrack &&
      cmd.action !== "volume_set" &&
      cmd.action !== "volume_up" &&
      cmd.action !== "volume_down" &&
      cmd.action !== "mute" &&
      cmd.action !== "unmute"
    ) {
      return baseResult({
        ok: false,
        hasTrack: false,
        note: "अभी ZOYA के अंदर कोई गाना लोड नहीं है। पहले कोई गाना या भजन चुनें। अगर कोई बाहरी म्यूज़िक ऐप चल रहा है, तो वेब ब्राउज़र से उसे नियंत्रित नहीं किया जा सकता।",
      });
    }

    if (cmd.action === "play" || cmd.action === "resume") {
      const nextIdx = cur.currentIndex < 0 ? 0 : cur.currentIndex;
      setMusic((prev) => ({ ...prev, currentIndex: nextIdx, isPlaying: true, controlNotice: null }));
      return baseResult({ ok: cur.tracks.length > 0, hasTrack: cur.tracks.length > 0, isPlaying: true });
    }
    if (cmd.action === "pause") {
      setMusic((prev) => ({ ...prev, isPlaying: false }));
      return baseResult({ isPlaying: false });
    }
    if (cmd.action === "stop") {
      setMusic((prev) => ({ ...prev, isPlaying: false, stopSignal: prev.stopSignal + 1 }));
      return baseResult({ isPlaying: false, note: "Built-in player stopped." });
    }
    if (cmd.action === "next") {
      if (cur.tracks.length <= 1) {
        return baseResult({ ok: false, note: "लिस्ट में अगला गाना उपलब्ध नहीं है।" });
      }
      setMusic((prev) => ({
        ...prev,
        currentIndex: (prev.currentIndex + 1) % prev.tracks.length,
        isPlaying: true,
        controlNotice: null,
      }));
      return baseResult({ isPlaying: true });
    }
    if (cmd.action === "prev") {
      if (cur.tracks.length <= 1) {
        return baseResult({ ok: false, note: "लिस्ट में पिछला गाना उपलब्ध नहीं है।" });
      }
      setMusic((prev) => ({
        ...prev,
        currentIndex: (prev.currentIndex - 1 + prev.tracks.length) % prev.tracks.length,
        isPlaying: true,
        controlNotice: null,
      }));
      return baseResult({ isPlaying: true });
    }

    // Playback Speed Controls (completely separate from Volume)
    if (
      cmd.action === "speed_set" ||
      cmd.action === "speed_up" ||
      cmd.action === "speed_down" ||
      cmd.action === "speed_normal"
    ) {
      let target: PlaybackSpeed = cur.playbackRate;
      const idx = PLAYBACK_SPEEDS.indexOf(cur.playbackRate);
      if (cmd.action === "speed_normal") {
        target = 1;
      } else if (cmd.action === "speed_up") {
        target = PLAYBACK_SPEEDS[Math.min(PLAYBACK_SPEEDS.length - 1, (idx < 0 ? 2 : idx) + 1)];
      } else if (cmd.action === "speed_down") {
        target = PLAYBACK_SPEEDS[Math.max(0, (idx < 0 ? 2 : idx) - 1)];
      } else if (typeof cmd.speed === "number") {
        // Snap to nearest allowed speed
        target = PLAYBACK_SPEEDS.reduce((best, item) =>
          Math.abs(item - cmd.speed!) < Math.abs(best - cmd.speed!) ? item : best,
        );
      }

      if (cur.availableRates.length > 0 && !cur.availableRates.includes(target)) {
        return baseResult({
          ok: false,
          note: `इस वीडियो पर ${target}x स्पीड उपलब्ध नहीं है (उपलब्ध: ${cur.availableRates.join("x, ")}x)।`,
        });
      }

      setMusic((prev) => ({ ...prev, playbackRate: target, controlNotice: null }));
      return baseResult({
        playbackRate: target,
        note: `Built-in player playback speed set to ${target}x (pitch preserved by YouTube player). External apps cannot be controlled from browser.`,
      });
    }

    // Volume & Mute Controls (completely separate from Playback Speed)
    if (cmd.action === "mute") {
      setMusic((prev) => ({
        ...prev,
        isMuted: true,
        lastVolumeBeforeMute: prev.volume > 0 ? prev.volume : prev.lastVolumeBeforeMute || 80,
      }));
      return baseResult({
        isMuted: true,
        note: "ZOYA built-in player muted. Note: browser cannot mute Android system or external apps.",
      });
    }
    if (cmd.action === "unmute") {
      const restored = cur.volume > 0 ? cur.volume : cur.lastVolumeBeforeMute || 80;
      setMusic((prev) => ({ ...prev, isMuted: false, volume: restored }));
      return baseResult({ isMuted: false, volume: restored });
    }
    if (cmd.action === "volume_set") {
      const nextVol = Math.max(0, Math.min(100, Math.round(cmd.volume ?? cur.volume)));
      setMusic((prev) => ({
        ...prev,
        volume: nextVol,
        isMuted: nextVol === 0,
        lastVolumeBeforeMute: nextVol > 0 ? nextVol : prev.lastVolumeBeforeMute,
      }));
      return baseResult({
        volume: nextVol,
        isMuted: nextVol === 0,
        note: `ZOYA built-in player volume set to ${nextVol}%. Note: browser cannot change Android system volume directly.`,
      });
    }
    if (cmd.action === "volume_up" || cmd.action === "volume_down") {
      const step = Math.max(1, Math.min(50, Math.round(cmd.delta ?? 10)));
      const baseVol = cur.isMuted ? cur.lastVolumeBeforeMute || 0 : cur.volume;
      const nextVol = Math.max(0, Math.min(100, baseVol + (cmd.action === "volume_up" ? step : -step)));
      setMusic((prev) => ({
        ...prev,
        volume: nextVol,
        isMuted: nextVol === 0,
        lastVolumeBeforeMute: nextVol > 0 ? nextVol : prev.lastVolumeBeforeMute,
      }));
      return baseResult({
        volume: nextVol,
        isMuted: nextVol === 0,
        note: `ZOYA built-in player volume set to ${nextVol}%. Note: browser cannot change Android system volume directly.`,
      });
    }

    return baseResult();
  }, []);

  const handleRequestCallManual = useCallback((candidate: CallCandidate) => {
    setCallBanner(null);
    setPendingCall({
      id: createId("callreq"),
      selected: candidate,
      candidates: [candidate],
      createdAt: Date.now(),
    });
  }, []);

  const handleCancelPendingCall = useCallback(
    async (source: "voice" | "manual") => {
      const active = pendingCallRef.current;
      if (active?.selected) {
        await addCallLog({
          userId: activeProfile.id,
          contactName: active.selected.name,
          phone: active.selected.phone,
          status: "cancelled",
          source,
        }).catch(() => {});
        await addAuditLog({
          userId: activeProfile.id,
          action: "phone_call_dialer",
          detail: `कॉल रद्द की गई: ${active.selected.name} (${formatPhoneDisplay(active.selected.phone)})`,
          status: "cancelled",
        });
        bumpDataRevision();
      }
      setPendingCall(null);
    },
    [activeProfile.id, bumpDataRevision],
  );

  const handleConfirmOrCancelCallFromVoice = useCallback(
    (decision: "confirm" | "cancel" | "end_active_call"): { ok: boolean; status?: string; note: string } => {
      const pending = pendingCallRef.current;
      if (decision === "end_active_call") {
        if (pending) {
          void handleCancelPendingCall("voice");
          return {
            ok: true,
            note: "Cancelled the pending call confirmation card. If a cellular call is already active, tell the user honestly to tap the red end button in the Phone app.",
          };
        }
        return {
          ok: false,
          note: "There is no pending call inside ZOYA. Due to browser security, an active cellular phone call must be ended by tapping the red button in the Phone app.",
        };
      }
      if (decision === "cancel") {
        if (!pending) return { ok: false, note: "No pending call confirmation to cancel." };
        void handleCancelPendingCall("voice");
        return { ok: true, note: "Cancelled the pending call request." };
      }
      // decision === "confirm"
      if (!pending) {
        return { ok: false, note: "No pending call confirmation is open right now." };
      }
      if (!pending.selected) {
        return {
          ok: false,
          note: "Multiple contacts match. Ask the user to tap the correct person on screen first.",
        };
      }
      const telUri = buildTelUri(pending.selected.phone);
      if (!telUri) {
        return { ok: false, note: "Invalid phone number; cannot open dialer." };
      }
      setCallBanner(
        `पुष्टि मिल गई — Android/फ़ोन का Dialer खोलने के लिए नीचे "${pending.selected.name} को कॉल लगाएँ" बटन दबाएँ।`,
      );
      return {
        ok: true,
        status: "ready_to_dial",
        note: `User confirmed ${pending.selected.name}. Prompt them clearly to tap the green Dial button on the confirmation card to open their Phone Dialer safely.`,
      };
    },
    [handleCancelPendingCall],
  );

  const handleSetMusicSleepTimer = useCallback((minutes: number | null) => {
    if (!minutes || minutes <= 0) {
      setMusic((prev) => ({ ...prev, sleepTimerEndsAt: null, controlNotice: null }));
      return;
    }
    const clamped = Math.max(1, Math.min(240, Math.round(minutes)));
    setMusic((prev) => ({
      ...prev,
      sleepTimerEndsAt: Date.now() + clamped * 60_000,
      controlNotice: `स्लीप टाइमर सेट: ${clamped} मिनट बाद गाना अपने आप बंद होगा।`,
    }));
  }, []);

  // Actually enforce Music Sleep Timer
  useEffect(() => {
    if (!music.sleepTimerEndsAt) return;
    const msLeft = music.sleepTimerEndsAt - Date.now();
    if (msLeft <= 0) {
      setMusic((prev) => ({
        ...prev,
        isPlaying: false,
        sleepTimerEndsAt: null,
        stopSignal: prev.stopSignal + 1,
        controlNotice: "स्लीप टाइमर पूरा हो गया — गाना बंद कर दिया गया है।",
      }));
      return;
    }
    const timerId = window.setTimeout(() => {
      setMusic((prev) => ({
        ...prev,
        isPlaying: false,
        sleepTimerEndsAt: null,
        stopSignal: prev.stopSignal + 1,
        controlNotice: "स्लीप टाइमर पूरा हो गया — गाना बंद कर दिया गया है।",
      }));
      playTimerChime();
    }, msLeft);
    return () => window.clearTimeout(timerId);
  }, [music.sleepTimerEndsAt]);

  // Watch active Timers & Alarms every 1 second while app is open
  useEffect(() => {
    const id = window.setInterval(() => {
      void listTimers(activeProfile.id).then(async (items) => {
        const nowMs = Date.now();
        for (const item of items) {
          if (item.active && !item.fired && item.targetAt <= nowMs) {
            const updated: TimerAlarmItem = { ...item, fired: true, active: false };
            await saveTimer(updated).catch(() => {});
            playTimerChime();
            showLocalNotification("ZOYA AI · समय पूरा", item.label);
            setFiredTimerAlert(updated);
            bumpDataRevision();
            break;
          }
        }
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeProfile.id, bumpDataRevision]);

  const handleToggleTorch = useCallback(
    async (enabled: boolean) => {
      const res = await setTorchEnabled(enabled);
      setTorchOn(res.active);
      void addAuditLog({
        userId: activeProfile.id,
        action: "flashlight",
        detail: enabled ? `टॉर्च ON अनुरोध: ${res.note}` : `टॉर्च OFF अनुरोध: ${res.note}`,
        status: res.ok ? "allowed" : "blocked",
      }).then(() => bumpDataRevision());
      return res;
    },
    [activeProfile.id, bumpDataRevision],
  );

  const handleRunAutomation = useCallback(
    async (mode: AutomationMode): Promise<AutomationRunResult> => {
      if (mode === "creator") {
        setSocialTab("agent");
        setDrawerSection("social");
        setDrawerOpen(true);
        const result: AutomationRunResult = {
          mode,
          title: "Creator Mode",
          startedAt: Date.now(),
          steps: [
            { label: "Creator Studio", status: "completed", detail: "AI Agent व वीडियो आइडिया टैब खोला गया।" },
            { label: "Script / Drafts", status: "completed", detail: "नया वीडियो/रील स्क्रिप्ट तैयार करने के लिए उपलब्ध।" },
            { label: "Camera", status: "needs_action", detail: "रिकॉर्डिंग के लिए अनुमति देकर Camera बटन दबाएँ।" },
          ],
        };
        setLastAutomation(result);
        return result;
      }

      if (mode === "study") {
        const studyTimer: TimerAlarmItem = {
          id: createId("tmr"),
          userId: activeProfile.id,
          kind: "timer",
          label: "Study Focus Timer (25m)",
          targetAt: Date.now() + 25 * 60_000,
          durationSec: 25 * 60,
          active: true,
          fired: false,
          createdAt: Date.now(),
        };
        await saveTimer(studyTimer);
        bumpDataRevision();
        setDrawerSection("study");
        setDrawerOpen(true);
        const result: AutomationRunResult = {
          mode,
          title: "Study Mode",
          startedAt: Date.now(),
          steps: [
            { label: "Study Timer", status: "completed", detail: "25 मिनट का पढ़ाई टाइमर चालू हो गया।" },
            { label: "Study Assistant", status: "completed", detail: "Class 11 Science सहायता पैनल खोला गया।" },
            {
              label: "Android Focus / DND",
              status: "unavailable_in_browser",
              detail: "ब्राउज़र फ़ोन का DND/Focus Mode नहीं बदल सकता; ऊपर से स्वाइप करके स्वयं चालू करें।",
            },
          ],
        };
        setLastAutomation(result);
        return result;
      }

      // good_night
      handleSetMusicSleepTimer(30);
      setDrawerSection("hub");
      setDrawerOpen(true);
      const result: AutomationRunResult = {
        mode,
        title: "Good Night Mode",
        startedAt: Date.now(),
        steps: [
          { label: "Music Sleep Timer", status: "completed", detail: "30 मिनट बाद ZOYA म्यूज़िक बंद होगा।" },
          { label: "Next-Day Alarm", status: "needs_action", detail: "Smart Hub > टाइमर टैब से सुबह का अलार्म सेट करें।" },
          {
            label: "Do Not Disturb",
            status: "unavailable_in_browser",
            detail: "वेब ब्राउज़र Android DND चालू नहीं कर सकता।",
          },
        ],
      };
      setLastAutomation(result);
      return result;
    },
    [activeProfile.id, bumpDataRevision, handleSetMusicSleepTimer],
  );

  const handleRunOfflineCommand = useCallback(
    async (raw: string): Promise<string> => {
      const text = raw.toLowerCase();
      if (/समय|time|kitna baja|बजा/.test(text)) {
        return `अभी का समय (IST): ${formatIstTime(new Date(), true)}`;
      }
      if (/तारीख|date|आज|aaj/.test(text)) {
        return `आज की तारीख: ${formatIstDateLong(new Date())}`;
      }
      if (/बैटरी|battery|health/.test(text)) {
        const snap = await readDeviceHealthSnapshot();
        return snap.batteryLevel !== null
          ? `बैटरी: ${snap.batteryLevel}% ${snap.batteryCharging ? "(चार्जिंग चालू)" : "(बैटरी पर)"} · इंटरनेट: ${snap.online ? "ऑनलाइन" : "ऑफ़लाइन"}`
          : `इस ब्राउज़र में बैटरी API उपलब्ध नहीं है। इंटरनेट: ${snap.online ? "ऑनलाइन" : "ऑफ़लाइन"}`;
      }
      if (/टॉर्च|torch|flashlight/.test(text)) {
        const turnOff = /बंद|off|band/.test(text);
        const res = await handleToggleTorch(!turnOff);
        return res.note;
      }
      if (/टाइमर|timer/.test(text)) {
        const m = /(\d+)/.exec(text);
        const mins = Math.max(1, Math.min(720, Number(m?.[1] || 5)));
        await saveTimer({
          id: createId("tmr"),
          userId: activeProfile.id,
          kind: "timer",
          label: `${mins} मिनट टाइमर (ऑफ़लाइन)`,
          targetAt: Date.now() + mins * 60_000,
          durationSec: mins * 60,
          active: true,
          fired: false,
          createdAt: Date.now(),
        });
        bumpDataRevision();
        return `${mins} मिनट का टाइमर शुरू कर दिया गया है।`;
      }
      if (/creator/.test(text)) {
        await handleRunAutomation("creator");
        return "Creator Mode शुरू किया गया।";
      }
      if (/study|पढ़ाई/.test(text)) {
        await handleRunAutomation("study");
        return "Study Mode शुरू किया गया (25 मिनट टाइमर)।";
      }
      if (/good night|शुभ रात्रि/.test(text)) {
        await handleRunAutomation("good_night");
        return "Good Night Mode शुरू किया गया (30m स्लीप टाइमर)।";
      }
      return "ऑफ़लाइन कमांड: 'समय', 'तारीख', 'बैटरी', 'टॉर्च जलाओ/बंद करो', '5 मिनट टाइमर', 'Creator Mode', 'Study Mode', या 'Good Night Mode' लिखें।";
    },
    [activeProfile.id, bumpDataRevision, handleRunAutomation, handleToggleTorch],
  );

  const assistant = useVoiceAssistant({
    activeProfile,
    guestSaveConsent,
    onDataChanged: bumpDataRevision,
    onOpenSocialManager: handleOpenSocialManager,
    onMusicResults: handleMusicResults,
    onMusicControl: handleMusicControl,
    onOpenCalling: () => {
      setDrawerSection("calling");
      setDrawerOpen(true);
    },
    onRequestCallFromVoice: (req) => {
      setCallBanner(null);
      setPendingCall(req);
    },
    onConfirmOrCancelCallFromVoice: handleConfirmOrCancelCallFromVoice,
    onToggleTorch: handleToggleTorch,
    onPrepareWhatsApp: (req) => setPendingWhatsApp(req),
    onSetMusicSleepTimer: handleSetMusicSleepTimer,
    onRunAutomation: handleRunAutomation,
    onOpenHub: () => {
      setDrawerSection("hub");
      setDrawerOpen(true);
    },
  });

  useEffect(() => {
    const el = cameraVideoRef.current;
    if (!el) return;
    if (assistant.cameraStream) {
      el.srcObject = assistant.cameraStream;
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [assistant.cameraStream]);

  const handleSelectProfile = useCallback(
    async (profile: UserProfile) => {
      if (assistant.isConnected || assistant.state === "CONNECTING") {
        await assistant.stopSession();
      }
      assistant.clearContinuedContext();
      setGuestSaveConsent(false);
      setActiveProfile(profile);
      bumpDataRevision();
    },
    [assistant, bumpDataRevision],
  );

  const handleStartGuest = useCallback(async () => {
    if (assistant.isConnected || assistant.state === "CONNECTING") {
      await assistant.stopSession();
    }
    assistant.clearContinuedContext();
    setGuestSaveConsent(false);
    setActiveProfile(buildGuestProfile());
    bumpDataRevision();
  }, [assistant, bumpDataRevision]);

  const handleOrbClick = () => {
    if (assistant.state === "IDLE" || assistant.state === "ERROR") {
      void assistant.startSession();
    } else {
      void assistant.stopSession();
    }
  };

  const openSection = (section: DashboardSection) => {
    setDrawerSection(section);
    setDrawerOpen(true);
  };

  const initials = (activeProfile.displayName || "Z")
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const isLive =
    assistant.isConnected ||
    assistant.state === "LISTENING" ||
    assistant.state === "THINKING" ||
    assistant.state === "SPEAKING";

  const activeCaption =
    assistant.state === "SPEAKING" && assistant.liveZoyaCaption
      ? assistant.liveZoyaCaption
      : assistant.liveUserCaption || assistant.liveZoyaCaption;

  const emotionAnalysis = detectConversationalEmotion({
    userText: assistant.liveUserCaption,
    zoyaText: assistant.liveZoyaCaption,
    state: assistant.state,
    moodOverride: avatarMood,
  });

  const activeGesture: AvatarGesture =
    manualGesture !== "none" ? manualGesture : emotionAnalysis.gesture;

  const handleAuthenticated = useCallback((user: SafeAuthUser, token: string) => {
    setAuthToken(token);
    setDrawerOpen(false);
    setDrawerSection("home");
    setAuthUser(user);
  }, []);

  const performLocalLogout = useCallback(async () => {
    try {
      await assistant.stopSession();
      if (assistant.cameraActive) {
        await assistant.toggleCamera();
      }
    } catch {
      // Proceed cleanly even if media stop throws
    }
    assistant.clearContinuedContext();
    setPendingCall(null);
    setPendingWhatsApp(null);
    setDrawerOpen(false);
    setDrawerSection("home");
    setGuestSaveConsent(false);
    setMusic((prev) => ({
      ...prev,
      tracks: [],
      currentIndex: -1,
      isPlaying: false,
      stopSignal: prev.stopSignal + 1,
      sleepTimerEndsAt: null,
      controlNotice: null,
    }));
    setProfiles([]);
    setActiveProfile(buildGuestProfile("unauthenticated"));
    setAuthToken(null);
    setAuthUser(null);
  }, [assistant]);

  const handleLogout = useCallback(() => {
    void (async () => {
      await logoutServerSession();
      await performLocalLogout();
    })();
  }, [performLocalLogout]);

  useEffect(() => {
    setOnUnauthorized(() => {
      void performLocalLogout();
    });
    return () => setOnUnauthorized(null);
  }, [performLocalLogout]);

  const firstPendingMemory = assistant.pendingMemories[0];

  // While restoring verified session cookie, show minimal dark splash (never flashes private data)
  if (authChecking) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#060913] text-slate-100 flex flex-col items-center justify-center gap-3 p-6">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-cyan-400 via-indigo-500 to-fuchsia-500 p-[2px] animate-pulse">
          <div className="h-full w-full rounded-[14px] bg-[#0b1020] flex items-center justify-center text-sm font-bold text-cyan-300">
            Z
          </div>
        </div>
        <p className="text-sm font-semibold tracking-wide text-white/90">ZOYA AI</p>
        <p className="text-xs text-slate-400">सुरक्षित सत्र जाँचा जा रहा है...</p>
      </div>
    );
  }

  // Mandatory Authentication Gate: Public URL always shows Login Screen first
  if (!authUser) {
    return <LoginScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#090512] text-white flex flex-col">
      {/* Velvety Obsidian-Violet Silk Backdrop */}
      {!backdropFailed && (
        <img
          src={BACKDROP_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-70"
        />
      )}
      {/* Peaceful devotional rose-gold + deep Vrindavan violet ambient gradient scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 42%, rgba(217, 70, 239, 0.2) 0%, rgba(251, 191, 36, 0.06) 28%, rgba(12, 6, 26, 0.62) 56%, rgba(7, 3, 15, 0.95) 100%)",
        }}
      />

      {/* Clean Single-Row Responsive Top Bar */}
      <header className="relative z-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8 pt-safe pb-2 shrink-0 min-w-0">
        <span className="font-display text-base sm:text-xl font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
          {APP_NAME}
        </span>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {/* Active Profile Avatar Button */}
          <button
            type="button"
            onClick={() => openSection("profile")}
            aria-label={`प्रोफ़ाइल: ${activeProfile.displayName}`}
            className="flex items-center gap-2 min-h-[38px] sm:min-h-[40px] pl-1 pr-1 sm:pr-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-amber-300 via-pink-500 to-violet-700 flex items-center justify-center shrink-0">
              {activeProfile.photoDataUrl ? (
                <img
                  src={activeProfile.photoDataUrl}
                  alt={activeProfile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : activeProfile.role === "guest" ? (
                <User className="w-4 h-4 text-white" />
              ) : (
                <span className="text-[11px] font-semibold text-white">{initials}</span>
              )}
            </div>
            <span className="text-xs font-medium text-purple-100 max-w-[110px] truncate hidden sm:inline">
              {activeProfile.nickname || activeProfile.displayName}
            </span>
          </button>

          {/* Quick Music Shortcut */}
          <button
            type="button"
            onClick={() => openSection("music")}
            aria-label="Music Player खोलें"
            title="Music"
            className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-pink-300/[0.16] text-pink-200 transition-colors cursor-pointer shrink-0"
          >
            <Music className="w-4 h-4" />
          </button>

          {/* Personal AI Dashboard Button (opens responsive navigation drawer) */}
          <button
            type="button"
            onClick={() => openSection("home")}
            aria-label="Personal AI Dashboard खोलें"
            title="Dashboard"
            className="relative flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-amber-200/[0.16] text-amber-100 transition-colors cursor-pointer shrink-0"
          >
            <LayoutGrid className="w-4 h-4" />
            {assistant.pendingMemories.length > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-2 right-2 w-2 h-2 rounded-full bg-pink-400"
              />
            )}
          </button>
        </div>
      </header>

      {/* Main Voice-First Center Stage (safely scrollable on very short screens) */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-3 sm:px-6 py-1 sm:py-2 min-h-0 min-w-0 w-full overflow-y-auto overflow-x-hidden zoya-scroll">
        {/* Prominent Animated Glowing Heart with "राधे राधे" */}
        <div className="mb-1.5 sm:mb-3 flex flex-col items-center gap-1 shrink-0 max-w-full">
          <RadheHeart />
          {assistant.continuedTitle && (
            <div className="inline-flex items-center gap-2 text-xs text-pink-200/90">
              <span>जारी बातचीत: {assistant.continuedTitle}</span>
              <button
                type="button"
                onClick={assistant.clearContinuedContext}
                aria-label="Clear continued conversation"
                className="text-purple-200/60 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Center Living Animated 2.5D Female AI Character OR Voice Orb */}
        <div className="flex flex-col items-center justify-center my-1">
          {stageVisual === "avatar" ? (
            <ZoyaAvatar
              state={assistant.state}
              mood={avatarMood}
              emotion={emotionAnalysis.emotion}
              gesture={activeGesture}
              isLaughing={emotionAnalysis.isLaughing}
              animationEnabled={animationEnabled}
              userGaze={assistant.userFaceGaze}
              getAudioLevels={assistant.getAudioLevels}
              onClick={handleOrbClick}
              size="stage"
              showLabel={true}
            />
          ) : (
            <VoiceOrb
              state={assistant.state}
              getAudioLevels={assistant.getAudioLevels}
              onClick={handleOrbClick}
            />
          )}
          {/* Compact static stage controls (no backdrop-blur over WebGL, no pulsating dots) */}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => setStageVisual((v) => (v === "avatar" ? "orb" : "avatar"))}
              className="rounded-full border border-white/12 bg-[#160b29]/90 px-3 py-1 text-[10px] font-medium text-purple-100/85 hover:bg-[#231240] cursor-pointer"
            >
              {stageVisual === "avatar" ? "Orb दृश्य" : "Live 2.5D अवतार"}
            </button>
            {stageVisual === "avatar" && (
              <button
                type="button"
                onClick={() => setAnimationEnabled((v) => !v)}
                aria-label="Character Animation On/Off"
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[10px] font-medium cursor-pointer ${
                  animationEnabled
                    ? "border-pink-400/40 bg-pink-500/20 text-pink-100"
                    : "border-white/12 bg-[#160b29]/90 text-zinc-300"
                }`}
              >
                {animationEnabled ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                {animationEnabled ? "Animation ON" : "Animation OFF"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void assistant.toggleCamera()}
              aria-label={assistant.cameraActive ? "कैमरा बंद करें" : "कैमरा चालू करें"}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[10px] font-medium cursor-pointer ${
                assistant.cameraActive
                  ? "border-emerald-400/50 bg-emerald-600/25 text-emerald-100"
                  : "border-white/12 bg-[#160b29]/90 text-purple-100/85 hover:bg-[#231240]"
              }`}
            >
              <Camera className="w-2.5 h-2.5" />
              {assistant.cameraActive ? "Camera ON" : "Camera"}
            </button>
          </div>
        </div>

        {/* Live Sound Waveform */}
        <div className="w-full flex items-center justify-center mt-2 sm:mt-3 mb-2">
          <Waveform state={assistant.state} getAudioLevels={assistant.getAudioLevels} />
        </div>

        {/* Explicit 6-State Status Readout */}
        <StatusIndicator
          state={assistant.state}
          isMuted={assistant.isMuted}
          reconnectAttempt={assistant.reconnectAttempt}
          saveStatus={assistant.saveStatus}
          lastSavedAt={assistant.lastSavedAt}
        />

        {/* Subtle Transient Live Caption */}
        <div className="mt-3 min-h-[40px] max-w-md sm:max-w-xl px-4 text-center flex items-center justify-center">
          {assistant.state === "ERROR" && assistant.errorMessage ? (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-100 leading-snug">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
              <span>{assistant.errorMessage}</span>
            </div>
          ) : isLive && activeCaption ? (
            <p className="text-sm text-purple-100/85 line-clamp-2 leading-relaxed transition-opacity duration-200">
              {activeCaption}
            </p>
          ) : null}
        </div>
      </main>

      {/* Camera Vision Mini Preview with clear Camera ON & Face Recognition status */}
      {assistant.cameraActive && (
        <div className="fixed top-[calc(env(safe-area-inset-top)+3.75rem)] right-3 sm:right-6 z-30 w-28 sm:w-40 md:w-44 max-w-[40vw] aspect-[3/4] rounded-2xl overflow-hidden bg-black/80 border border-emerald-400/60 shadow-xl">
          <video
            ref={cameraVideoRef}
            muted
            playsInline
            className={`w-full h-full object-cover ${assistant.cameraFacing === "user" ? "-scale-x-100" : ""}`}
          />
          <button
            type="button"
            onClick={() => void assistant.switchCamera()}
            aria-label="कैमरा बदलें"
            className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer hover:bg-black/90"
          >
            <SwitchCamera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void assistant.toggleCamera()}
            aria-label="कैमरा बंद करें"
            className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer hover:bg-black/90"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <div className="absolute bottom-1.5 left-1.5 right-1.5 space-y-1">
            {assistant.faceStatusMessage && (
              <div className="rounded-md bg-black/80 px-2 py-0.5 text-[9px] font-medium text-amber-100 text-center truncate">
                {assistant.faceStatusMessage}
              </div>
            )}
            {assistant.combinedIdentity?.status === "mismatch" && (
              <div className="rounded-md bg-rose-950/95 border border-rose-400/60 px-2 py-0.5 text-[9px] font-semibold text-rose-100 text-center leading-tight">
                {assistant.combinedIdentity.summaryHi}
              </div>
            )}
            <div className="inline-flex items-center gap-1.5 rounded-md bg-black/80 px-2 py-0.5 text-[9px] font-semibold text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Camera ON · {assistant.cameraFacing === "user" ? "फ्रंट" : "बैक"}
            </div>
          </div>
        </div>
      )}

      {/* Compact Speaker / Combined Face+Voice Identity Feedback during live talk */}
      {!drawerOpen &&
        assistant.isConnected &&
        (assistant.speakerStatusMessage ||
          (assistant.combinedIdentity && assistant.combinedIdentity.status !== "none")) && (
          <div className="fixed top-[calc(env(safe-area-inset-top)+3.6rem)] left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-1.5rem)] sm:max-w-md pointer-events-none">
            <div
              className={`rounded-full px-3.5 py-1 text-[11px] font-medium text-center border backdrop-blur-md shadow-lg truncate ${
                assistant.combinedIdentity?.status === "mismatch" ||
                assistant.detectedSpeaker?.status === "owner_mismatch"
                  ? "bg-rose-950/90 border-rose-400/50 text-rose-100"
                  : assistant.combinedIdentity?.status === "both_match" ||
                      assistant.detectedSpeaker?.status === "matched"
                    ? "bg-emerald-950/85 border-emerald-400/40 text-emerald-100"
                    : "bg-[#1a0e2e]/85 border-white/15 text-purple-100"
              }`}
            >
              {assistant.combinedIdentity &&
              assistant.combinedIdentity.status !== "none" &&
              (assistant.combinedIdentity.status === "mismatch" ||
                assistant.combinedIdentity.status === "both_match")
                ? assistant.combinedIdentity.summaryHi
                : assistant.speakerStatusMessage}
            </div>
          </div>
        )}

      {/* Explicit Consent Card for Voice-Triggered Face Enrollment (e.g. "जोया, इनका नाम सोभित है।") */}
      {assistant.pendingFaceEnroll && !drawerOpen && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+6.75rem)] left-3 right-3 sm:left-8 sm:right-auto sm:w-88 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-9rem)] overflow-y-auto z-40 rounded-2xl bg-[#180d2c]/98 backdrop-blur-xl border border-emerald-400/45 p-4 shadow-2xl space-y-2.5 zoya-scroll">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-semibold text-emerald-200">
              फेस प्रोफ़ाइल सेव करने की सहमति दें
            </div>
            <button
              type="button"
              onClick={() => {
                setVoiceFaceConsentChecked(false);
                setVoiceFaceFeedback(null);
                assistant.dismissPendingFaceEnroll();
              }}
              className="text-purple-200/60 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-white leading-relaxed">
            नाम: <strong>{assistant.pendingFaceEnroll.personName}</strong>
            {assistant.pendingFaceEnroll.isOwner ? " (मुख्य ओनर)" : ""}
          </p>
          <label className="flex items-start gap-2 text-[11px] text-purple-100/85 cursor-pointer leading-snug">
            <input
              type="checkbox"
              checked={voiceFaceConsentChecked}
              onChange={(e) => setVoiceFaceConsentChecked(e.target.checked)}
              className="mt-0.5 accent-emerald-500 w-4 h-4 shrink-0"
            />
            <span>
              मैं पुष्टि करता हूँ कि {assistant.pendingFaceEnroll.personName} की स्पष्ट सहमति से उनका चेहरा केवल इस डिवाइस पर सेव किया जाए।
            </span>
          </label>
          {voiceFaceFeedback && <p className="text-[11px] text-amber-200">{voiceFaceFeedback}</p>}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setVoiceFaceConsentChecked(false);
                setVoiceFaceFeedback(null);
                assistant.dismissPendingFaceEnroll();
              }}
              className="px-3 py-1.5 rounded-lg text-xs text-purple-200/75 hover:text-white cursor-pointer"
            >
              नहीं
            </button>
            <button
              type="button"
              disabled={!voiceFaceConsentChecked || voiceFaceBusy}
              onClick={async () => {
                if (!assistant.pendingFaceEnroll) return;
                setVoiceFaceBusy(true);
                setVoiceFaceFeedback(null);
                const res = await assistant.confirmEnrollFaceFromVoice(assistant.pendingFaceEnroll);
                setVoiceFaceBusy(false);
                setVoiceFaceConsentChecked(false);
                if (!res.ok) setVoiceFaceFeedback(res.message);
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-45"
            >
              {voiceFaceBusy ? "सेव हो रहा है..." : "हाँ, सहमति से सेव करें"}
            </button>
          </div>
        </div>
      )}

      {/* Sensitive Memory Consent Card (only for sensitive personal info) */}
      {firstPendingMemory && !drawerOpen && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+6.75rem)] left-3 right-3 sm:left-auto sm:right-8 sm:w-80 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-9rem)] overflow-y-auto z-30 rounded-2xl bg-[#180d2c]/95 backdrop-blur-xl border border-amber-300/35 p-4 shadow-2xl space-y-2.5 zoya-scroll">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-200">
              <Brain className="w-4 h-4" />
              <span>संवेदनशील जानकारी — अनुमति दें?</span>
            </div>
            <button
              type="button"
              onClick={() => assistant.dismissMemorySuggestion(firstPendingMemory.id)}
              className="text-purple-200/50 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-white leading-relaxed">{firstPendingMemory.content}</p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => assistant.dismissMemorySuggestion(firstPendingMemory.id)}
              className="px-3 py-1.5 rounded-lg text-xs text-purple-200/75 hover:text-white cursor-pointer"
            >
              अभी नहीं
            </button>
            <button
              type="button"
              onClick={() => void assistant.approveMemorySuggestion(firstPendingMemory)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-fuchsia-600 hover:bg-fuchsia-500 text-white cursor-pointer"
            >
              सेव करें
            </button>
          </div>
        </div>
      )}

      {/* Safe Website Launcher Card */}
      {assistant.websitePrompt && !drawerOpen && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+6.75rem)] left-3 right-3 sm:right-auto sm:left-8 sm:w-80 max-w-[calc(100vw-1.5rem)] z-30 rounded-2xl bg-[#180d2c]/95 backdrop-blur-xl border border-violet-400/35 p-3.5 sm:p-4 shadow-2xl flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[11px] text-purple-200/60">सुरक्षित लिंक तैयार है</p>
            <p className="text-sm font-medium text-white truncate">
              {assistant.websitePrompt.label}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={assistant.websitePrompt.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={assistant.dismissWebsitePrompt}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-semibold text-white"
            >
              खोलें
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={assistant.dismissWebsitePrompt}
              className="p-1.5 text-purple-200/50 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom Voice Control Dock */}
      <footer className="relative z-20 flex flex-col items-center gap-1.5 sm:gap-2 px-3 sm:px-4 pt-1.5 sm:pt-2 pb-safe shrink-0 w-full max-w-full min-w-0">
        <MicrophoneButton
          state={assistant.state}
          isMuted={assistant.isMuted}
          isConnected={assistant.isConnected}
          cameraActive={assistant.cameraActive}
          onStart={() => void assistant.startSession()}
          onStop={() => void assistant.stopSession()}
          onStopSpeaking={assistant.stopSpeaking}
          onToggleMute={assistant.toggleMute}
          onReconnect={() => void assistant.reconnect()}
          onToggleCamera={() => void assistant.toggleCamera()}
        />
        <p className="text-[10px] text-purple-200/45 tracking-wide text-center leading-tight">
          {authUser.role === "owner"
            ? `क्रिएटर: ${CREATOR_NAME} · तकनीक: Google Gemini`
            : `ZOYA AI · सुरक्षित निजी अकाउंट · तकनीक: Google Gemini`}
        </p>
      </footer>

      {/* Role-Gated Personal AI Dashboard Drawer */}
      <ControlCenter
        open={drawerOpen}
        initialSection={drawerSection}
        onClose={() => setDrawerOpen(false)}
        activeProfile={activeProfile}
        authUser={authUser}
        onLogout={handleLogout}
        profiles={profiles}
        activeModel={assistant.activeModel}
        guestSaveConsent={guestSaveConsent}
        dataRevision={dataRevision}
        lastSavedAt={assistant.lastSavedAt}
        pendingMemories={assistant.pendingMemories}
        toolActivities={assistant.toolActivities}
        onGuestConsentChange={setGuestSaveConsent}
        onSelectProfile={(p) => void handleSelectProfile(p)}
        onStartGuest={() => void handleStartGuest()}
        onProfilesChanged={reloadProfiles}
        onUpdateActiveProfile={(updated) => {
          setActiveProfile(updated);
          void assistant.refreshLiveContext();
        }}
        onApproveSuggestion={assistant.approveMemorySuggestion}
        onDismissSuggestion={assistant.dismissMemorySuggestion}
        onContinueConversation={assistant.continueConversation}
        onDataChanged={() => {
          bumpDataRevision();
          void assistant.refreshLiveContext();
        }}
        socialTab={socialTab}
        socialChannel={socialChannel}
        voiceState={assistant.state}
        avatarMood={avatarMood}
        detectedEmotion={emotionAnalysis.emotion}
        activeGesture={manualGesture}
        detectedGesture={emotionAnalysis.gesture}
        onGestureChange={setManualGesture}
        isLaughing={emotionAnalysis.isLaughing}
        animationEnabled={animationEnabled}
        onAnimationEnabledChange={setAnimationEnabled}
        userGaze={assistant.userFaceGaze}
        onAvatarMoodChange={setAvatarMood}
        getAudioLevels={assistant.getAudioLevels}
        music={music}
        onMusicSearch={handleMusicSearch}
        onMusicSelectTrack={(idx) => setMusic((prev) => ({ ...prev, currentIndex: idx, isPlaying: true }))}
        onMusicTogglePlay={() => handleMusicControl({ action: music.isPlaying ? "pause" : "play" })}
        onMusicStop={() => handleMusicControl({ action: "stop" })}
        onMusicNext={() => handleMusicControl({ action: "next" })}
        onMusicPrev={() => handleMusicControl({ action: "prev" })}
        onMusicVolume={(v) => handleMusicControl({ action: "volume_set", volume: v })}
        onMusicToggleMute={() => handleMusicControl({ action: music.isMuted ? "unmute" : "mute" })}
        onMusicPlaybackRate={(rate) => handleMusicControl({ action: "speed_set", speed: rate })}
        onMusicSetSleepTimer={handleSetMusicSleepTimer}
        onMusicClear={() => handleMusicControl({ action: "close" })}
        onRequestCall={handleRequestCallManual}
        torchOn={torchOn}
        onToggleTorch={handleToggleTorch}
        onRunAutomation={handleRunAutomation}
        lastAutomation={lastAutomation}
        onPrepareWhatsApp={(req) => setPendingWhatsApp(req)}
        onRunOfflineCommand={handleRunOfflineCommand}
      />

      {/* Timer / Alarm Finished Alert Banner */}
      {firedTimerAlert && (
        <div className="fixed top-[calc(env(safe-area-inset-top)+4rem)] left-1/2 -translate-x-1/2 z-[65] w-[calc(100vw-1.5rem)] max-w-sm rounded-2xl border border-amber-300/70 bg-[#22110b]/98 backdrop-blur-xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlarmClock className="h-5 w-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-100">समय पूरा हो गया!</p>
              <p className="text-xs text-white truncate">{firedTimerAlert.label}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFiredTimerAlert(null)}
            className="rounded-xl bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black cursor-pointer shrink-0"
          >
            बंद करें
          </button>
        </div>
      )}

      {/* Mandatory WhatsApp Message Preview & Disambiguation Card */}
      {pendingWhatsApp && (
        <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[410px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-8rem)] overflow-y-auto z-[61] rounded-2xl border border-emerald-400/50 bg-[#0d1c17]/98 backdrop-blur-xl p-4 shadow-2xl space-y-3 zoya-scroll">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
              <MessageCircle className="h-4 w-4 text-emerald-300" />
              <span>
                {pendingWhatsApp.selected
                  ? "WhatsApp संदेश Preview व पुष्टि"
                  : "कई मिलते-जुलते कॉन्टैक्ट मिले — सही व्यक्ति चुनें"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingWhatsApp(null)}
              aria-label="WhatsApp रद्द करें"
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!pendingWhatsApp.selected ? (
            <div className="space-y-1.5 max-h-52 overflow-y-auto zoya-scroll">
              {pendingWhatsApp.candidates.map((cand) => (
                <button
                  key={`${cand.id || cand.phone}-${cand.name}`}
                  type="button"
                  onClick={() =>
                    setPendingWhatsApp((prev) => (prev ? { ...prev, selected: cand } : prev))
                  }
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-emerald-500/20 px-3 py-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {cand.name}
                      {cand.relationship ? ` (${cand.relationship})` : ""}
                    </p>
                    <p className="text-[11px] text-zinc-300 tabular-nums">
                      {formatPhoneDisplay(cand.phone)}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-200 shrink-0">चुनें</span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 space-y-1">
                <p className="text-xs font-semibold text-white">
                  प्राप्तकर्ता: {pendingWhatsApp.selected.name}
                  <span className="ml-1.5 font-normal text-emerald-200 tabular-nums">
                    ({formatPhoneDisplay(pendingWhatsApp.selected.phone)})
                  </span>
                </p>
                <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {pendingWhatsApp.message}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingWhatsApp(null)}
                  className="rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 px-3 py-2 text-xs text-zinc-200 cursor-pointer"
                >
                  रद्द करें
                </button>
                {buildWhatsAppUri(pendingWhatsApp.selected.phone, pendingWhatsApp.message) && (
                  <a
                    href={buildWhatsAppUri(pendingWhatsApp.selected.phone, pendingWhatsApp.message)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      const target = pendingWhatsApp.selected!;
                      void addAuditLog({
                        userId: activeProfile.id,
                        action: "whatsapp_open",
                        detail: `WhatsApp चैट खोली गई: ${target.name} (${formatPhoneDisplay(target.phone)})`,
                        status: "confirmed",
                      }).then(() => bumpDataRevision());
                      setPendingWhatsApp(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    WhatsApp खोलें (Send करें)
                  </a>
                )}
              </div>
              <p className="text-[10px] text-zinc-400 leading-snug">
                सुरक्षा नोट: आधिकारिक WhatsApp लिंक (wa.me) खुलेगा — अंतिम बार Send बटन आपको WhatsApp में दबाना होगा।
              </p>
            </>
          )}
        </div>
      )}

      {/* Mandatory Call Confirmation & Disambiguation Safety Card (renders above drawer too) */}
      {pendingCall && (
        <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[400px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-8rem)] overflow-y-auto z-[60] rounded-2xl border border-emerald-400/50 bg-[#140b24]/98 backdrop-blur-xl p-4 shadow-2xl space-y-3 zoya-scroll">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
              <PhoneCall className="h-4 w-4 text-emerald-300" />
              <span>
                {pendingCall.selected
                  ? "कॉल लगाने की पुष्टि करें"
                  : "कई मिलते-जुलते कॉन्टैक्ट मिले — सही व्यक्ति चुनें"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCancelPendingCall("manual")}
              aria-label="कॉल रद्द करें"
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!pendingCall.selected ? (
            <div className="space-y-1.5 max-h-52 overflow-y-auto zoya-scroll">
              {pendingCall.candidates.map((cand) => (
                <button
                  key={`${cand.id || cand.phone}-${cand.name}`}
                  type="button"
                  onClick={() =>
                    setPendingCall((prev) => (prev ? { ...prev, selected: cand } : prev))
                  }
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-emerald-500/20 px-3 py-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {cand.name}
                      {cand.relationship ? ` (${cand.relationship})` : ""}
                    </p>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      {formatPhoneDisplay(cand.phone)}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-200 shrink-0">चुनें</span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                <p className="text-sm font-semibold text-white">
                  {pendingCall.selected.name}
                  {pendingCall.selected.relationship
                    ? ` (${pendingCall.selected.relationship})`
                    : ""}
                </p>
                <p className="text-xs text-emerald-200 tabular-nums mt-0.5">
                  {formatPhoneDisplay(pendingCall.selected.phone)}
                </p>
              </div>

              {callBanner && (
                <p className="text-[11px] text-amber-200 leading-snug">{callBanner}</p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleCancelPendingCall("manual")}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 px-3 py-2 text-xs font-medium text-rose-100 cursor-pointer"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  रद्द करें
                </button>
                {buildTelUri(pendingCall.selected.phone) && (
                  <a
                    href={buildTelUri(pendingCall.selected.phone)!}
                    onClick={() => {
                      const target = pendingCall.selected!;
                      void addCallLog({
                        userId: activeProfile.id,
                        contactName: target.name,
                        phone: target.phone,
                        status: "dialer_opened",
                        source: pendingCall.toolCallId ? "voice" : "manual",
                      }).then(() => bumpDataRevision());
                      void addAuditLog({
                        userId: activeProfile.id,
                        action: "phone_call_dialer",
                        detail: `फ़ोन डायलर खोला गया: ${target.name} (${formatPhoneDisplay(target.phone)})`,
                        status: "confirmed",
                      });
                      setPendingCall(null);
                      setCallBanner(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    हाँ, कॉल लगाएँ
                  </a>
                )}
              </div>
              <p className="text-[10px] text-zinc-400 leading-snug">
                सुरक्षा नोट: यह बटन फ़ोन का असली Dialer खोलेगा। चालू फ़ोन कॉल केवल फ़ोन ऐप के लाल बटन से काटी जा सकती है।
              </p>
            </>
          )}
        </div>
      )}

      {/* Persistent Embedded YouTube Music Mini-Player (stays alive across tabs) */}
      <MusicDockPlayer
        music={music}
        onTogglePlay={() => handleMusicControl({ action: music.isPlaying ? "pause" : "play" })}
        onStop={() => handleMusicControl({ action: "stop" })}
        onNext={() => handleMusicControl({ action: "next" })}
        onPrev={() => handleMusicControl({ action: "prev" })}
        onOpenPlayer={() => {
          setDrawerSection("music");
          setDrawerOpen(true);
        }}
        onClose={() => handleMusicControl({ action: "close" })}
        onPlayerMeta={(meta) => {
          setMusic((prev) => ({
            ...prev,
            playerReady: meta.ready !== undefined ? meta.ready : prev.playerReady,
            availableRates: meta.availableRates !== undefined ? meta.availableRates : prev.availableRates,
            controlNotice: meta.notice !== undefined ? meta.notice : prev.controlNotice,
            isPlaying: meta.isPlaying !== undefined ? meta.isPlaying : prev.isPlaying,
            playbackRate: meta.playbackRate !== undefined ? meta.playbackRate : prev.playbackRate,
          }));
        }}
      />
    </div>
  );
}
