import { useCallback, useEffect, useRef, useState } from "react";
import { AudioPlayer } from "../services/AudioPlayer";
import { AudioStreamer } from "../services/AudioStreamer";
import {
  authFetch,
  getAuthToken,
  syncConversationToServer,
  syncMemoryToServer,
  syncMessageToServer,
} from "../services/authClient";
import { LiveSession, type LiveSessionInitConfig } from "../services/LiveSession";
import {
  addRecognitionHistory,
  addSocialLog,
  addMemory,
  containsSensitiveSecret,
  createId,
  flushRetryQueue,
  findMatchingContacts,
  listCalendarEvents,
  listCallLogs,
  listConversations,
  listFaceProfiles,
  listMessages,
  listProjects,
  listReminders,
  listSocialDrafts,
  listVoiceProfiles,
  normalizeMemoryCategory,
  retrieveRelevantMemories,
  saveConversation,
  saveFaceProfile,
  saveMessage,
  saveReminder,
  saveSocialDraft,
  saveTimer,
  searchUserHistory,
  todayDateKey,
  touchFaceProfileLastSeen,
  touchVoiceProfileLastSeen,
} from "../services/memoryStore";
import {
  cropFaceThumbnail,
  detectAndRecognizeFaces,
  evaluateFaceFrameQuality,
  FACE_MSG_MULTIPLE_FACES,
  FACE_MSG_PAUSED,
  FACE_MSG_UNCLEAR_FACE,
  FACE_MSG_UNKNOWN_PERSON,
  findDuplicateFaceProfile,
  formatCameraErrorMessage,
  formatRecognizedPersonMessage,
} from "../services/faceRecognition";
import {
  extractVoiceEmbedding,
  matchVoiceEmbedding,
  resolveCombinedIdentity,
  SPEAKER_MIN_VOICED_VERIFY_SEC,
  VOICE_MSG_PAUSED,
} from "../services/speakerRecognition";
import {
  readDeviceHealthSnapshot,
  resolveExternalAppAction,
  type ExternalAppTarget,
} from "../services/deviceControl";
import {
  computeNextAlarmTimestamp,
  formatIstDateLong,
  formatIstTime,
  INDIA_FESTIVAL_REFS,
  istDateKey,
} from "../services/timeAndCalendar";
import { formatPhoneDisplay, sanitizePhoneNumber } from "../services/phoneUtils";
import type {
  AutomationMode,
  AutomationRunResult,
  CameraFacing,
  CombinedIdentityResult,
  ConversationRecord,
  FaceMatchResult,
  FaceProfile,
  FaceRelationship,
  HistoryTimeframe,
  MemoryCategory,
  MusicControlAction,
  MusicControlCommand,
  MusicControlResult,
  MusicTrack,
  PendingCallConfirmation,
  PendingFaceEnrollRequest,
  PendingMemorySuggestion,
  PendingWhatsAppMessage,
  SaveSyncStatus,
  SocialTab,
  SpeakerMatchResult,
  TimerAlarmItem,
  ToolActivityItem,
  UserProfile,
  VoiceAssistantState,
  VoiceProfile,
} from "../types/zoya";

export interface SafeWebsitePrompt {
  url: string;
  label: string;
}

export interface UseVoiceAssistantOptions {
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  onDataChanged: () => void;
  onOpenSocialManager?: (tab: SocialTab, channelName?: string) => void;
  onMusicResults?: (payload: {
    query: string;
    tracks: MusicTrack[];
    autoPlay: boolean;
    chromeSearchUrl: string;
    note?: string;
  }) => void;
  onMusicControl?: (cmd: MusicControlCommand) => MusicControlResult;
  onOpenCalling?: () => void;
  onRequestCallFromVoice?: (req: PendingCallConfirmation) => void;
  onConfirmOrCancelCallFromVoice?: (
    decision: "confirm" | "cancel" | "end_active_call",
  ) => { ok: boolean; status?: string; note: string };
  onToggleTorch?: (enabled: boolean) => Promise<{ ok: boolean; active: boolean; note: string }>;
  onPrepareWhatsApp?: (req: PendingWhatsAppMessage) => void;
  onSetMusicSleepTimer?: (minutes: number | null) => void;
  onRunAutomation?: (mode: AutomationMode) => Promise<AutomationRunResult>;
  onOpenHub?: () => void;
}

export function useVoiceAssistant({
  activeProfile,
  guestSaveConsent,
  onDataChanged,
  onOpenSocialManager,
  onMusicResults,
  onMusicControl,
  onOpenCalling,
  onRequestCallFromVoice,
  onConfirmOrCancelCallFromVoice,
  onToggleTorch,
  onPrepareWhatsApp,
  onSetMusicSleepTimer,
  onRunAutomation,
  onOpenHub,
}: UseVoiceAssistantOptions) {
  const [state, setState] = useState<VoiceAssistantState>("IDLE");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>("user");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [activeModel, setActiveModel] = useState<string>("gemini-4-live");
  const [liveUserCaption, setLiveUserCaption] = useState("");
  const [liveZoyaCaption, setLiveZoyaCaption] = useState("");
  const [pendingMemories, setPendingMemories] = useState<PendingMemorySuggestion[]>([]);
  const [pendingFaceEnroll, setPendingFaceEnroll] = useState<PendingFaceEnrollRequest | null>(null);
  const [recognizedFaces, setRecognizedFaces] = useState<FaceMatchResult[]>([]);
  const [userFaceGaze, setUserFaceGaze] = useState<{ x: number; y: number } | null>(null);
  const [faceModelsReady, setFaceModelsReady] = useState(false);
  const [faceStatusMessage, setFaceStatusMessage] = useState<string | null>(null);
  const [detectedSpeaker, setDetectedSpeaker] = useState<SpeakerMatchResult | null>(null);
  const [speakerStatusMessage, setSpeakerStatusMessage] = useState<string | null>(null);
  const [combinedIdentity, setCombinedIdentity] = useState<CombinedIdentityResult | null>(null);
  const [toolActivities, setToolActivities] = useState<ToolActivityItem[]>([]);
  const [websitePrompt, setWebsitePrompt] = useState<SafeWebsitePrompt | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveSyncStatus>(
    activeProfile.role === "guest" && !guestSaveConsent
      ? "temporary"
      : activeProfile.memoryPaused
        ? "paused"
        : "idle",
  );
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [continuedTitle, setContinuedTitle] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const streamerRef = useRef<AudioStreamer | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const sessionRef = useRef<LiveSession | null>(null);
  const stateRef = useRef<VoiceAssistantState>("IDLE");
  const profileRef = useRef<UserProfile>(activeProfile);
  const guestConsentRef = useRef(guestSaveConsent);
  const onDataChangedRef = useRef(onDataChanged);
  const onOpenSocialRef = useRef(onOpenSocialManager);
  const onMusicResultsRef = useRef(onMusicResults);
  const onMusicControlRef = useRef(onMusicControl);
  const onOpenCallingRef = useRef(onOpenCalling);
  const onRequestCallRef = useRef(onRequestCallFromVoice);
  const onConfirmCallRef = useRef(onConfirmOrCancelCallFromVoice);
  const onToggleTorchRef = useRef(onToggleTorch);
  const onPrepareWhatsAppRef = useRef(onPrepareWhatsApp);
  const onSetSleepTimerRef = useRef(onSetMusicSleepTimer);
  const onRunAutomationRef = useRef(onRunAutomation);
  const onOpenHubRef = useRef(onOpenHub);
  const cameraFacingRef = useRef<CameraFacing>("user");
  const convRef = useRef<ConversationRecord | null>(null);
  const seqRef = useRef(0);
  const userBufRef = useRef("");
  const zoyaBufRef = useRef("");
  const sessionTurnsRef = useRef<Array<{ role: "user" | "assistant"; text: string }>>([]);
  const extractionTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectCountRef = useRef(0);
  const manualStopRef = useRef(false);
  const continuedFromRef = useRef<{ id: string; title: string; contextText: string } | null>(null);
  const micLevelRef = useRef(0);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraIntervalRef = useRef<number | null>(null);
  const faceScanIntervalRef = useRef<number | null>(null);
  const faceScanBusyRef = useRef(false);
  const knownFacesRef = useRef<FaceProfile[]>([]);
  const knownVoicesRef = useRef<VoiceProfile[]>([]);
  const lastSpeakerMatchRef = useRef<SpeakerMatchResult | null>(null);
  const lastVoiceCheckAtRef = useRef<number>(0);
  const lastVoiceLogAtRef = useRef<number>(0);
  const lastFaceLogAtRef = useRef<number>(0);
  const lastCombinedKeyRef = useRef<string>("");
  const voiceChunksRef = useRef<Float32Array[]>([]);
  const voiceSampleRateRef = useRef<number>(16000);
  const lastVisibleKeyRef = useRef<string>("");
  const lastFaceMatchesRef = useRef<FaceMatchResult[]>([]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    profileRef.current = activeProfile;
    playerRef.current?.setVolume(activeProfile.outputVolume ?? 1);
    playerRef.current?.setVoiceStyle(activeProfile.voiceSpeed ?? 1, activeProfile.voicePitch ?? 0);
    if (activeProfile.voiceRecognitionPaused) {
      lastSpeakerMatchRef.current = null;
      setDetectedSpeaker(null);
      setSpeakerStatusMessage(VOICE_MSG_PAUSED);
    }
    setSaveStatus(
      activeProfile.role === "guest" && !guestSaveConsent
        ? "temporary"
        : activeProfile.memoryPaused
          ? "paused"
          : "idle",
    );
  }, [activeProfile, guestSaveConsent]);

  useEffect(() => {
    guestConsentRef.current = guestSaveConsent;
  }, [guestSaveConsent]);

  useEffect(() => {
    onDataChangedRef.current = onDataChanged;
  }, [onDataChanged]);

  useEffect(() => {
    onOpenSocialRef.current = onOpenSocialManager;
  }, [onOpenSocialManager]);

  useEffect(() => {
    onMusicResultsRef.current = onMusicResults;
  }, [onMusicResults]);

  useEffect(() => {
    onMusicControlRef.current = onMusicControl;
  }, [onMusicControl]);

  useEffect(() => {
    onOpenCallingRef.current = onOpenCalling;
  }, [onOpenCalling]);

  useEffect(() => {
    onRequestCallRef.current = onRequestCallFromVoice;
  }, [onRequestCallFromVoice]);

  useEffect(() => {
    onConfirmCallRef.current = onConfirmOrCancelCallFromVoice;
  }, [onConfirmOrCancelCallFromVoice]);

  useEffect(() => {
    onToggleTorchRef.current = onToggleTorch;
  }, [onToggleTorch]);

  useEffect(() => {
    onPrepareWhatsAppRef.current = onPrepareWhatsApp;
  }, [onPrepareWhatsApp]);

  useEffect(() => {
    onSetSleepTimerRef.current = onSetMusicSleepTimer;
  }, [onSetMusicSleepTimer]);

  useEffect(() => {
    onRunAutomationRef.current = onRunAutomation;
  }, [onRunAutomation]);

  useEffect(() => {
    onOpenHubRef.current = onOpenHub;
  }, [onOpenHub]);

  useEffect(() => {
    cameraFacingRef.current = cameraFacing;
  }, [cameraFacing]);

  useEffect(() => {
    const handleOnline = () => {
      void flushRetryQueue().then(({ succeeded }) => {
        if (succeeded > 0) {
          setSaveStatus("saved");
          setLastSavedAt(Date.now());
          onDataChangedRef.current();
        }
      });
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, []);

  const canPersist = useCallback(() => {
    const p = profileRef.current;
    if (p.role === "guest") return guestConsentRef.current;
    return p.autoSaveConversations && p.saveTranscriptions;
  }, []);

  const canExtractMemory = useCallback(() => {
    const p = profileRef.current;
    if (!canPersist() || p.memoryPaused || !p.autoExtractMemories) return false;
    return true;
  }, [canPersist]);

  const ensureActiveConversation = useCallback(async (): Promise<ConversationRecord | null> => {
    if (!canPersist()) return null;
    if (convRef.current && convRef.current.userId === profileRef.current.id) {
      return convRef.current;
    }
    const now = Date.now();
    const continued = continuedFromRef.current;
    const conv: ConversationRecord = {
      id: createId("conv"),
      userId: profileRef.current.id,
      title: continued ? `जारी: ${continued.title}` : "जोया से बातचीत",
      summary: "",
      dateKey: todayDateKey(now),
      startedAt: now,
      updatedAt: now,
      messageCount: 0,
      continuedFromId: continued?.id,
    };
    convRef.current = conv;
    seqRef.current = 0;
    setCurrentConversationId(conv.id);
    try {
      await saveConversation(conv);
      void syncConversationToServer(conv);
      return conv;
    } catch {
      setSaveStatus("retrying");
      return conv;
    }
  }, [canPersist]);

  const scheduleMemoryExtraction = useCallback(() => {
    const p = profileRef.current;
    if (!canExtractMemory()) return;
    if (sessionTurnsRef.current.length < 2) return;
    if (extractionTimerRef.current) {
      window.clearTimeout(extractionTimerRef.current);
    }
    extractionTimerRef.current = window.setTimeout(async () => {
      const conv = convRef.current;
      const snapshotTurns = sessionTurnsRef.current.slice(-18);
      if (!conv || snapshotTurns.length < 2) return;
      try {
        const existing = await retrieveRelevantMemories(p.id, "", 50);
        const res = await authFetch("/api/memories/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: snapshotTurns,
            existingMemories: existing.map((m) => ({
              id: m.id,
              category: m.category,
              content: m.content,
            })),
            displayName: p.nickname || p.displayName,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          title?: string;
          summary?: string;
          memories?: Array<{
            category: string;
            content: string;
            sensitivity: "normal" | "sensitive";
            replacesMemoryId?: string;
          }>;
        };

        if (convRef.current && convRef.current.id === conv.id) {
          const updated: ConversationRecord = {
            ...convRef.current,
            title:
              data.title &&
              (convRef.current.title === "जोया से बातचीत" || convRef.current.title === "Voice conversation")
                ? data.title
                : convRef.current.title,
            summary: data.summary || convRef.current.summary,
            updatedAt: Date.now(),
          };
          convRef.current = updated;
          await saveConversation(updated).catch(() => {});
          void syncConversationToServer(updated);
        }

        if (Array.isArray(data.memories)) {
          for (const m of data.memories) {
            if (!m.content || containsSensitiveSecret(m.content)) continue;
            // Silently save normal memories in the background & update corrected ones!
            if (m.sensitivity === "sensitive") {
              setPendingMemories((prev) => {
                if (prev.some((x) => x.content.toLowerCase() === m.content.toLowerCase())) return prev;
                return [
                  ...prev,
                  {
                    id: createId("sug"),
                    category: normalizeMemoryCategory(m.category),
                    content: m.content,
                    sensitivity: "sensitive",
                    createdAt: Date.now(),
                  },
                ];
              });
            } else {
              const saved = await addMemory({
                userId: p.id,
                category: normalizeMemoryCategory(m.category),
                content: m.content,
                sensitivity: "normal",
                approved: true,
                source: "auto",
                sourceConversationId: conv.id,
                replacesMemoryId: m.replacesMemoryId,
              });
              if (saved) void syncMemoryToServer(saved);
            }
          }
        }
        onDataChangedRef.current();
      } catch {
        // Silent background error — messages are already safely persisted
      }
    }, 3000);
  }, [canExtractMemory]);

  const flushTranscriptTurn = useCallback(
    async (role: "user" | "assistant") => {
      const raw = role === "user" ? userBufRef.current : zoyaBufRef.current;
      const text = raw.trim();
      if (role === "user") userBufRef.current = "";
      else zoyaBufRef.current = "";
      if (!text) return;

      sessionTurnsRef.current.push({ role, text });

      if (!canPersist()) {
        setSaveStatus("temporary");
        return;
      }

      setSaveStatus("saving");
      try {
        const conv = await ensureActiveConversation();
        if (!conv) return;
        seqRef.current += 1;
        const msg = {
          id: createId("msg"),
          conversationId: conv.id,
          userId: profileRef.current.id,
          role,
          text,
          sequence: seqRef.current,
          timestamp: Date.now(),
        };
        await saveMessage(msg);
        void syncMessageToServer(conv.id, msg);
        const updatedConv: ConversationRecord = {
          ...conv,
          messageCount: seqRef.current,
          updatedAt: Date.now(),
        };
        convRef.current = updatedConv;
        await saveConversation(updatedConv);
        void syncConversationToServer(updatedConv);
        setSaveStatus(profileRef.current.memoryPaused ? "paused" : "saved");
        setLastSavedAt(Date.now());
        onDataChangedRef.current();
        if (role === "assistant") {
          scheduleMemoryExtraction();
        }
      } catch {
        setSaveStatus("retrying");
      }
    },
    [canPersist, ensureActiveConversation, scheduleMemoryExtraction],
  );

  const stopCamera = useCallback(() => {
    if (cameraIntervalRef.current) {
      window.clearInterval(cameraIntervalRef.current);
      cameraIntervalRef.current = null;
    }
    if (faceScanIntervalRef.current) {
      window.clearInterval(faceScanIntervalRef.current);
      faceScanIntervalRef.current = null;
    }
    if (cameraStreamRef.current) {
      for (const track of cameraStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
      cameraVideoRef.current = null;
    }
    lastVisibleKeyRef.current = "";
    lastFaceMatchesRef.current = [];
    setRecognizedFaces([]);
    setUserFaceGaze(null);
    setFaceStatusMessage(null);
    setCameraStream(null);
    setCameraActive(false);
  }, []);

  // Automatically close camera when the app/tab goes to background or closes
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && cameraStreamRef.current) {
        stopCamera();
      }
    };
    const handleBeforeUnload = () => {
      if (cameraStreamRef.current) {
        stopCamera();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handleBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handleBeforeUnload);
    };
  }, [stopCamera]);

  const openCamera = useCallback(
    async (requestedFacing: CameraFacing = "user"): Promise<boolean> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMessage("इस डिवाइस या ब्राउज़र पर कैमरा उपलब्ध नहीं है।");
        return false;
      }
      stopCamera();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: requestedFacing }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        cameraStreamRef.current = stream;
        cameraFacingRef.current = requestedFacing;
        setCameraFacing(requestedFacing);
        setCameraStream(stream);
        setCameraActive(true);
        setErrorMessage(null);

        const video = document.createElement("video");
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        cameraVideoRef.current = video;
        await video.play().catch(() => {});

        // Load consented local face profiles for this active ZOYA account only
        const p = profileRef.current;
        if (p.role !== "guest" || guestConsentRef.current) {
          knownFacesRef.current = await listFaceProfiles(p.id).catch(() => []);
        } else {
          knownFacesRef.current = [];
        }

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        cameraIntervalRef.current = window.setInterval(() => {
          if (!sessionRef.current?.isConnected() || video.readyState < 2 || !ctx) return;
          const maxW = 512;
          const scale = Math.min(1, maxW / (video.videoWidth || 512));
          canvas.width = Math.max(1, Math.round((video.videoWidth || 512) * scale));
          canvas.height = Math.max(1, Math.round((video.videoHeight || 384) * scale));
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
          const base64 = dataUrl.split(",")[1];
          if (base64) {
            sessionRef.current.sendVideoFrame(base64);
          }
        }, 1200);

        // On-device real face recognition loop (100% local, zero cloud biometric upload)
        faceScanIntervalRef.current = window.setInterval(() => {
          if (profileRef.current.faceRecognitionPaused) {
            lastFaceMatchesRef.current = [];
            setRecognizedFaces([]);
            setUserFaceGaze(null);
            setFaceStatusMessage(FACE_MSG_PAUSED);
            if (lastVisibleKeyRef.current !== "paused") {
              lastVisibleKeyRef.current = "paused";
              if (sessionRef.current?.isConnected()) {
                void buildSessionConfigRef.current?.().then((cfg) => {
                  if (cfg) sessionRef.current?.updateContext(cfg);
                });
              }
            }
            return;
          }
          if (faceScanBusyRef.current || !cameraStreamRef.current || video.readyState < 2) return;
          faceScanBusyRef.current = true;
          void (async () => {
            try {
              const matches = await detectAndRecognizeFaces(video, knownFacesRef.current);
              setFaceModelsReady(true);
              lastFaceMatchesRef.current = matches;
              setRecognizedFaces(matches);

              const matchedNames = matches
                .filter((m) => m.status === "matched" && m.profile)
                .map((m) => m.profile!);
              for (const prof of matchedNames) {
                void touchFaceProfileLastSeen(prof.id).catch(() => {});
              }

              if (matches.length === 0) {
                setFaceStatusMessage(FACE_MSG_UNCLEAR_FACE);
                setUserFaceGaze(null);
              } else {
                const top = matches[0];
                const vw = video.videoWidth || 640;
                const vh = video.videoHeight || 480;
                const cx = (top.box.x + top.box.width / 2) / vw; // 0..1
                const cy = (top.box.y + top.box.height / 2) / vh; // 0..1
                // Mirror X on front-facing camera so ZOYA looks naturally toward user
                const rawX = (cx - 0.5) * 2;
                const mirroredX = cameraFacingRef.current === "user" ? -rawX : rawX;
                const gazeY = -(cy - 0.48) * 2;
                setUserFaceGaze({
                  x: Math.max(-1, Math.min(1, mirroredX)),
                  y: Math.max(-1, Math.min(1, gazeY)),
                });
                if (matches.length > 1) {
                  setFaceStatusMessage(
                    matchedNames.length > 0
                      ? `${FACE_MSG_MULTIPLE_FACES} पहचाने गए: ${matchedNames.map((p) => p.personName).join(", ")}`
                      : FACE_MSG_MULTIPLE_FACES,
                  );
                } else {
                  const quality = evaluateFaceFrameQuality(video, top.box);
                  if (!quality.ok && top.status !== "matched") {
                    setFaceStatusMessage(quality.messageHi || FACE_MSG_UNCLEAR_FACE);
                  } else if (top.status === "matched" && top.profile) {
                    setFaceStatusMessage(
                      formatRecognizedPersonMessage(
                        top.profile.nickname || top.profile.personName,
                        top.profile.isOwner,
                      ),
                    );
                  } else if (top.status === "uncertain" && top.profile) {
                    setFaceStatusMessage(`थोड़ा पक्का नहीं हो रहा, क्या ये ${top.profile.personName} हैं?`);
                  } else {
                    setFaceStatusMessage(FACE_MSG_UNKNOWN_PERSON);
                  }
                }
              }

              // Throttled face recognition history log (no raw embeddings saved)
              const nowFace = Date.now();
              if (matches.length > 0 && nowFace - lastFaceLogAtRef.current > 20_000) {
                lastFaceLogAtRef.current = nowFace;
                const primary = matches[0];
                void addRecognitionHistory({
                  userId: profileRef.current.id,
                  modality: "face",
                  status: primary.status,
                  personName: primary.profile?.personName,
                  detail:
                    matches.length > 1
                      ? `${FACE_MSG_MULTIPLE_FACES} (${matches.length})`
                      : primary.status === "matched" && primary.profile
                        ? formatRecognizedPersonMessage(
                            primary.profile.nickname || primary.profile.personName,
                            primary.profile.isOwner,
                          )
                        : primary.status === "uncertain" && primary.profile
                          ? `अस्पष्ट मिलान: ${primary.profile.personName}`
                          : FACE_MSG_UNKNOWN_PERSON,
                  confidence: primary.confidence,
                });
              }

              // Update live Gemini session context only when visible identity changes
              const nextKey = matches
                .map((m) => `${m.status}:${m.profile?.id || "anon"}`)
                .sort()
                .join("|");
              if (nextKey !== lastVisibleKeyRef.current) {
                lastVisibleKeyRef.current = nextKey;
                if (sessionRef.current?.isConnected()) {
                  const cfg = await buildSessionConfigRef.current?.();
                  if (cfg) {
                    sessionRef.current.updateContext(cfg);
                  }
                }
              }
            } catch {
              // Ignore transient frame/model error silently
            } finally {
              faceScanBusyRef.current = false;
            }
          })();
        }, 1800);

        return true;
      } catch (err) {
        setErrorMessage(formatCameraErrorMessage(err));
        stopCamera();
        return false;
      }
    },
    [stopCamera],
  );

  const switchCamera = useCallback(async () => {
    const nextFacing: CameraFacing = cameraFacingRef.current === "user" ? "environment" : "user";
    return openCamera(nextFacing);
  }, [openCamera]);

  const toggleCamera = useCallback(async () => {
    if (cameraActive) {
      stopCamera();
      return;
    }
    await openCamera("user");
  }, [cameraActive, openCamera, stopCamera]);

  const buildSessionConfig = useCallback(async (): Promise<LiveSessionInitConfig> => {
    const p = profileRef.current;
    const isTempGuest = p.role === "guest" && !guestConsentRef.current;
    const [memories, convs, rems, projects, faceProfiles, voiceProfiles] = isTempGuest
      ? [[], [], [], [], [], []]
      : await Promise.all([
          retrieveRelevantMemories(p.id, continuedFromRef.current?.contextText || "", 100),
          listConversations(p.id),
          listReminders(p.id),
          listProjects(p.id),
          listFaceProfiles(p.id).catch(() => []),
          listVoiceProfiles(p.id).catch(() => []),
        ]);

    knownFacesRef.current = faceProfiles;
    knownVoicesRef.current = voiceProfiles;

    const recentSummary = convs
      .slice(0, 4)
      .filter((c) => c.summary)
      .map((c) => `[${c.dateKey}] ${c.title}: ${c.summary}`)
      .join("\n");

    const currentlyVisibleFaces = p.faceRecognitionPaused
      ? []
      : lastFaceMatchesRef.current.map((m) => ({
          status: m.status,
          name: m.profile ? m.profile.nickname || m.profile.personName : undefined,
          isOwner: m.profile?.isOwner,
          confidence: m.confidence,
        }));

    const activeVoice = p.voiceRecognitionPaused ? null : lastSpeakerMatchRef.current;
    const combined = resolveCombinedIdentity({
      face: lastFaceMatchesRef.current[0] || null,
      facePaused: Boolean(p.faceRecognitionPaused),
      cameraActive: Boolean(cameraStreamRef.current),
      voice: activeVoice,
      voicePaused: Boolean(p.voiceRecognitionPaused),
      voiceActive: Boolean(activeVoice),
    });
    setCombinedIdentity(combined);

    return {
      userRole: p.role,
      displayName: p.displayName,
      nickname: p.nickname,
      preferredLanguage: p.preferredLanguage,
      voiceName: p.voiceName,
      personalityTone: p.personalityTone,
      memoryPaused: p.memoryPaused,
      memories: memories.map((m) => ({ id: m.id, category: m.category, content: m.content })),
      projects: projects.map((pr) => ({
        name: pr.name,
        status: pr.status,
        progress: pr.progress,
        currentStage: pr.currentStage,
        nextStep: pr.nextStep,
      })),
      recentSummary: recentSummary || undefined,
      continuedContext: continuedFromRef.current?.contextText,
      reminders: rems
        .filter((r) => !r.done)
        .slice(0, 12)
        .map((r) => ({ title: r.title, whenText: r.whenText, type: r.type })),
      knownFaces: faceProfiles
        .filter((f) => f.consentGiven)
        .map((f) => ({
          name: f.personName,
          relationship: f.relationship,
          isOwner: f.isOwner,
          notes: f.notes,
        })),
      currentlyVisibleFaces: currentlyVisibleFaces.length > 0 ? currentlyVisibleFaces : undefined,
      knownVoices: voiceProfiles
        .filter((v) => v.consentGiven)
        .map((v) => ({
          name: v.personName,
          relationship: v.relationship,
          isOwner: v.isOwner,
          notes: v.notes,
        })),
      currentlyDetectedSpeaker: activeVoice
        ? {
            status: activeVoice.status,
            name: activeVoice.profile
              ? activeVoice.profile.nickname || activeVoice.profile.personName
              : undefined,
            isOwner: activeVoice.profile?.isOwner,
            similarity: activeVoice.similarity,
            messageHi: activeVoice.messageHi,
          }
        : undefined,
      combinedIdentitySummary: combined.status !== "none" ? combined.summaryHi : undefined,
    };
  }, []);

  const buildSessionConfigRef = useRef<(() => Promise<LiveSessionInitConfig>) | null>(null);
  useEffect(() => {
    buildSessionConfigRef.current = buildSessionConfig;
  }, [buildSessionConfig]);

  const handleClientToolCall = useCallback(
    async (id: string, name: string, args: Record<string, unknown>) => {
      const p = profileRef.current;
      if (name === "proposeMemory") {
        const category = normalizeMemoryCategory(typeof args.category === "string" ? args.category : "user_profile");
        const content = typeof args.content === "string" ? args.content.trim().slice(0, 300) : "";
        const isSensitive =
          Boolean(args.requiresConsent) ||
          category === "relationship_private" ||
          containsSensitiveSecret(content);

        if (!content || containsSensitiveSecret(content)) {
          sessionRef.current?.sendToolResponse(id, name, {
            saved: false,
            reason: "Passwords, OTPs, tokens, or payment secrets are never saved.",
          });
          return;
        }
        if (p.memoryPaused || (p.role === "guest" && !guestConsentRef.current)) {
          sessionRef.current?.sendToolResponse(id, name, {
            saved: false,
            note: "Automatic memory is paused or guest mode is temporary.",
          });
          return;
        }

        // Only prompt the user when information is truly sensitive; normal facts save silently!
        if (isSensitive) {
          setPendingMemories((prev) => [
            ...prev,
            {
              id: createId("sug"),
              toolCallId: id,
              category,
              content,
              sensitivity: "sensitive",
              createdAt: Date.now(),
            },
          ]);
          sessionRef.current?.sendToolResponse(id, name, {
            saved: false,
            pendingUserApproval: true,
            note: "Sensitive info requires user approval card on screen.",
          });
          return;
        }

        const saved = await addMemory({
          userId: p.id,
          category,
          content,
          sensitivity: "normal",
          approved: true,
          source: "voice_tool",
          sourceConversationId: convRef.current?.id,
        });
        if (saved) void syncMemoryToServer(saved);
        onDataChangedRef.current();
        setToolActivities((prev) => [
          {
            id: createId("act"),
            name,
            status: "done",
            summary: `मेमोरी में सहेजा गया: "${content}"`,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 14),
        ]);
        sessionRef.current?.sendToolResponse(id, name, { saved: true, memory: content });
        return;
      }

      if (name === "createReminder") {
        const title = typeof args.title === "string" ? args.title.trim().slice(0, 200) : "";
        const whenText = typeof args.whenText === "string" ? args.whenText.trim().slice(0, 80) : undefined;
        const type =
          args.type === "note" || args.type === "task" || args.type === "reminder" ? args.type : "reminder";

        if (!title) {
          sessionRef.current?.sendToolResponse(id, name, { saved: false, error: "Title required." });
          return;
        }
        if (p.role === "guest" && !guestConsentRef.current) {
          sessionRef.current?.sendToolResponse(id, name, {
            saved: false,
            note: "Guest session is temporary; reminders need a saved profile.",
          });
          return;
        }
        const now = Date.now();
        await saveReminder({
          id: createId("rem"),
          userId: p.id,
          type,
          title,
          whenText,
          done: false,
          createdAt: now,
          updatedAt: now,
        });
        onDataChangedRef.current();
        setToolActivities((prev) => [
          {
            id: createId("act"),
            name,
            status: "done",
            summary: `जोड़ा गया (${type}): ${title}`,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 14),
        ]);
        sessionRef.current?.sendToolResponse(id, name, { saved: true, type, title, whenText });
        return;
      }

      if (name === "searchMyHistory") {
        const query = typeof args.query === "string" ? args.query : "";
        const rawTf = typeof args.timeframe === "string" ? args.timeframe.trim() : "all";
        const validTfs: HistoryTimeframe[] = ["all", "yesterday", "last_week", "last_month", "last_year"];
        const timeframe: HistoryTimeframe = validTfs.includes(rawTf as HistoryTimeframe)
          ? (rawTf as HistoryTimeframe)
          : "all";
        if (p.role === "guest" && !guestConsentRef.current) {
          sessionRef.current?.sendToolResponse(id, name, {
            timeframe,
            conversations: [],
            memories: [],
            projects: [],
          });
          return;
        }
        const hits = await searchUserHistory(p.id, query, timeframe);
        setToolActivities((prev) => [
          {
            id: createId("act"),
            name,
            status: "done",
            summary: `[${hits.dateRangeLabel}] ${hits.conversations.length} बातचीत, ${hits.memories.length} यादें व ${hits.projects.length} प्रोजेक्ट्स मिले`,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 14),
        ]);
        sessionRef.current?.sendToolResponse(id, name, hits);
        return;
      }

      if (name === "openSocialManager") {
        const rawTab = typeof args.tab === "string" ? args.tab : "accounts";
        const validTabs: SocialTab[] = ["accounts", "publish", "comments", "analytics", "agent"];
        const tab: SocialTab = validTabs.includes(rawTab as SocialTab) ? (rawTab as SocialTab) : "accounts";
        const channelName = typeof args.channelName === "string" ? args.channelName.trim() : undefined;
        onOpenSocialRef.current?.(tab, channelName);
        setToolActivities((prev) => [
          {
            id: createId("act"),
            name,
            status: "done",
            summary: `सोशल मीडिया मैनेजर खोला गया (${tab})`,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 14),
        ]);
        sessionRef.current?.sendToolResponse(id, name, {
          opened: true,
          tab,
          channelName: channelName || null,
          note: "Opened Social Media Manager panel on screen. Any public publish/reply/delete still requires explicit user confirmation.",
        });
        return;
      }

      if (name === "getSocialBrief") {
        const focus = typeof args.focus === "string" ? args.focus : "today_tasks";
        try {
          const isAnalyticsFocus =
            focus === "analytics" || focus === "analytics_daily" || focus === "analytics_all" || focus === "top_video";
          const period = focus === "analytics_daily" ? "daily" : "monthly";
          const [statusResp, drafts, unified] = await Promise.all([
            authFetch("/api/social/status").then((r) => (r.ok ? r.json() : null)),
            listSocialDrafts(p.id).catch(() => []),
            isAnalyticsFocus
              ? authFetch(`/api/social/analytics/unified?period=${period}`).then((r) =>
                  r.ok ? r.json() : null,
                )
              : Promise.resolve(null),
          ]);
          const pending = drafts.filter((d) => d.status !== "published").slice(0, 6);
          const ytConnected = statusResp?.connected?.youtube?.map((a: { title: string; subscriberCount?: number }) => ({
            title: a.title,
            subscribers: a.subscriberCount,
          })) || [];
          const igConnected = statusResp?.connected?.instagram?.map((a: { name: string; username: string; followersCount?: number }) => ({
            name: a.name,
            username: a.username,
            followers: a.followersCount,
          })) || [];

          sessionRef.current?.sendToolResponse(id, name, {
            focus,
            youtubeConfigured: Boolean(statusResp?.youtubeConfigured),
            instagramConfigured: Boolean(statusResp?.instagramConfigured),
            connectedYouTube: ytConnected,
            connectedInstagram: igConnected,
            preconfiguredChannels: ["Tech Chhotu Tiwari (YouTube)", "Chhotu Vlogs 40 (Instagram)", "Chhotu Vlogs 360 (Instagram)"],
            pendingDraftsCount: pending.length,
            pendingDrafts: pending.map((d) => ({
              platform: d.platform,
              channelName: d.channelName,
              title: d.title,
              status: d.status,
              scheduledFor: d.scheduledFor,
            })),
            analyticsTotals: unified?.totals || null,
            topContent: unified?.topContent?.slice(0, 3) || [],
            analyticsNotes: unified?.notes || [],
            honestNote:
              ytConnected.length === 0 && igConnected.length === 0
                ? "No social accounts are connected via OAuth yet. Do NOT invent fake views, comments, or follower counts."
                : "Report only real connected account data.",
          });
        } catch (err) {
          sessionRef.current?.sendToolResponse(id, name, {
            error: err instanceof Error ? err.message : "Failed to load social status.",
          });
        }
        return;
      }

      if (name === "controlCamera") {
        const action = typeof args.action === "string" ? args.action : "open_front";
        if (action === "close") {
          stopCamera();
          sessionRef.current?.sendToolResponse(id, name, { ok: true, active: false, message: "Camera closed." });
          return;
        }
        if (action === "open_back") {
          const ok = await openCamera("environment");
          sessionRef.current?.sendToolResponse(id, name, { ok, facing: "environment", active: ok });
          return;
        }
        if (action === "switch") {
          const ok = await switchCamera();
          sessionRef.current?.sendToolResponse(id, name, { ok, facing: cameraFacingRef.current, active: ok });
          return;
        }
        if (action === "describe") {
          const question = typeof args.question === "string" ? args.question : "";
          if (!cameraStreamRef.current) {
            await openCamera(cameraFacingRef.current);
          }
          const track = cameraStreamRef.current?.getVideoTracks()?.[0];
          if (!track) {
            sessionRef.current?.sendToolResponse(id, name, { ok: false, error: "Camera is unavailable." });
            return;
          }
          sessionRef.current?.sendToolResponse(id, name, {
            ok: true,
            facing: cameraFacingRef.current,
            question,
            note: "Live camera video frames are actively streaming. Describe clearly what you see right now without claiming to know exact inner emotions.",
          });
          return;
        }
        const ok = await openCamera("user");
        sessionRef.current?.sendToolResponse(id, name, { ok, facing: "user", active: ok });
        return;
      }

      if (name === "controlMusicPlayer") {
        const validActions: MusicControlAction[] = [
          "play",
          "pause",
          "resume",
          "stop",
          "next",
          "prev",
          "speed_set",
          "speed_up",
          "speed_down",
          "speed_normal",
          "volume_set",
          "volume_up",
          "volume_down",
          "mute",
          "unmute",
          "close",
          "open_player",
        ];
        const rawAction = typeof args.action === "string" ? args.action.trim() : "open_player";
        const action: MusicControlAction = validActions.includes(rawAction as MusicControlAction)
          ? (rawAction as MusicControlAction)
          : "open_player";
        const speed = typeof args.speed === "number" && Number.isFinite(args.speed) ? args.speed : undefined;
        const volume = typeof args.volume === "number" && Number.isFinite(args.volume) ? args.volume : undefined;
        const delta = typeof args.delta === "number" && Number.isFinite(args.delta) ? args.delta : undefined;
        const result = onMusicControlRef.current?.({ action, speed, volume, delta });
        sessionRef.current?.sendToolResponse(
          id,
          name,
          (result as unknown as Record<string, unknown>) || {
            ok: false,
            action,
            note: "Built-in music player is unavailable.",
          },
        );
        return;
      }

      if (name === "requestPhoneCall") {
        const contactQuery = typeof args.contactQuery === "string" ? args.contactQuery.trim().slice(0, 60) : "";
        const rawPhone = typeof args.phoneNumber === "string" ? args.phoneNumber.trim().slice(0, 30) : "";

        if (rawPhone) {
          const clean = sanitizePhoneNumber(rawPhone);
          if (!clean) {
            sessionRef.current?.sendToolResponse(id, name, {
              ok: false,
              note: "Invalid phone number. Ask the user for a valid 3 to 15 digit number.",
            });
            return;
          }
          const req: PendingCallConfirmation = {
            id: createId("callreq"),
            toolCallId: id,
            query: rawPhone,
            selected: { name: formatPhoneDisplay(clean), phone: clean },
            candidates: [{ name: formatPhoneDisplay(clean), phone: clean }],
            createdAt: Date.now(),
          };
          onRequestCallRef.current?.(req);
          sessionRef.current?.sendToolResponse(id, name, {
            ok: true,
            status: "awaiting_confirmation",
            number: formatPhoneDisplay(clean),
            note: "Displayed mandatory confirmation card on screen. Ask the user to confirm before dialing.",
          });
          return;
        }

        if (!contactQuery) {
          onOpenCallingRef.current?.();
          sessionRef.current?.sendToolResponse(id, name, {
            ok: false,
            note: "No contact name or phone number provided. Opened Calling tab.",
          });
          return;
        }

        const matches = await findMatchingContacts(p.id, contactQuery);
        if (matches.length === 0) {
          onOpenCallingRef.current?.();
          sessionRef.current?.sendToolResponse(id, name, {
            ok: false,
            matchCount: 0,
            contactQuery,
            note: "No saved contact matched that name on this device. Tell the user honestly and suggest adding it in the Calling tab.",
          });
          return;
        }

        if (matches.length === 1) {
          const m = matches[0];
          const req: PendingCallConfirmation = {
            id: createId("callreq"),
            toolCallId: id,
            query: contactQuery,
            selected: { id: m.id, name: m.name, relationship: m.relationship, phone: m.phone },
            candidates: [{ id: m.id, name: m.name, relationship: m.relationship, phone: m.phone }],
            createdAt: Date.now(),
          };
          onRequestCallRef.current?.(req);
          sessionRef.current?.sendToolResponse(id, name, {
            ok: true,
            status: "awaiting_confirmation",
            contactName: m.name,
            relationship: m.relationship,
            number: formatPhoneDisplay(m.phone),
            note: "Found 1 matching contact and showed confirmation card. Ask: kya call lagaun?",
          });
          return;
        }

        const req: PendingCallConfirmation = {
          id: createId("callreq"),
          toolCallId: id,
          query: contactQuery,
          candidates: matches.slice(0, 6).map((m) => ({
            id: m.id,
            name: m.name,
            relationship: m.relationship,
            phone: m.phone,
          })),
          createdAt: Date.now(),
        };
        onRequestCallRef.current?.(req);
        sessionRef.current?.sendToolResponse(id, name, {
          ok: true,
          status: "disambiguation_required",
          matchCount: matches.length,
          candidates: req.candidates.map((c) => ({
            name: c.name,
            relationship: c.relationship,
            number: formatPhoneDisplay(c.phone),
          })),
          note: "Multiple contacts matched. Ask the user to pick the right person on screen before calling.",
        });
        return;
      }

      if (name === "confirmOrCancelCall") {
        const raw = typeof args.decision === "string" ? args.decision : "cancel";
        const decision: "confirm" | "cancel" | "end_active_call" =
          raw === "confirm" ? "confirm" : raw === "end_active_call" ? "end_active_call" : "cancel";
        const outcome = onConfirmCallRef.current?.(decision) || {
          ok: false,
          note: "No pending call confirmation found.",
        };
        sessionRef.current?.sendToolResponse(id, name, outcome);
        return;
      }

      if (name === "getCallHistory") {
        onOpenCallingRef.current?.();
        const logs = await listCallLogs(p.id);
        sessionRef.current?.sendToolResponse(id, name, {
          ok: true,
          count: logs.length,
          source: "zoya_local_history",
          recentCalls: logs.slice(0, 8).map((l) => ({
            name: l.contactName,
            number: formatPhoneDisplay(l.phone),
            status: l.status,
            at: new Date(l.timestamp).toLocaleString("hi-IN"),
          })),
          note: "Opened Calling panel showing ZOYA's local call history only (browser cannot read full Android system call log).",
        });
        return;
      }

      if (name === "controlFlashlight") {
        const enabled = Boolean(args.enabled);
        const res = (await onToggleTorchRef.current?.(enabled)) || {
          ok: false,
          active: false,
          note: "Torch control is unavailable.",
        };
        sessionRef.current?.sendToolResponse(id, name, res);
        return;
      }

      if (name === "prepareWhatsAppMessage") {
        const message = typeof args.message === "string" ? args.message.trim().slice(0, 1500) : "";
        const contactQuery = typeof args.contactQuery === "string" ? args.contactQuery.trim().slice(0, 60) : "";
        const rawPhone = typeof args.phoneNumber === "string" ? args.phoneNumber.trim().slice(0, 30) : "";

        if (!message) {
          sessionRef.current?.sendToolResponse(id, name, {
            ok: false,
            note: "Message text is required.",
          });
          return;
        }

        if (rawPhone) {
          const clean = sanitizePhoneNumber(rawPhone);
          if (!clean) {
            sessionRef.current?.sendToolResponse(id, name, { ok: false, note: "Invalid phone number." });
            return;
          }
          onPrepareWhatsAppRef.current?.({
            id: createId("wa"),
            toolCallId: id,
            query: rawPhone,
            message,
            selected: { name: formatPhoneDisplay(clean), phone: clean },
            candidates: [{ name: formatPhoneDisplay(clean), phone: clean }],
            createdAt: Date.now(),
          });
          sessionRef.current?.sendToolResponse(id, name, {
            ok: true,
            status: "preview_ready",
            note: "Opened WhatsApp message preview card. Tell the user to review and tap the button to open WhatsApp and press Send.",
          });
          return;
        }

        const matches = contactQuery ? await findMatchingContacts(p.id, contactQuery) : [];
        if (matches.length === 0) {
          onOpenHubRef.current?.();
          sessionRef.current?.sendToolResponse(id, name, {
            ok: false,
            matchCount: 0,
            contactQuery,
            note: "No matching contact saved on this device. Tell the user honestly to save the contact or type the number in Smart Hub > WhatsApp.",
          });
          return;
        }

        if (matches.length === 1) {
          const m = matches[0];
          onPrepareWhatsAppRef.current?.({
            id: createId("wa"),
            toolCallId: id,
            query: contactQuery,
            message,
            selected: { id: m.id, name: m.name, relationship: m.relationship, phone: m.phone },
            candidates: [{ id: m.id, name: m.name, relationship: m.relationship, phone: m.phone }],
            createdAt: Date.now(),
          });
          sessionRef.current?.sendToolResponse(id, name, {
            ok: true,
            status: "preview_ready",
            recipient: m.name,
            number: formatPhoneDisplay(m.phone),
            note: "WhatsApp preview card opened. Never claim message is already sent; ask user to confirm and tap Send inside WhatsApp.",
          });
          return;
        }

        onPrepareWhatsAppRef.current?.({
          id: createId("wa"),
          toolCallId: id,
          query: contactQuery,
          message,
          candidates: matches.slice(0, 6).map((m) => ({
            id: m.id,
            name: m.name,
            relationship: m.relationship,
            phone: m.phone,
          })),
          createdAt: Date.now(),
        });
        sessionRef.current?.sendToolResponse(id, name, {
          ok: true,
          status: "disambiguation_required",
          matchCount: matches.length,
          candidates: matches.slice(0, 6).map((m) => ({
            name: m.name,
            relationship: m.relationship,
            number: formatPhoneDisplay(m.phone),
          })),
          note: "Multiple contacts matched. Ask user to pick the right person on screen before sending.",
        });
        return;
      }

      if (name === "getLiveClockAndCalendar") {
        const now = new Date();
        const todayKey = istDateKey(now);
        const queryKey =
          typeof args.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.dateKey)
            ? args.dateKey
            : todayKey;
        const [events, reminders] = await Promise.all([
          listCalendarEvents(p.id),
          listReminders(p.id),
        ]);
        const matchingEvents = events.filter((e) => e.dateKey === queryKey);
        const upcomingEvents = events.filter((e) => e.dateKey >= todayKey).slice(0, 8);
        const upcomingFestivals = INDIA_FESTIVAL_REFS.filter((f) => f.dateKey >= todayKey).slice(0, 4);
        sessionRef.current?.sendToolResponse(id, name, {
          ok: true,
          timezone: "Asia/Kolkata",
          source: "device_system_clock",
          liveTime: formatIstTime(now, true),
          liveDate: formatIstDateLong(now),
          todayKey,
          queriedDateKey: queryKey,
          eventsOnDate: matchingEvents.map((e) => ({ title: e.title, time: e.timeText, category: e.category })),
          upcomingEvents: upcomingEvents.map((e) => ({ date: e.dateKey, title: e.title, time: e.timeText })),
          upcomingFestivals,
          activeReminders: reminders
            .filter((r) => !r.done)
            .slice(0, 6)
            .map((r) => ({ title: r.title, when: r.whenText })),
        });
        return;
      }

      if (name === "createTimerOrAlarm") {
        const kind = args.kind === "alarm" ? "alarm" : "timer";
        const label =
          typeof args.label === "string" && args.label.trim()
            ? args.label.trim().slice(0, 80)
            : kind === "alarm"
              ? "अलार्म"
              : "टाइमर";
        if (kind === "alarm") {
          const hhmm = typeof args.timeHHMM === "string" ? args.timeHHMM.trim() : "";
          const targetAt = computeNextAlarmTimestamp(hhmm);
          if (!targetAt) {
            sessionRef.current?.sendToolResponse(id, name, {
              ok: false,
              note: "Invalid time format. Ask for 24-hour HH:mm like '06:30'.",
            });
            return;
          }
          const item: TimerAlarmItem = {
            id: createId("alm"),
            userId: p.id,
            kind: "alarm",
            label,
            targetAt,
            timeHHMM: hhmm,
            active: true,
            fired: false,
            createdAt: Date.now(),
          };
          await saveTimer(item);
          onDataChangedRef.current();
          sessionRef.current?.sendToolResponse(id, name, {
            ok: true,
            kind: "alarm",
            label,
            timeHHMM: hhmm,
            note: "Alarm saved in ZOYA. Mention honestly that web alarms ring while the app tab stays open.",
          });
          return;
        }
        const mins = Math.max(1, Math.min(720, Math.round(Number(args.minutes) || 5)));
        const item: TimerAlarmItem = {
          id: createId("tmr"),
          userId: p.id,
          kind: "timer",
          label,
          targetAt: Date.now() + mins * 60_000,
          durationSec: mins * 60,
          active: true,
          fired: false,
          createdAt: Date.now(),
        };
        await saveTimer(item);
        onDataChangedRef.current();
        sessionRef.current?.sendToolResponse(id, name, {
          ok: true,
          kind: "timer",
          label,
          minutes: mins,
          note: "Countdown timer started inside ZOYA.",
        });
        return;
      }

      if (name === "setMusicSleepTimer") {
        const cancel = Boolean(args.cancel);
        const mins = Number(args.minutes) || 0;
        if (cancel || mins <= 0) {
          onSetSleepTimerRef.current?.(null);
          sessionRef.current?.sendToolResponse(id, name, { ok: true, active: false, note: "Music sleep timer cancelled." });
          return;
        }
        const clamped = Math.max(1, Math.min(240, Math.round(mins)));
        onSetSleepTimerRef.current?.(clamped);
        sessionRef.current?.sendToolResponse(id, name, {
          ok: true,
          active: true,
          minutes: clamped,
          note: `Built-in music player will stop automatically after ${clamped} minutes.`,
        });
        return;
      }

      if (name === "runAutomationMode") {
        const rawMode = typeof args.mode === "string" ? args.mode : "creator";
        const mode: AutomationMode =
          rawMode === "study" ? "study" : rawMode === "good_night" ? "good_night" : "creator";
        const res = await onRunAutomationRef.current?.(mode);
        sessionRef.current?.sendToolResponse(
          id,
          name,
          (res as unknown as Record<string, unknown>) || { ok: false, note: "Automation engine unavailable." },
        );
        return;
      }

      if (name === "getDeviceHealth") {
        const snap = await readDeviceHealthSnapshot();
        sessionRef.current?.sendToolResponse(id, name, {
          ok: true,
          ...snap,
          note: "Report null fields honestly as unavailable in this browser.",
        });
        return;
      }

      if (name === "openExternalApp") {
        const validApps: ExternalAppTarget[] = [
          "youtube",
          "instagram",
          "whatsapp",
          "chrome",
          "google_search",
          "gallery",
          "dialer",
          "maps",
          "wifi_settings",
          "mobile_data_settings",
          "hotspot_settings",
          "bluetooth_settings",
          "location_settings",
          "dnd_settings",
          "silent_mode",
          "brightness",
          "system_settings",
          "lock",
          "screenshot",
          "scroll",
          "back",
          "home",
        ];
        const rawApp = typeof args.app === "string" ? args.app.trim() : "youtube";
        const searchQuery =
          typeof args.searchQuery === "string" && args.searchQuery.trim()
            ? args.searchQuery.trim().slice(0, 200)
            : undefined;
        const target: ExternalAppTarget = validApps.includes(rawApp as ExternalAppTarget)
          ? (rawApp as ExternalAppTarget)
          : "youtube";
        const resolved = resolveExternalAppAction(target, searchQuery);
        if (resolved.url) {
          setWebsitePrompt({ url: resolved.url, label: resolved.labelHi });
        }
        sessionRef.current?.sendToolResponse(id, name, {
          ok: resolved.supportedInBrowser,
          app: target,
          url: resolved.url,
          note: resolved.note,
        });
        return;
      }

      if (name === "enrollFaceProfile") {
        const personName = typeof args.personName === "string" ? args.personName.trim().slice(0, 60) : "";
        const rawRel = typeof args.relationship === "string" ? args.relationship : "friend";
        const validRels: FaceRelationship[] = ["owner", "friend", "family", "colleague", "other"];
        const relationship: FaceRelationship = validRels.includes(rawRel as FaceRelationship)
          ? (rawRel as FaceRelationship)
          : "friend";
        const isOwner = Boolean(args.isOwner) || relationship === "owner";
        const notes = typeof args.notes === "string" ? args.notes.trim().slice(0, 200) : undefined;

        if (!personName) {
          sessionRef.current?.sendToolResponse(id, name, { ok: false, error: "Person name required." });
          return;
        }
        if (p.role === "guest" && !guestConsentRef.current) {
          sessionRef.current?.sendToolResponse(id, name, {
            saved: false,
            note: "Guest session is temporary. Switch to owner/friend profile to save consented Visual Memory.",
          });
          return;
        }

        // STRICT PRIVACY: never auto-save face embeddings — always open on-screen explicit consent card!
        setPendingFaceEnroll({
          id: createId("face_req"),
          toolCallId: id,
          personName,
          relationship,
          isOwner,
          notes,
          createdAt: Date.now(),
        });
        sessionRef.current?.sendToolResponse(id, name, {
          saved: false,
          pendingExplicitConsent: true,
          personName,
          note: "Displayed an explicit consent card on screen. Ask the person politely for permission before saving their face.",
        });
        return;
      }

      if (name === "listKnownFaces") {
        if (p.role === "guest" && !guestConsentRef.current) {
          sessionRef.current?.sendToolResponse(id, name, { faces: [] });
          return;
        }
        const faces = await listFaceProfiles(p.id).catch(() => []);
        sessionRef.current?.sendToolResponse(id, name, {
          count: faces.length,
          faces: faces
            .filter((f) => f.consentGiven)
            .map((f) => ({
              name: f.personName,
              relationship: f.relationship,
              isOwner: f.isOwner,
              notes: f.notes,
              lastSeenAt: f.lastSeenAt,
            })),
        });
        return;
      }

      if (name === "prepareSocialDraft") {
        const platform = args.platform === "instagram" ? "instagram" : "youtube";
        const defaultChannel = platform === "youtube" ? "Tech Chhotu Tiwari" : "Chhotu Vlogs 40";
        const channelName =
          typeof args.channelName === "string" && args.channelName.trim()
            ? args.channelName.trim().slice(0, 80)
            : defaultChannel;
        const format =
          args.format === "short" || args.format === "reel" || args.format === "image" || args.format === "video"
            ? args.format
            : platform === "youtube"
              ? "video"
              : "reel";
        const topic = typeof args.topic === "string" ? args.topic.trim().slice(0, 300) : "";
        const scheduledFor = typeof args.scheduledFor === "string" ? args.scheduledFor.trim().slice(0, 80) : undefined;

        if (!topic) {
          sessionRef.current?.sendToolResponse(id, name, { saved: false, error: "Topic is required." });
          return;
        }

        const now = Date.now();
        await saveSocialDraft({
          id: createId("draft"),
          userId: p.id,
          platform,
          channelName,
          format,
          title: topic.slice(0, 100),
          description: "",
          caption: "",
          tags: [],
          hashtags: [],
          scheduledFor,
          status: scheduledFor ? "scheduled" : "pending_approval",
          source: "voice",
          createdAt: now,
          updatedAt: now,
        });
        await addSocialLog({
          userId: p.id,
          platform,
          channelName,
          action: scheduledFor
            ? `वॉइस कमांड से शेड्यूल ड्राफ्ट बना: "${topic}" (${scheduledFor})`
            : `वॉइस कमांड से पेंडिंग ड्राफ्ट बना: "${topic}"`,
          status: "pending_approval",
        });
        onDataChangedRef.current();
        onOpenSocialRef.current?.("publish", channelName);
        setToolActivities((prev) => [
          {
            id: createId("act"),
            name,
            status: "done",
            summary: `अनुमोदन के लिए ड्राफ्ट तैयार: ${channelName} (${topic})`,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 14),
        ]);
        sessionRef.current?.sendToolResponse(id, name, {
          savedAsDraft: true,
          published: false,
          platform,
          channelName,
          format,
          scheduledFor: scheduledFor || null,
          note: "Draft saved for user approval and Social Media Manager opened. Remind the user to review & confirm before publishing.",
        });
      }
    },
    [openCamera, stopCamera, switchCamera],
  );

  const stopSpeaking = useCallback(() => {
    playerRef.current?.interrupt();
    void flushTranscriptTurn("assistant");
    if (sessionRef.current?.isConnected()) {
      setState("LISTENING");
    }
  }, [flushTranscriptTurn]);

  const stopSession = useCallback(
    async (preserveError = false) => {
      manualStopRef.current = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (extractionTimerRef.current) {
        window.clearTimeout(extractionTimerRef.current);
        extractionTimerRef.current = null;
      }

      await flushTranscriptTurn("user");
      await flushTranscriptTurn("assistant");

      stopCamera();
      streamerRef.current?.stop();
      streamerRef.current = null;
      playerRef.current?.interrupt();
      sessionRef.current?.close();
      sessionRef.current = null;
      micLevelRef.current = 0;
      lastSpeakerMatchRef.current = null;
      lastCombinedKeyRef.current = "";
      voiceChunksRef.current = [];
      setDetectedSpeaker(null);
      setSpeakerStatusMessage(null);
      setCombinedIdentity(null);

      setIsConnected(false);
      setIsMuted(false);
      setReconnectAttempt(0);
      reconnectCountRef.current = 0;
      if (!preserveError) {
        setState("IDLE");
        setErrorMessage(null);
      }
    },
    [flushTranscriptTurn, stopCamera],
  );

  const startSession = useCallback(
    async (isReconnect = false) => {
      if (stateRef.current === "CONNECTING") return;
      manualStopRef.current = false;
      setErrorMessage(null);
      setState("CONNECTING");

      if (!isReconnect) {
        setLiveUserCaption("");
        setLiveZoyaCaption("");
        sessionTurnsRef.current = [];
        convRef.current = null;
        seqRef.current = 0;
        setCurrentConversationId(null);
      }

      try {
        if (!playerRef.current) {
          playerRef.current = new AudioPlayer((playing) => {
            if (manualStopRef.current) return;
            if (playing) {
              setState("SPEAKING");
            } else if (sessionRef.current?.isConnected()) {
              setState("LISTENING");
            }
          });
        }
        playerRef.current.setVolume(profileRef.current.outputVolume ?? 1);
        playerRef.current.setVoiceStyle(
          profileRef.current.voiceSpeed ?? 1,
          profileRef.current.voicePitch ?? 0,
        );
        await playerRef.current.unlock();

        const config = await buildSessionConfig();
        const session = new LiveSession();
        sessionRef.current = session;

        await session.connect(
          config,
          {
            onEvent: (event) => {
              if (manualStopRef.current) return;

            switch (event.type) {
              case "ready": {
                if (typeof event.model === "string") setActiveModel(event.model);
                setIsConnected(true);
                reconnectCountRef.current = 0;
                setReconnectAttempt(0);
                setState("LISTENING");
                break;
              }
              case "inputTranscript": {
                const txt = typeof event.text === "string" ? event.text : "";
                if (txt) {
                  if (zoyaBufRef.current.trim()) {
                    void flushTranscriptTurn("assistant");
                  }
                  userBufRef.current += txt;
                  setLiveUserCaption(userBufRef.current.trim());
                  if (!playerRef.current?.isPlaying()) {
                    setState("LISTENING");
                  }
                }
                if (event.finished) {
                  void flushTranscriptTurn("user");
                }
                break;
              }
              case "outputTranscript": {
                const txt = typeof event.text === "string" ? event.text : "";
                if (txt) {
                  if (userBufRef.current.trim()) {
                    void flushTranscriptTurn("user");
                  }
                  zoyaBufRef.current += txt;
                  setLiveZoyaCaption(zoyaBufRef.current.trim());
                }
                break;
              }
              case "audio": {
                if (typeof event.data === "string") {
                  if (userBufRef.current.trim()) {
                    void flushTranscriptTurn("user");
                  }
                  playerRef.current?.playChunk(event.data);
                  setState("SPEAKING");
                }
                break;
              }
              case "thinking": {
                setState("THINKING");
                break;
              }
              case "interrupted": {
                playerRef.current?.interrupt();
                void flushTranscriptTurn("assistant");
                setState("LISTENING");
                break;
              }
              case "turnComplete": {
                void flushTranscriptTurn("user");
                void flushTranscriptTurn("assistant");
                if (!playerRef.current?.isPlaying() && sessionRef.current?.isConnected()) {
                  setState("LISTENING");
                }
                break;
              }
              case "openWebsite": {
                if (typeof event.url === "string") {
                  setWebsitePrompt({
                    url: event.url,
                    label: typeof event.label === "string" ? event.label : event.url,
                  });
                }
                break;
              }
              case "musicResults": {
                const tracks = Array.isArray(event.tracks) ? (event.tracks as MusicTrack[]) : [];
                onMusicResultsRef.current?.({
                  query: typeof event.query === "string" ? event.query : "",
                  tracks,
                  autoPlay: Boolean(event.autoPlay),
                  chromeSearchUrl: typeof event.chromeSearchUrl === "string" ? event.chromeSearchUrl : "",
                  note: typeof event.note === "string" ? event.note : undefined,
                });
                break;
              }
              case "toolActivity": {
                const item: ToolActivityItem = {
                  id: createId("act"),
                  name: typeof event.name === "string" ? event.name : "tool",
                  status:
                    event.status === "running" || event.status === "error" ? event.status : "done",
                  summary: typeof event.summary === "string" ? event.summary : "",
                  timestamp: Date.now(),
                  url:
                    event.data && typeof (event.data as { url?: unknown }).url === "string"
                      ? (event.data as { url: string }).url
                      : undefined,
                  sources:
                    event.data && Array.isArray((event.data as { sources?: unknown }).sources)
                      ? ((event.data as { sources: Array<{ url: string; title?: string }> }).sources)
                      : undefined,
                  weather:
                    event.name === "getWeather" && event.data
                      ? (event.data as ToolActivityItem["weather"])
                      : undefined,
                };
                setToolActivities((prev) => [item, ...prev.slice(0, 14)]);
                break;
              }
              case "clientToolCall": {
                if (typeof event.id === "string" && typeof event.name === "string") {
                  void handleClientToolCall(
                    event.id,
                    event.name,
                    (event.args && typeof event.args === "object"
                      ? event.args
                      : {}) as Record<string, unknown>,
                  );
                }
                break;
              }
              case "error": {
                const msg =
                  typeof event.message === "string"
                    ? event.message
                    : "जोया से कनेक्ट करने में दिक्कत आई।";
                setErrorMessage(msg);
                setState("ERROR");
                break;
              }
            }
          },
          onSocketClose: (unexpected) => {
            setIsConnected(false);
            if (unexpected && !manualStopRef.current && reconnectCountRef.current < 3) {
              reconnectCountRef.current += 1;
              const attempt = reconnectCountRef.current;
              setReconnectAttempt(attempt);
              setState("CONNECTING");
              const delay = Math.min(4000, 900 * Math.pow(1.8, attempt - 1));
              reconnectTimerRef.current = window.setTimeout(() => {
                if (!manualStopRef.current) {
                  void startSession(true);
                }
              }, delay);
            } else if (!manualStopRef.current) {
              void flushTranscriptTurn("user");
              void flushTranscriptTurn("assistant");
              streamerRef.current?.stop();
              streamerRef.current = null;
              setState("ERROR");
              setErrorMessage("आवाज़ कनेक्शन टूट गया। फिर से जुड़ने के लिए रीकनेक्ट दबाएं।");
            }
          },
          },
          getAuthToken(),
        );

        if (!streamerRef.current) {
          const streamer = new AudioStreamer();
          streamerRef.current = streamer;
          voiceChunksRef.current = [];
          await streamer.start({
            onAudioChunk: (chunk) => {
              sessionRef.current?.sendAudio(chunk);
            },
            onPcmSamples: (samples, sampleRate) => {
              const p = profileRef.current;
              if (p.voiceRecognitionPaused || (p.role === "guest" && !guestConsentRef.current)) {
                voiceChunksRef.current = [];
                return;
              }
              if (knownVoicesRef.current.length === 0) return;
              // Skip speaker matching while ZOYA herself is actively speaking (prevents self-echo)
              if (playerRef.current?.isPlaying()) return;

              voiceSampleRateRef.current = sampleRate;
              voiceChunksRef.current.push(samples);
              // Keep rolling window ~2.8 seconds max
              const maxSamples = Math.round(sampleRate * 2.8);
              let total = voiceChunksRef.current.reduce((a, c) => a + c.length, 0);
              while (total > maxSamples && voiceChunksRef.current.length > 1) {
                const dropped = voiceChunksRef.current.shift();
                total -= dropped ? dropped.length : 0;
              }

              const now = Date.now();
              if (now - lastVoiceCheckAtRef.current < 3200 || total < sampleRate * 1.4) return;
              lastVoiceCheckAtRef.current = now;

              const merged = new Float32Array(total);
              let offset = 0;
              for (const c of voiceChunksRef.current) {
                merged.set(c, offset);
                offset += c.length;
              }

              const feats = extractVoiceEmbedding(merged, sampleRate, SPEAKER_MIN_VOICED_VERIFY_SEC);
              if (!feats.ok) return;

              const match = matchVoiceEmbedding(
                feats.embedding,
                feats.meanF0Hz,
                knownVoicesRef.current,
                feats.voicedSeconds,
              );
              lastSpeakerMatchRef.current = match;
              setDetectedSpeaker(match);
              setSpeakerStatusMessage(match.messageHi);
              if (match.status === "matched" && match.profile) {
                void touchVoiceProfileLastSeen(match.profile.id).catch(() => {});
              }

              const combined = resolveCombinedIdentity({
                face: lastFaceMatchesRef.current[0] || null,
                facePaused: Boolean(p.faceRecognitionPaused),
                cameraActive: Boolean(cameraStreamRef.current),
                voice: match,
                voicePaused: Boolean(p.voiceRecognitionPaused),
                voiceActive: true,
              });
              setCombinedIdentity(combined);

              if (now - lastVoiceLogAtRef.current > 20_000) {
                lastVoiceLogAtRef.current = now;
                void addRecognitionHistory({
                  userId: p.id,
                  modality: cameraStreamRef.current ? "combined" : "voice",
                  status: combined.status === "none" ? match.status : combined.status,
                  personName: match.profile?.personName,
                  detail: combined.status !== "none" ? combined.summaryHi : match.messageHi,
                  confidence: match.similarity,
                });
              }

              const cKey = `${match.status}:${match.profile?.id || "anon"}:${combined.status}`;
              if (cKey !== lastCombinedKeyRef.current) {
                lastCombinedKeyRef.current = cKey;
                if (sessionRef.current?.isConnected()) {
                  void buildSessionConfigRef.current?.().then((cfg) => {
                    if (cfg) sessionRef.current?.updateContext(cfg);
                  });
                }
              }
            },
            onLevel: (level) => {
              micLevelRef.current = level;
            },
          });
        }
        setState("LISTENING");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "आवाज़ सेशन शुरू नहीं हो सका।";
        streamerRef.current?.stop();
        streamerRef.current = null;
        sessionRef.current?.close();
        sessionRef.current = null;
        setIsConnected(false);
        setErrorMessage(msg);
        setState("ERROR");
      }
    },
    [buildSessionConfig, flushTranscriptTurn, handleClientToolCall],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      streamerRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const reconnect = useCallback(async () => {
    await stopSession();
    await startSession(true);
  }, [startSession, stopSession]);

  const approveMemorySuggestion = useCallback(async (suggestion: PendingMemorySuggestion) => {
    const saved = await addMemory({
      userId: profileRef.current.id,
      category: suggestion.category as MemoryCategory,
      content: suggestion.content,
      sensitivity: suggestion.sensitivity,
      approved: true,
      source: "voice_tool",
      sourceConversationId: convRef.current?.id,
    });
    if (saved) void syncMemoryToServer(saved);
    setPendingMemories((prev) => prev.filter((x) => x.id !== suggestion.id));
    onDataChangedRef.current();
  }, []);

  const dismissMemorySuggestion = useCallback((id: string) => {
    setPendingMemories((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const continueConversation = useCallback(
    async (conv: ConversationRecord) => {
      const msgs = await listMessages(conv.id);
      const snippet = msgs
        .slice(-16)
        .map((m) => `${m.role === "user" ? profileRef.current.nickname || profileRef.current.displayName : "Zoya"}: ${m.text}`)
        .join("\n");
      continuedFromRef.current = {
        id: conv.id,
        title: conv.title,
        contextText: `पिछला सारांश: ${conv.summary}\nपिछली बातचीत:\n${snippet}`,
      };
      setContinuedTitle(conv.title);
      await stopSession();
      await startSession(false);
    },
    [startSession, stopSession],
  );

  const clearContinuedContext = useCallback(() => {
    continuedFromRef.current = null;
    setContinuedTitle(null);
  }, []);

  const getAudioLevels = useCallback(() => {
    const outLevel = playerRef.current?.getLevel() || 0;
    const inLevel = isMuted ? 0 : micLevelRef.current;
    const bins = playerRef.current?.getFrequencyBins(28) || [];
    return { inLevel, outLevel, bins };
  }, [isMuted]);

  const confirmEnrollFaceFromVoice = useCallback(
    async (req: PendingFaceEnrollRequest): Promise<{ ok: boolean; message: string }> => {
      const p = profileRef.current;
      if (p.role === "guest" && !guestConsentRef.current) {
        return { ok: false, message: "गेस्ट मोड में फेस प्रोफ़ाइल सेव नहीं किया जा सकता।" };
      }
      if (!cameraStreamRef.current || !cameraVideoRef.current) {
        const opened = await openCamera("user");
        if (!opened) {
          return { ok: false, message: "चेहरा सेव करने के लिए पहले कैमरा अनुमति दें।" };
        }
        await new Promise((r) => window.setTimeout(r, 700));
      }
      const video = cameraVideoRef.current;
      if (!video || video.readyState < 2) {
        return { ok: false, message: "कैमरा तैयार नहीं है। कृपया एक पल रुककर दोबारा कोशिश करें।" };
      }

      const existing = await listFaceProfiles(p.id).catch(() => []);
      const detections = await detectAndRecognizeFaces(video, existing);
      if (detections.length === 0) {
        return { ok: false, message: "कैमरे में कोई स्पष्ट चेहरा नहीं दिखा। कृपया रोशनी में सामने देखें।" };
      }
      if (detections.length > 1) {
        return { ok: false, message: "स्क्रीन पर एक से अधिक चेहरे दिखे। कृपया एक समय में एक ही व्यक्ति सामने आएं।" };
      }

      const det = detections[0];
      const dup = findDuplicateFaceProfile(det.descriptor, existing);
      const thumbnail = cropFaceThumbnail(video, det.box, cameraFacingRef.current === "user");
      const now = Date.now();

      if (dup) {
        // Prevent saving the same person again as a brand new duplicate!
        await saveFaceProfile({
          ...dup,
          personName: dup.personName,
          notes: req.notes || dup.notes,
          descriptors: [...dup.descriptors, det.descriptor].slice(-5),
          thumbnailDataUrl: thumbnail || dup.thumbnailDataUrl,
          consentGiven: true,
          consentTimestamp: now,
        });
        knownFacesRef.current = await listFaceProfiles(p.id).catch(() => []);
        setPendingFaceEnroll(null);
        onDataChangedRef.current();
        return {
          ok: true,
          message: `यह चेहरा पहले से "${dup.personName}" के नाम से सेव है — नया सैंपल उसी प्रोफ़ाइल में जोड़ दिया गया।`,
        };
      }

      await saveFaceProfile({
        id: createId("face"),
        ownerUserId: p.id,
        personName: req.personName,
        relationship: req.isOwner ? "owner" : req.relationship,
        isOwner: req.isOwner,
        consentGiven: true,
        consentTimestamp: now,
        notes: req.notes,
        descriptors: [det.descriptor],
        thumbnailDataUrl: thumbnail || undefined,
        sampleCount: 1,
        lastSeenAt: now,
        createdAt: now,
        updatedAt: now,
      });

      knownFacesRef.current = await listFaceProfiles(p.id).catch(() => []);
      setPendingFaceEnroll(null);
      onDataChangedRef.current();
      if (sessionRef.current?.isConnected()) {
        const cfg = await buildSessionConfig();
        sessionRef.current.updateContext(cfg);
      }
      return {
        ok: true,
        message: `${req.personName} का फेस प्रोफ़ाइल स्पष्ट सहमति के साथ डिवाइस पर सुरक्षित सेव हो गया।`,
      };
    },
    [buildSessionConfig, openCamera],
  );

  const dismissPendingFaceEnroll = useCallback(() => {
    setPendingFaceEnroll(null);
  }, []);

  const refreshLiveContext = useCallback(async () => {
    const p = profileRef.current;
    if (p.role !== "guest" || guestConsentRef.current) {
      const [faces, voices] = await Promise.all([
        listFaceProfiles(p.id).catch(() => []),
        listVoiceProfiles(p.id).catch(() => []),
      ]);
      knownFacesRef.current = faces;
      knownVoicesRef.current = voices;
    } else {
      knownFacesRef.current = [];
      knownVoicesRef.current = [];
    }
    if (!sessionRef.current?.isConnected()) return;
    const cfg = await buildSessionConfig();
    sessionRef.current.updateContext(cfg);
  }, [buildSessionConfig]);

  useEffect(() => {
    return () => {
      manualStopRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (extractionTimerRef.current) window.clearTimeout(extractionTimerRef.current);
      stopCamera();
      streamerRef.current?.stop();
      playerRef.current?.dispose();
      sessionRef.current?.close();
    };
  }, [stopCamera]);

  return {
    state,
    errorMessage,
    isMuted,
    isConnected,
    cameraActive,
    cameraFacing,
    cameraStream,
    recognizedFaces,
    userFaceGaze,
    faceModelsReady,
    faceStatusMessage,
    detectedSpeaker,
    speakerStatusMessage,
    combinedIdentity,
    pendingFaceEnroll,
    activeModel,
    liveUserCaption,
    liveZoyaCaption,
    pendingMemories,
    toolActivities,
    websitePrompt,
    saveStatus,
    lastSavedAt,
    currentConversationId,
    continuedTitle,
    reconnectAttempt,
    startSession,
    stopSession,
    stopSpeaking,
    toggleMute,
    reconnect,
    openCamera,
    switchCamera,
    toggleCamera,
    confirmEnrollFaceFromVoice,
    dismissPendingFaceEnroll,
    approveMemorySuggestion,
    dismissMemorySuggestion,
    dismissWebsitePrompt: () => setWebsitePrompt(null),
    continueConversation,
    clearContinuedContext,
    getAudioLevels,
    refreshLiveContext,
  };
}
