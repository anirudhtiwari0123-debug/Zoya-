import { useEffect, useRef, useState } from "react";
import { authFetch } from "../services/authClient";
import {
  BarChart3,
  BellOff,
  BookOpen,
  Brain,
  Calculator,
  CalendarClock,
  Camera,
  Check,
  CheckSquare,
  CloudSun,
  Copy,
  Download,
  FileText,
  FolderKanban,
  Home,
  Languages,
  Loader2,
  Lock,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  ScanSearch,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  SwitchCamera,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import {
  addMemory,
  buildHistoryExport,
  clearAllConversationsForUser,
  clearAllFaceProfilesForUser,
  clearAllMemoriesForUser,
  createId,
  deleteProject,
  deleteReminder,
  hashPin,
  listConversations,
  listFaceProfiles,
  listMemories,
  listProjects,
  listReminders,
  saveFaceProfile,
  saveProfile,
  saveProject,
  saveReminder,
  touchFaceProfileLastSeen,
} from "../services/memoryStore";
import {
  cropFaceThumbnail,
  detectAndRecognizeFaces,
  evaluateFaceFrameQuality,
  FACE_MSG_MULTIPLE_FACES,
  FACE_MSG_PAUSED,
  FACE_MSG_UNCLEAR_FACE,
  FACE_MSG_UNKNOWN_FRIEND,
  FACE_SPOOF_LIMITATION_NOTE,
  findDuplicateFaceProfile,
  formatCameraErrorMessage,
  formatRecognizedPersonMessage,
} from "../services/faceRecognition";
import {
  APP_GREETING,
  type CameraFacing,
  type ConversationRecord,
  type DashboardSection,
  type FaceMatchResult,
  type FaceProfile,
  type FaceRelationship,
  type MemoryItem,
  type ProjectItem,
  type ReminderItem,
  type UserProfile,
} from "../types/zoya";
import { RadheHeart } from "./RadheHeart";
import { BiometricPrivacyDashboard } from "./BiometricPrivacyDashboard";

/* ==================== 1. HOME DASHBOARD ==================== */

interface HomePanelProps {
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  dataRevision: number;
  onNavigate: (section: DashboardSection) => void;
}

export function HomeDashboardPanel({
  activeProfile,
  guestSaveConsent,
  dataRevision,
  onNavigate,
}: HomePanelProps) {
  const [counts, setCounts] = useState({ memories: 0, chats: 0, projects: 0, tasks: 0 });
  const [recentProjects, setRecentProjects] = useState<ProjectItem[]>([]);
  const [recentConvs, setRecentConvs] = useState<ConversationRecord[]>([]);

  const isTempGuest = activeProfile.role === "guest" && !guestSaveConsent;

  useEffect(() => {
    if (isTempGuest) {
      setCounts({ memories: 0, chats: 0, projects: 0, tasks: 0 });
      setRecentProjects([]);
      setRecentConvs([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      listMemories(activeProfile.id),
      listConversations(activeProfile.id),
      listProjects(activeProfile.id),
      listReminders(activeProfile.id),
    ]).then(([mems, convs, projs, rems]) => {
      if (cancelled) return;
      setCounts({
        memories: mems.length,
        chats: convs.length,
        projects: projs.length,
        tasks: rems.filter((r) => !r.done).length,
      });
      setRecentProjects(projs.slice(0, 2));
      setRecentConvs(convs.slice(0, 3));
    });
    return () => {
      cancelled = true;
    };
  }, [activeProfile.id, isTempGuest, dataRevision]);

  const quickActions: Array<{
    section: DashboardSection;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      section: "talk",
      title: "Talk to ZOYA",
      desc: "हिंदी व अवधी में सीधी आवाज़ बातचीत",
      icon: <Mic className="w-5 h-5 text-pink-300" />,
    },
    {
      section: "camera",
      title: "Camera Understanding",
      desc: "चेहरे के भाव व दृश्य समझ (अनुमति से)",
      icon: <Camera className="w-5 h-5 text-amber-200" />,
    },
    {
      section: "daily",
      title: "Daily Assistant",
      desc: "मौसम, समय, रिमाइंडर व दिनचर्या",
      icon: <CalendarClock className="w-5 h-5 text-violet-300" />,
    },
    {
      section: "study",
      title: "Study Assistant",
      desc: "सरल भाषा में पढ़ाई व प्रश्नोत्तरी",
      icon: <BookOpen className="w-5 h-5 text-sky-300" />,
    },
    {
      section: "character",
      title: "AI Character",
      desc: "एनिमेटेड जोया अवतार व भाव",
      icon: <Sparkles className="w-5 h-5 text-pink-300" />,
    },
    {
      section: "music",
      title: "Music Player",
      desc: "भक्ति, भोजपुरी व हिंदी गाने सीधे यहीं सुनें",
      icon: <Music className="w-5 h-5 text-fuchsia-300" />,
    },
    {
      section: "social",
      title: "Creator Studio",
      desc: "YouTube व Instagram चैनल और अपलोड",
      icon: <Share2 className="w-5 h-5 text-rose-300" />,
    },
    {
      section: "analytics",
      title: "Analytics",
      desc: "तीनों अकाउंट की दैनिक, साप्ताहिक व मासिक रिपोर्ट",
      icon: <BarChart3 className="w-5 h-5 text-amber-300" />,
    },
    {
      section: "projects",
      title: "My Projects",
      desc: "प्रोजेक्ट प्रगति व अगला कदम",
      icon: <FolderKanban className="w-5 h-5 text-emerald-300" />,
    },
    {
      section: "smarthome",
      title: "Smart Home",
      desc: "वैकल्पिक स्मार्ट डिवाइस व Automation Engine",
      icon: <Home className="w-5 h-5 text-amber-300" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Devotional Radhe Radhe Greeting Card */}
      <div className="rounded-3xl bg-gradient-to-br from-amber-500/[0.12] via-pink-500/[0.12] to-violet-900/[0.25] border border-amber-200/20 p-5 text-center space-y-3">
        <RadheHeart compact />
        <p className="text-sm text-white leading-relaxed">{APP_GREETING}</p>
        <button
          type="button"
          onClick={() => onNavigate("talk")}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold bg-gradient-to-r from-amber-300/90 via-pink-500 to-fuchsia-600 text-white shadow-lg hover:brightness-110 transition-all cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          जोया से बात करें
        </button>
      </div>

      {/* Live Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        {[
          { label: "यादें", value: counts.memories },
          { label: "बातचीत", value: counts.chats },
          { label: "प्रोजेक्ट", value: counts.projects },
          { label: "कार्य", value: counts.tasks },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl bg-white/[0.04] border border-white/[0.08] py-3 px-2 min-w-0"
          >
            <p className="font-display text-xl font-semibold text-white tabular-nums">{s.value}</p>
            <p className="text-[11px] text-purple-200/60 truncate">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Opt-in Proactive Morning Snapshot (never secretly records audio) */}
      {!isTempGuest &&
        activeProfile.proactiveNotificationsEnabled !== false &&
        (counts.tasks > 0 || recentProjects.length > 0) && (
          <div className="rounded-2xl border border-amber-300/20 bg-amber-500/[0.08] px-4 py-3 text-xs space-y-1">
            <p className="font-semibold text-amber-200">आज का सक्रिय सुझाव (Proactive Briefing)</p>
            <p className="text-purple-100/85 leading-relaxed">
              आपके पास <strong className="text-white">{counts.tasks}</strong> लंबित कार्य/रिमाइंडर हैं
              {recentProjects[0] ? ` और "${recentProjects[0].name}" (${recentProjects[0].progress}%) प्रगति पर है।` : "।"}
            </p>
            <button
              type="button"
              onClick={() => onNavigate("daily")}
              className="text-[11px] font-medium text-amber-200 hover:text-amber-100 cursor-pointer"
            >
              Daily Assistant में देखें या बंद करें →
            </button>
          </div>
        )}

      {/* Quick Sections Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {quickActions.map((a) => (
          <button
            key={a.section}
            type="button"
            onClick={() => onNavigate(a.section)}
            className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-left transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
              {a.icon}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{a.title}</p>
              <p className="text-xs text-purple-200/60 mt-0.5 line-clamp-2">{a.desc}</p>
            </div>
          </button>
        ))}
      </div>

      {/* Ongoing Projects Snapshot */}
      {recentProjects.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-purple-200/65">चालू प्रोजेक्ट्स</span>
            <button
              type="button"
              onClick={() => onNavigate("projects")}
              className="text-pink-300 hover:text-pink-200 cursor-pointer"
            >
              सभी देखें
            </button>
          </div>
          {recentProjects.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-white truncate">{p.name}</span>
                <span className="text-xs text-amber-200 tabular-nums shrink-0">{p.progress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 via-pink-500 to-fuchsia-500"
                  style={{ width: `${p.progress}%` }}
                />
              </div>
              {p.currentStage && (
                <p className="text-[11px] text-purple-200/60 truncate">चरण: {p.currentStage}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Recent Conversations */}
      {recentConvs.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-purple-200/65">हाल की बातचीत</span>
            <button
              type="button"
              onClick={() => onNavigate("memory")}
              className="text-pink-300 hover:text-pink-200 cursor-pointer"
            >
              इतिहास देखें
            </button>
          </div>
          <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.08]">
            {recentConvs.map((c) => (
              <div key={c.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <p className="text-xs text-white truncate">{c.title}</p>
                <span className="text-[11px] text-purple-200/50 tabular-nums shrink-0">
                  {c.dateKey}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== 5. SMART CAMERA & ON-DEVICE FACE RECOGNITION ==================== */

interface CameraPanelProps {
  activeProfile: UserProfile;
  guestSaveConsent?: boolean;
  dataRevision?: number;
  onDataChanged?: () => void;
  reEnrollTarget?: FaceProfile | null;
  onClearReEnrollTarget?: () => void;
}

export function CameraVisionPanel({
  activeProfile,
  guestSaveConsent = false,
  dataRevision = 0,
  onDataChanged,
  reEnrollTarget = null,
  onClearReEnrollTarget,
}: CameraPanelProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const faceTimerRef = useRef<number | null>(null);
  const scanBusyRef = useRef(false);
  const profilesRef = useRef<FaceProfile[]>([]);
  const pausedRef = useRef<boolean>(Boolean(activeProfile.faceRecognitionPaused));

  const [cameraOn, setCameraOn] = useState(false);
  const [facing, setFacing] = useState<CameraFacing>("user");
  const [knownFaces, setKnownFaces] = useState<FaceProfile[]>([]);
  const [detections, setDetections] = useState<FaceMatchResult[]>([]);
  const [faceBanner, setFaceBanner] = useState<string | null>(null);
  const [uncertainMatch, setUncertainMatch] = useState<FaceMatchResult | null>(null);
  const [modelLoading, setModelLoading] = useState(false);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [results, setResults] = useState<Array<{ id: string; cue: string; text: string; time: number }>>([]);

  // Explicit consent enrollment modal state
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollName, setEnrollName] = useState("");
  const [enrollRel, setEnrollRel] = useState<FaceRelationship>("friend");
  const [enrollNotes, setEnrollNotes] = useState("");
  const [enrollConsent, setEnrollConsent] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [activeReEnroll, setActiveReEnroll] = useState<FaceProfile | null>(null);

  const isTempGuest = activeProfile.role === "guest" && !guestSaveConsent;

  useEffect(() => {
    pausedRef.current = Boolean(activeProfile.faceRecognitionPaused);
    if (pausedRef.current) {
      setDetections([]);
      setUncertainMatch(null);
      setModelLoading(false);
      clearOverlay();
      setFaceBanner(FACE_MSG_PAUSED);
    }
  }, [activeProfile.faceRecognitionPaused]);

  useEffect(() => {
    if (!reEnrollTarget) return;
    setActiveReEnroll(reEnrollTarget);
    setEnrollName(reEnrollTarget.personName);
    setEnrollRel(reEnrollTarget.relationship);
    setEnrollNotes(reEnrollTarget.notes || "");
    setEnrollConsent(false);
    setEnrollOpen(true);
    setError(null);
    setStatusMsg(
      `"${reEnrollTarget.personName}" को दोबारा रजिस्टर करने के लिए कैमरा चालू करें और स्पष्ट सहमति दें।`,
    );
  }, [reEnrollTarget]);

  useEffect(() => {
    if (isTempGuest) {
      setKnownFaces([]);
      profilesRef.current = [];
      return;
    }
    let cancelled = false;
    void listFaceProfiles(activeProfile.id).then((list) => {
      if (cancelled) return;
      setKnownFaces(list);
      profilesRef.current = list;
    });
    return () => {
      cancelled = true;
    };
  }, [activeProfile.id, isTempGuest, dataRevision]);

  const clearOverlay = () => {
    const cvs = overlayRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext("2d");
    ctx?.clearRect(0, 0, cvs.width, cvs.height);
  };

  const drawOverlay = (matches: FaceMatchResult[], isMirrored: boolean) => {
    const video = videoRef.current;
    const cvs = overlayRef.current;
    if (!video || !cvs || !video.videoWidth || !video.videoHeight) return;
    cvs.width = video.videoWidth;
    cvs.height = video.videoHeight;
    const ctx = cvs.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, cvs.width, cvs.height);

    for (const m of matches) {
      const x = isMirrored ? cvs.width - (m.box.x + m.box.width) : m.box.x;
      const { y, width, height } = m.box;

      const color =
        m.status === "matched"
          ? "#34d399" // Emerald for reliable match
          : m.status === "uncertain"
            ? "#fbbf24" // Amber for uncertain — ask instead of guessing
            : "#f472b6"; // Pink neutral for unknown

      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, Math.round(cvs.width / 220));
      ctx.strokeRect(x, y, width, height);

      const label =
        m.status === "matched" && m.profile
          ? `${m.profile.isOwner ? "अरे छोटू · " : ""}${m.profile.personName} (${m.confidence ?? 0}%)`
          : m.status === "uncertain" && m.profile
            ? `शायद ${m.profile.personName}?`
            : "अज्ञात चेहरा";

      ctx.font = `600 ${Math.max(12, Math.round(cvs.width / 40))}px sans-serif`;
      const textW = ctx.measureText(label).width;
      const tagH = Math.max(20, Math.round(cvs.width / 28));
      const tagY = Math.max(0, y - tagH - 4);
      ctx.fillStyle = "rgba(10, 6, 20, 0.78)";
      ctx.fillRect(x, tagY, textW + 14, tagH);
      ctx.fillStyle = color;
      ctx.fillText(label, x + 7, tagY + tagH - 6);
    }
  };

  const stopFaceLoop = () => {
    if (faceTimerRef.current !== null) {
      window.clearInterval(faceTimerRef.current);
      faceTimerRef.current = null;
    }
    setDetections([]);
    setFaceBanner(null);
    setUncertainMatch(null);
    clearOverlay();
  };

  const stopLocalCamera = () => {
    stopFaceLoop();
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  };

  // Strict privacy: auto-close camera on unmount or when app goes into background
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden && streamRef.current) {
        stopLocalCamera();
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      stopLocalCamera();
    };
  }, []);

  const startFaceRecognitionLoop = (currentFacing: CameraFacing) => {
    stopFaceLoop();
    if (pausedRef.current) {
      setFaceBanner(FACE_MSG_PAUSED);
      return;
    }
    setModelLoading(true);
    faceTimerRef.current = window.setInterval(() => {
      if (pausedRef.current) {
        setModelLoading(false);
        setDetections([]);
        setUncertainMatch(null);
        clearOverlay();
        setFaceBanner(FACE_MSG_PAUSED);
        return;
      }
      if (scanBusyRef.current || !videoRef.current || videoRef.current.readyState < 2) return;
      scanBusyRef.current = true;
      void (async () => {
        try {
          const video = videoRef.current!;
          const matches = await detectAndRecognizeFaces(video, profilesRef.current);
          setModelLoading(false);
          setDetections(matches);
          drawOverlay(matches, currentFacing === "user");

          if (matches.length === 0) {
            setFaceBanner(FACE_MSG_UNCLEAR_FACE);
            setUncertainMatch(null);
            return;
          }

          if (matches.length > 1) {
            const recognized = matches
              .filter((m) => m.status === "matched" && m.profile)
              .map((m) => m.profile!.personName);
            for (const m of matches) {
              if (m.status === "matched" && m.profile) {
                void touchFaceProfileLastSeen(m.profile.id).catch(() => {});
              }
            }
            setUncertainMatch(null);
            setFaceBanner(
              recognized.length > 0
                ? `${FACE_MSG_MULTIPLE_FACES} पहचाने गए: ${recognized.join(", ")}`
                : FACE_MSG_MULTIPLE_FACES,
            );
            return;
          }

          const top = matches[0];
          const quality = evaluateFaceFrameQuality(video, top.box);
          if (!quality.ok && top.status !== "matched") {
            setUncertainMatch(null);
            setFaceBanner(quality.messageHi || FACE_MSG_UNCLEAR_FACE);
            return;
          }

          if (top.status === "matched" && top.profile) {
            setUncertainMatch(null);
            setFaceBanner(
              `${formatRecognizedPersonMessage(top.profile.nickname || top.profile.personName, top.profile.isOwner)} (${top.confidence ?? 0}% मिलान)`,
            );
            void touchFaceProfileLastSeen(top.profile.id).catch(() => {});
          } else if (top.status === "uncertain" && top.profile) {
            setFaceBanner(`पहचान में संदेह — कृपया पुष्टि करें: क्या ये ${top.profile.personName} हैं?`);
            setUncertainMatch(top);
          } else {
            setUncertainMatch(null);
            setFaceBanner(FACE_MSG_UNKNOWN_FRIEND);
          }
        } catch {
          setModelLoading(false);
          setFaceBanner("ऑन-डिवाइस फेस मॉडल लोड नहीं हो सका");
        } finally {
          scanBusyRef.current = false;
        }
      })();
    }, 1700);
  };

  const startLocalCamera = async (requestedFacing: CameraFacing = facing) => {
    setError(null);
    setStatusMsg(null);
    stopLocalCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("इस ब्राउज़र या डिवाइस में कैमरा उपलब्ध नहीं है।");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: requestedFacing }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setFacing(requestedFacing);
      setCameraOn(true);
      setCapturedUrl(null);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        startFaceRecognitionLoop(requestedFacing);
      }, 60);
    } catch (err) {
      setError(formatCameraErrorMessage(err));
    }
  };

  const openEnrollModal = (isOwnerMode: boolean) => {
    setError(null);
    setStatusMsg(null);
    setActiveReEnroll(null);
    onClearReEnrollTarget?.();
    setEnrollName(isOwnerMode ? "Chhotu Tiwari" : "");
    setEnrollRel(isOwnerMode ? "owner" : "friend");
    setEnrollNotes(isOwnerMode ? "ZOYA AI के क्रिएटर और मुख्य ओनर" : "");
    setEnrollConsent(false);
    setEnrollOpen(true);
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isTempGuest) {
      setError("गेस्ट मोड अस्थायी है। फेस प्रोफ़ाइल सेव करने के लिए अपनी प्रोफ़ाइल चुनें।");
      return;
    }
    if (!enrollConsent) {
      setError("कृपया पहले स्पष्ट सहमति बॉक्स पर टिक करें।");
      return;
    }
    if (!enrollName.trim()) {
      setError("कृपया नाम लिखें।");
      return;
    }
    if (!cameraOn || !videoRef.current || videoRef.current.readyState < 2) {
      setError("चेहरा सेव करने के लिए पहले कैमरा चालू करें।");
      return;
    }

    setEnrolling(true);
    setError(null);
    try {
      const matches = await detectAndRecognizeFaces(videoRef.current, profilesRef.current);
      if (matches.length === 0) {
        setError(FACE_MSG_UNCLEAR_FACE);
        return;
      }
      if (matches.length > 1) {
        setError("स्क्रीन पर एक से अधिक चेहरे दिख रहे हैं। कृपया एक समय में एक ही व्यक्ति सामने आएं।");
        return;
      }
      const det = matches[0];
      const quality = evaluateFaceFrameQuality(videoRef.current, det.box);
      if (!quality.ok) {
        setError(`${quality.messageHi || FACE_MSG_UNCLEAR_FACE}${quality.detailHi ? ` (${quality.detailHi})` : ""}`);
        return;
      }

      const thumb = cropFaceThumbnail(videoRef.current, det.box, facing === "user");
      const now = Date.now();

      if (activeReEnroll) {
        await saveFaceProfile({
          ...activeReEnroll,
          personName: enrollName.trim(),
          relationship: enrollRel,
          isOwner: enrollRel === "owner",
          notes: enrollNotes.trim() || undefined,
          descriptors: [det.descriptor],
          sampleCount: 1,
          thumbnailDataUrl: thumb || activeReEnroll.thumbnailDataUrl,
          consentGiven: true,
          consentTimestamp: now,
          lastSeenAt: now,
        });
        setStatusMsg(`"${enrollName.trim()}" का फेस प्रोफ़ाइल नई सहमति के साथ सफलतापूर्वक दोबारा रजिस्टर हो गया।`);
        setActiveReEnroll(null);
        onClearReEnrollTarget?.();
      } else {
        const dup = findDuplicateFaceProfile(det.descriptor, profilesRef.current);
        if (dup) {
          await saveFaceProfile({
            ...dup,
            notes: enrollNotes.trim() || dup.notes,
            descriptors: [...dup.descriptors, det.descriptor].slice(-5),
            thumbnailDataUrl: thumb || dup.thumbnailDataUrl,
            consentGiven: true,
            consentTimestamp: now,
          });
          setStatusMsg(`यह चेहरा पहले से "${dup.personName}" के नाम से सेव है — नया कोण उसी प्रोफ़ाइल में जोड़ दिया गया (डुप्लिकेट नहीं बनाया)।`);
        } else {
          await saveFaceProfile({
            id: createId("face"),
            ownerUserId: activeProfile.id,
            personName: enrollName.trim(),
            relationship: enrollRel,
            isOwner: enrollRel === "owner",
            consentGiven: true,
            consentTimestamp: now,
            notes: enrollNotes.trim() || undefined,
            descriptors: [det.descriptor],
            thumbnailDataUrl: thumb || undefined,
            sampleCount: 1,
            lastSeenAt: now,
            createdAt: now,
            updatedAt: now,
          });
          setStatusMsg(`${enrollName.trim()} का फेस प्रोफ़ाइल आपकी सहमति से केवल इस डिवाइस पर सुरक्षित सेव हो गया।`);
        }
      }

      setEnrollOpen(false);
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "फेस प्रोफ़ाइल सेव नहीं हो सका।");
    } finally {
      setEnrolling(false);
    }
  };

  const handleConfirmUncertain = async () => {
    if (!uncertainMatch?.profile) return;
    const target = uncertainMatch.profile;
    try {
      await saveFaceProfile({
        ...target,
        descriptors: [...target.descriptors, uncertainMatch.descriptor].slice(-5),
        lastSeenAt: Date.now(),
      });
      setStatusMsg(`पुष्टि के लिए धन्यवाद! ${target.personName} का नया एंगल अपडेट कर दिया गया।`);
      setUncertainMatch(null);
      onDataChanged?.();
    } catch {
      setUncertainMatch(null);
    }
  };

  const captureFrameDataUrl = (): string | null => {
    const video = videoRef.current;
    if (!video || !cameraOn || video.readyState < 2) return null;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / (video.videoWidth || 640));
    canvas.width = Math.max(1, Math.round((video.videoWidth || 640) * scale));
    canvas.height = Math.max(1, Math.round((video.videoHeight || 480) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  };

  const handleCapturePhoto = () => {
    const url = captureFrameDataUrl();
    if (url) {
      setCapturedUrl(url);
      clearOverlay();
    }
  };

  const handleAnalyze = async (customPrompt?: string) => {
    const dataUrl = capturedUrl || captureFrameDataUrl();
    if (!dataUrl) return;
    const base64 = dataUrl.split(",")[1];
    if (!base64) return;
    setAnalyzing(true);
    setError(null);
    try {
      const matchedName = detections.find((d) => d.status === "matched" && d.profile)?.profile?.personName;
      const defaultPrompt =
        facing === "environment"
          ? "बैक कैमरे से दिख रही वस्तुओं, आसपास के माहौल और मुख्य दृश्य के बारे में सरल हिंदी में बताएं।"
          : matchedName
            ? `कैमरे में ${matchedName} पहचाने गए हैं। प्यार से राधे राधे कहकर दृश्य व संभावित भाव बताएं।`
            : "";
      const res = await authFetch("/api/vision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: "image/jpeg",
          prompt: (customPrompt ?? prompt).trim() || defaultPrompt,
          language: activeProfile.preferredLanguage,
        }),
      });
      const data = (await res.json()) as { description?: string; possibleCue?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "विज़न विश्लेषण विफल रहा।");
      setResults((prev) => [
        {
          id: createId("vis"),
          cue: data.possibleCue || (facing === "environment" ? "दृश्य अवलोकन" : "भाव व अवलोकन"),
          text: data.description || "दृश्य स्पष्ट नहीं हो सका।",
          time: Date.now(),
        },
        ...prev.slice(0, 7),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "विज़न विश्लेषण विफल रहा।");
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Camera Mode Toggle */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void startLocalCamera("user")}
          className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-medium cursor-pointer transition ${
            cameraOn && facing === "user"
              ? "border-pink-400/60 bg-pink-500/20 text-white"
              : "border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]"
          }`}
        >
          <Camera className="h-4 w-4 text-pink-300" />
          फ्रंट कैमरा (Front)
        </button>
        <button
          type="button"
          onClick={() => void startLocalCamera("environment")}
          className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-medium cursor-pointer transition ${
            cameraOn && facing === "environment"
              ? "border-amber-300/60 bg-amber-500/20 text-white"
              : "border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]"
          }`}
        >
          <Video className="h-4 w-4 text-amber-300" />
          बैक कैमरा (Back)
        </button>
      </div>

      {/* Camera Preview Container */}
      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.09] overflow-hidden">
        <div className="relative aspect-[4/3] bg-black/65 flex items-center justify-center">
          {capturedUrl ? (
            <img src={capturedUrl} alt="Captured frame" className="w-full h-full object-cover" />
          ) : cameraOn ? (
            <>
              <video
                ref={videoRef}
                muted
                playsInline
                className={`w-full h-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`}
              />
              <canvas
                ref={overlayRef}
                className="pointer-events-none absolute inset-0 w-full h-full object-cover"
              />
            </>
          ) : (
            <div className="text-center space-y-2 p-6">
              <Video className="w-10 h-10 text-purple-300/60 mx-auto" />
              <p className="text-xs text-purple-200/80 font-medium">
                कैमरा बंद है — आपकी अनुमति के बिना कभी चालू नहीं होता
              </p>
              <p className="text-[11px] text-zinc-400">
                बोलें: “जोया, कैमरा ऑन कर लो”, “बैक कैमरा खोलो”, या “कैमरा बंद कर दो”
              </p>
            </div>
          )}

          {/* Clear Camera ON Active Indicator */}
          {cameraOn && (
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-md bg-black/75 border border-emerald-400/50 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Camera ON · {facing === "user" ? "फ्रंट" : "बैक"}
            </div>
          )}

          {/* Switch Camera Button */}
          {cameraOn && !capturedUrl && (
            <button
              type="button"
              onClick={() => void startLocalCamera(facing === "user" ? "environment" : "user")}
              aria-label="कैमरा बदलें"
              className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-black/75 border border-white/20 px-2.5 py-1.5 text-[11px] text-white hover:bg-black/90 cursor-pointer"
            >
              <SwitchCamera className="h-3.5 w-3.5" />
              बदलें
            </button>
          )}

          {/* Live On-Device Face Recognition Status Bar */}
          {cameraOn && !capturedUrl && (modelLoading || faceBanner) && (
            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex justify-center pointer-events-none">
              <div className="rounded-lg bg-black/75 border border-white/15 px-3 py-1.5 text-[11px] text-amber-100 backdrop-blur text-center">
                {modelLoading ? "ऑन-डिवाइस फेस मॉडल लोड हो रहा है..." : faceBanner}
              </div>
            </div>
          )}
        </div>

        {/* Uncertain Match Confirmation Strip (Never Guess!) */}
        {uncertainMatch?.profile && cameraOn && (
          <div className="px-3.5 py-2.5 bg-amber-500/[0.14] border-t border-amber-300/30 flex items-center justify-between gap-2 text-xs">
            <span className="text-amber-100">
              पहचान में संदेह है: क्या ये <strong>{uncertainMatch.profile.personName}</strong> हैं?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleConfirmUncertain()}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
              >
                हाँ
              </button>
              <button
                type="button"
                onClick={() => setUncertainMatch(null)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 cursor-pointer"
              >
                नहीं
              </button>
            </div>
          </div>
        )}

        <div className="p-3.5 space-y-2.5">
          {cameraOn ? (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleAnalyze()}
                  disabled={analyzing}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-fuchsia-600 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {analyzing ? "जोया देख रही है..." : facing === "user" ? "भाव व दृश्य समझें" : "दृश्य व वस्तु बताएं"}
                </button>
                {capturedUrl ? (
                  <button
                    type="button"
                    onClick={() => setCapturedUrl(null)}
                    className="px-3.5 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white cursor-pointer"
                  >
                    लाइव देखें
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCapturePhoto}
                    className="px-3.5 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white cursor-pointer"
                  >
                    फ़ोटो लें
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopLocalCamera}
                  className="px-3.5 py-2.5 rounded-xl border border-rose-500/35 bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-200 cursor-pointer"
                >
                  कैमरा बंद करें
                </button>
              </div>

              {/* Object & Document Understanding Presets (real Gemini Vision) */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() =>
                    void handleAnalyze(
                      "इस तस्वीर में दिखाई देने वाली मुख्य वस्तुओं की पहचान करें और सरल हिंदी में सूची बनाएं। किसी व्यक्ति की पहचान न गढ़ें।",
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/10 hover:bg-sky-500/20 py-2 text-[11px] font-medium text-sky-100 cursor-pointer disabled:opacity-50"
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  वस्तु पहचानें
                </button>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() =>
                    void handleAnalyze(
                      "इस दस्तावेज़ या पृष्ठ पर लिखा मुख्य टेक्स्ट पढ़ें और उसका सरल हिंदी सारांश समझाएं। यदि अक्षर धुँधले हों तो सच बताएं।",
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-500/10 hover:bg-amber-500/20 py-2 text-[11px] font-medium text-amber-100 cursor-pointer disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  दस्तावेज़ पढ़ें
                </button>
              </div>

              {/* Explicit Consent Face Enrollment Actions */}
              {!isTempGuest && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEnrollModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/20 py-2 text-[11px] font-medium text-emerald-100 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    मेरा चेहरा जोड़ें (Chhotu)
                  </button>
                  <button
                    type="button"
                    onClick={() => openEnrollModal(false)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-300/30 bg-violet-500/10 hover:bg-violet-500/20 py-2 text-[11px] font-medium text-violet-100 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    दोस्त का चेहरा जोड़ें
                  </button>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => void startLocalCamera("user")}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-semibold text-white cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              कैमरा अनुमति दें और चालू करें
            </button>
          )}
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="जोया से पूछें (जैसे: मैं क्या दिखा रहा हूँ? / मेरे हाथ में क्या है?)"
            className="w-full px-3.5 py-2 rounded-xl bg-black/30 border border-white/[0.09] text-xs text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
          />
        </div>
      </div>

      {/* Explicit Consent Enrollment Form */}
      {enrollOpen && (
        <form
          onSubmit={handleConfirmEnroll}
          className="rounded-2xl bg-[#180d2c] border border-emerald-400/35 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-emerald-200">
              {activeReEnroll
                ? `"${activeReEnroll.personName}" दोबारा रजिस्टर करें (सहमति आवश्यक)`
                : enrollRel === "owner"
                  ? "Chhotu Tiwari का सुरक्षित फेस प्रोफ़ाइल"
                  : "नया फेस प्रोफ़ाइल (सहमति आवश्यक)"}
            </p>
            <button
              type="button"
              onClick={() => {
                setEnrollOpen(false);
                setActiveReEnroll(null);
                onClearReEnrollTarget?.();
              }}
              className="text-purple-200/60 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={enrollName}
              onChange={(e) => setEnrollName(e.target.value)}
              placeholder="व्यक्ति का नाम (जैसे: सोभित)"
              className="px-3 py-2 rounded-xl bg-black/35 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            <select
              value={enrollRel}
              onChange={(e) => setEnrollRel(e.target.value as FaceRelationship)}
              className="px-3 py-2 rounded-xl bg-[#120920] border border-white/10 text-xs text-white focus:outline-none"
            >
              <option value="owner">मुख्य ओनर (Chhotu)</option>
              <option value="friend">दोस्त (Friend)</option>
              <option value="family">परिवार (Family)</option>
              <option value="colleague">सहयोगी (Colleague)</option>
              <option value="other">अन्य परिचित</option>
            </select>
          </div>
          <input
            type="text"
            value={enrollNotes}
            onChange={(e) => setEnrollNotes(e.target.value)}
            placeholder="पहचान नोट (वैकल्पिक, जैसे: बचपन का दोस्त)"
            className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/10 text-xs text-white focus:outline-none"
          />
          <label className="flex items-start gap-2 text-[11px] text-purple-100/85 cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={enrollConsent}
              onChange={(e) => setEnrollConsent(e.target.checked)}
              className="mt-0.5 accent-emerald-500 w-4 h-4 shrink-0"
            />
            <span>
              मैं पुष्टि करता/करती हूँ कि इस व्यक्ति की स्पष्ट सहमति से यह फेस प्रोफ़ाइल केवल इस डिवाइस के सुरक्षित लोकल स्टोरेज में सेव किया जा रहा है।
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEnrollOpen(false)}
              className="px-3 py-1.5 text-xs text-purple-200/70 hover:text-white cursor-pointer"
            >
              रद्द करें
            </button>
            <button
              type="submit"
              disabled={!enrollConsent || enrolling}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-45"
            >
              {enrolling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              सहमति से सेव करें
            </button>
          </div>
        </form>
      )}

      {statusMsg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-2.5 text-xs text-emerald-100">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3 text-[11px] text-purple-200/65 leading-relaxed space-y-1.5">
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          <p>
            <strong>डिवाइस-ओनली सुरक्षा:</strong> सेव किए गए फेस प्रोफ़ाइल ({knownFaces.length}) केवल आपके डिवाइस में रहते हैं। अज्ञात चेहरों को न तो इंटरनेट पर खोजा जाता है और न बिना अनुमति सेव किया जाता है।
          </p>
        </div>
        <div className="flex items-start gap-2 text-amber-100/85 pt-1 border-t border-white/[0.06]">
          <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
          <p>{FACE_SPOOF_LIMITATION_NOTE}</p>
        </div>
      </div>

      {results.length > 0 && (
        <div className="space-y-2.5">
          {results.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl bg-fuchsia-500/[0.1] border border-fuchsia-300/25 p-3.5 space-y-1"
            >
              <div className="flex items-center justify-between text-[11px] text-amber-200/90">
                <span className="font-medium">{r.cue}</span>
                <span className="tabular-nums text-purple-200/50">
                  {new Date(r.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
              <p className="text-sm text-white leading-relaxed">{r.text}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== 6. DAILY ASSISTANT ==================== */

interface DailyAssistantPanelProps {
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  dataRevision: number;
  onDataChanged: () => void;
}

export function DailyAssistantPanel({
  activeProfile,
  guestSaveConsent,
  dataRevision,
  onDataChanged,
}: DailyAssistantPanelProps) {
  const [city, setCity] = useState("Ayodhya");
  const [weather, setWeather] = useState<{
    location: string;
    temperatureC: number;
    condition: string;
    humidity: number;
    windKmh: number;
  } | null>(null);
  const [loadingWx, setLoadingWx] = useState(false);
  const [wxErr, setWxErr] = useState<string | null>(null);

  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newWhen, setNewWhen] = useState("");
  const [briefing, setBriefing] = useState("");
  const [loadingBriefing, setLoadingBriefing] = useState(false);

  // Real Calculator & Translator state
  const [calcExpr, setCalcExpr] = useState("");
  const [calcResult, setCalcResult] = useState<string | null>(null);
  const [trInput, setTrInput] = useState("");
  const [trLang, setTrLang] = useState<"hindi" | "english" | "awadhi" | "hinglish" | "bhojpuri">("english");
  const [trOutput, setTrOutput] = useState<string | null>(null);
  const [trBusy, setTrBusy] = useState(false);

  const isTempGuest = activeProfile.role === "guest" && !guestSaveConsent;

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calcExpr.trim()) return;
    try {
      const res = await authFetch("/api/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expression: calcExpr.trim() }),
      });
      const data = (await res.json()) as { result?: number; error?: string };
      if (!res.ok || typeof data.result !== "number") throw new Error(data.error || "गलत समीकरण");
      setCalcResult(`= ${data.result}`);
    } catch (err) {
      setCalcResult(err instanceof Error ? err.message : "गणना नहीं हो सकी।");
    }
  };

  const handleTranslate = async () => {
    if (!trInput.trim()) return;
    setTrBusy(true);
    setTrOutput(null);
    try {
      const res = await authFetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trInput.trim(), targetLanguage: trLang }),
      });
      const data = (await res.json()) as { translated?: string; error?: string };
      if (!res.ok || !data.translated) throw new Error(data.error || "अनुवाद विफल रहा।");
      setTrOutput(data.translated);
    } catch (err) {
      setTrOutput(err instanceof Error ? err.message : "अनुवाद नहीं हो सका।");
    } finally {
      setTrBusy(false);
    }
  };

  useEffect(() => {
    if (isTempGuest) {
      setReminders([]);
      return;
    }
    void listReminders(activeProfile.id).then(setReminders);
  }, [activeProfile.id, isTempGuest, dataRevision]);

  const handleWeather = async () => {
    if (!city.trim()) return;
    setLoadingWx(true);
    setWxErr(null);
    try {
      const res = await authFetch("/api/weather", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: city }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "मौसम नहीं मिल सका।");
      setWeather(data);
    } catch (err) {
      setWxErr(err instanceof Error ? err.message : "मौसम नहीं मिल सका।");
    } finally {
      setLoadingWx(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || isTempGuest) return;
    const now = Date.now();
    await saveReminder({
      id: createId("rem"),
      userId: activeProfile.id,
      type: "reminder",
      title: newTitle.trim(),
      whenText: newWhen.trim() || undefined,
      done: false,
      createdAt: now,
      updatedAt: now,
    });
    setNewTitle("");
    setNewWhen("");
    onDataChanged();
  };

  const handleDailyBriefing = async () => {
    setLoadingBriefing(true);
    try {
      const res = await authFetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "daily",
          prompt: "मेरी आज की दिनचर्या, काम और समय के हिसाब से एक छोटा, प्यारा और प्रेरणादायक सारांश दो।",
          language: activeProfile.preferredLanguage,
          displayName: activeProfile.displayName,
          reminders: reminders.filter((r) => !r.done).map((r) => `${r.title} ${r.whenText || ""}`),
        }),
      });
      const data = (await res.json()) as { reply?: string };
      if (data.reply) setBriefing(data.reply);
    } finally {
      setLoadingBriefing(false);
    }
  };

  const nowStr = new Date().toLocaleString("hi-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-amber-200/80">आज का समय</p>
          <p className="text-sm font-medium text-white mt-0.5 tabular-nums">{nowStr}</p>
        </div>
        <button
          type="button"
          onClick={() => void handleDailyBriefing()}
          disabled={loadingBriefing}
          className="px-3.5 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-medium text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {loadingBriefing ? "बन रहा है..." : "आज का सारांश"}
        </button>
      </div>

      {briefing && (
        <div className="rounded-2xl bg-fuchsia-500/[0.1] border border-fuchsia-300/25 p-4 text-sm text-white leading-relaxed whitespace-pre-wrap">
          {briefing}
        </div>
      )}

      {/* Real Weather Lookup */}
      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-purple-100">
          <CloudSun className="w-4 h-4 text-amber-200" />
          <span>लाइव मौसम जानकारी</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleWeather()}
            placeholder="शहर का नाम (जैसे: अयोध्या, लखनऊ)"
            className="flex-1 px-3.5 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-fuchsia-400"
          />
          <button
            type="button"
            onClick={() => void handleWeather()}
            disabled={loadingWx}
            className="px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-medium text-white cursor-pointer"
          >
            {loadingWx ? "..." : "देखें"}
          </button>
        </div>
        {wxErr && <p className="text-xs text-rose-300">{wxErr}</p>}
        {weather && (
          <div className="flex items-center justify-between text-xs pt-1 border-t border-white/[0.07]">
            <div>
              <p className="text-white font-medium">{weather.location}</p>
              <p className="text-purple-200/65">{weather.condition}</p>
            </div>
            <div className="text-right tabular-nums">
              <p className="font-display text-xl text-amber-200">{weather.temperatureC}°C</p>
              <p className="text-purple-200/55">नमी {weather.humidity}% · हवा {weather.windKmh} km/h</p>
            </div>
          </div>
        )}
      </div>

      {/* Daily Reminders */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold text-purple-200/65">रिमाइंडर व दैनिक कार्य</h3>
        {!isTempGuest && (
          <form onSubmit={handleAddTask} className="flex gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="नया कार्य लिखें..."
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white focus:outline-none focus:border-fuchsia-400"
            />
            <input
              type="text"
              value={newWhen}
              onChange={(e) => setNewWhen(e.target.value)}
              placeholder="समय"
              className="w-24 px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-xs text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>
        )}
        {reminders.length === 0 ? (
          <p className="text-xs text-purple-200/50 text-center py-4">कोई रिमाइंडर अभी नहीं है।</p>
        ) : (
          <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.08]">
            {reminders.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => void saveReminder({ ...r, done: !r.done }).then(onDataChanged)}
                  className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer"
                >
                  {r.done ? (
                    <CheckSquare className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-purple-300/60 shrink-0" />
                  )}
                  <span className={`text-xs truncate ${r.done ? "line-through text-purple-200/45" : "text-white"}`}>
                    {r.title}
                    {r.whenText ? ` · ${r.whenText}` : ""}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteReminder(r.id).then(onDataChanged)}
                  className="p-1 text-purple-200/40 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Real Safe Calculator (/api/calculate) */}
      <form
        onSubmit={(e) => void handleCalculate(e)}
        className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-2.5"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-purple-100">
          <Calculator className="w-4 h-4 text-sky-300" />
          <span>कैलकुलेटर (Real Safe Math)</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={calcExpr}
            onChange={(e) => setCalcExpr(e.target.value)}
            placeholder="जैसे: (250 * 12) + sqrt(144)"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
          >
            हल
          </button>
        </div>
        {calcResult && <p className="text-sm font-semibold text-amber-200 tabular-nums">{calcResult}</p>}
      </form>

      {/* Real Gemini Translator (/api/translate) */}
      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-purple-100">
          <Languages className="w-4 h-4 text-emerald-300" />
          <span>तुरंत अनुवाद (Hindi / Awadhi / English / Bhojpuri)</span>
        </div>
        <textarea
          rows={2}
          value={trInput}
          onChange={(e) => setTrInput(e.target.value)}
          placeholder="अनुवाद करने के लिए वाक्य लिखें..."
          className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white resize-none focus:outline-none focus:border-emerald-400"
        />
        <div className="flex items-center gap-2">
          <select
            value={trLang}
            onChange={(e) =>
              setTrLang(e.target.value as "hindi" | "english" | "awadhi" | "hinglish" | "bhojpuri")
            }
            className="rounded-xl border border-white/10 bg-[#190f2f] px-2.5 py-1.5 text-[11px] text-white"
          >
            <option value="english">English</option>
            <option value="hindi">हिंदी</option>
            <option value="awadhi">अवधी</option>
            <option value="hinglish">Hinglish</option>
            <option value="bhojpuri">भोजपुरी</option>
          </select>
          <button
            type="button"
            disabled={trBusy}
            onClick={() => void handleTranslate()}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
          >
            {trBusy ? "अनुवाद..." : "अनुवाद करें"}
          </button>
        </div>
        {trOutput && (
          <p className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 text-xs text-white leading-relaxed">
            {trOutput}
          </p>
        )}
      </div>

      {/* Proactive Notifications Transparency Note */}
      <div className="rounded-2xl bg-white/[0.02] border border-white/[0.07] px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-zinc-400">
        <BellOff className="w-4 h-4 text-zinc-400 shrink-0" />
        <span>
          सक्रिय (Proactive) सूचनाएँ बंद करने के लिए <strong>Settings</strong> या <strong>Privacy</strong> पैनल में टॉगल बदलें। ZOYA कभी गुप्त रूप से ऑडियो रिकॉर्ड नहीं करती।
        </span>
      </div>
    </div>
  );
}

/* ==================== 7. STUDY & 8. CREATOR ASSISTANT ==================== */

interface SpecializedAssistantProps {
  mode: "study" | "creator";
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  dataRevision: number;
  onDataChanged: () => void;
}

export function SpecializedAssistantPanel({
  mode,
  activeProfile,
  guestSaveConsent,
  dataRevision,
  onDataChanged,
}: SpecializedAssistantProps) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; q: string; a: string; saved?: boolean }>>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);

  const isTempGuest = activeProfile.role === "guest" && !guestSaveConsent;

  useEffect(() => {
    if (isTempGuest) return;
    void Promise.all([listMemories(activeProfile.id), listProjects(activeProfile.id)]).then(
      ([m, p]) => {
        setMemories(m);
        setProjects(p);
      },
    );
  }, [activeProfile.id, isTempGuest, dataRevision]);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const quickChips =
    mode === "study"
      ? [
          "इस विषय को आसान हिंदी में समझाओ",
          "5 अभ्यास प्रश्न और उत्तर बनाओ",
          "याद रखने की आसान ट्रिक बताओ",
        ]
      : [
          "Tech Chhotu Tiwari के लिए 5 आकर्षक YouTube टाइटल दो",
          "Chhotu Vlogs के लिए एक प्यारा Instagram कैप्शन लिखो",
          "हिंदी व्लॉग और टेक वीडियो के लिए 15 हैशटैग सुझाओ",
          "60 सेकंड की छोटी आकर्षक वीडियो स्क्रिप्ट लिखो",
          "इस वीडियो के लिए 3 दमदार थंबनेल आइडिया दो",
          "आने वाले 7 दिनों का कंटेंट कैलेंडर बनाओ",
          "मोबाइल से वीडियो एडिटिंग और हुक सुधार सुझाव दो",
        ];

  const handleSend = async (customText?: string) => {
    const query = (customText ?? prompt).trim();
    if (!query || loading) return;
    setLoading(true);
    setError(null);
    if (!customText) setPrompt("");
    try {
      const res = await authFetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          prompt: query,
          language: activeProfile.preferredLanguage,
          displayName: activeProfile.displayName,
          memories: memories.slice(0, 20).map((m) => m.content),
          projects: projects.slice(0, 8).map((p) => `${p.name} (${p.progress}%): ${p.currentStage}`),
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "अनुरोध पूरा नहीं हो सका।");
      setHistory((prev) => [{ id: createId("qa"), q: query, a: data.reply || "" }, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "अनुरोध पूरा नहीं हो सका।");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToMemory = async (itemId: string, text: string) => {
    if (isTempGuest) return;
    await addMemory({
      userId: activeProfile.id,
      category: mode === "study" ? "education_studies" : "creator_goals",
      content: text.slice(0, 350),
      source: "manual",
      approved: true,
    });
    setHistory((prev) => prev.map((x) => (x.id === itemId ? { ...x, saved: true } : x)));
    onDataChanged();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-2.5">
        <p className="text-xs text-purple-200/75 leading-relaxed">
          {mode === "study"
            ? "किसी भी विषय को सरल हिंदी या अवधी में समझें, प्रश्नोत्तरी बनाएं और पढ़ाई के नोट्स सहेजें।"
            : "अपनी सेव की गई मेमोरी और प्रोजेक्ट्स के आधार पर वीडियो आइडिया, स्क्रिप्ट और क्रिएटर योजना बनाएं।"}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => void handleSend(chip)}
              className="px-3 py-1.5 rounded-full text-[11px] bg-white/[0.07] hover:bg-white/[0.14] text-pink-100 transition-colors cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            mode === "study"
              ? "अपना पढ़ाई का प्रश्न लिखें..."
              : "आइडिया, स्क्रिप्ट या प्रोजेक्ट प्रश्न लिखें..."
          }
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
        />
        <button
          type="submit"
          disabled={loading}
          className="flex items-center justify-center w-11 h-11 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white cursor-pointer disabled:opacity-50 shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>

      {error && <p className="text-xs text-rose-300">{error}</p>}

      <div className="space-y-3">
        {history.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-4 space-y-2"
          >
            <p className="text-xs font-medium text-amber-200">{item.q}</p>
            <p className="text-sm text-white leading-relaxed whitespace-pre-wrap">{item.a}</p>
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(item.a).catch(() => {});
                  setCopiedId(item.id);
                  window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
                }}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
              >
                {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === item.id ? "कॉपी हुआ" : "कॉपी"}
              </button>
              {!isTempGuest && (
                <button
                  type="button"
                  disabled={item.saved}
                  onClick={() => void handleSaveToMemory(item.id, `${item.q}: ${item.a}`)}
                  className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:text-pink-200 disabled:text-emerald-300 cursor-pointer"
                >
                  <Brain className="w-3.5 h-3.5" />
                  {item.saved ? "मेमोरी में सहेजा गया" : "मेमोरी में सहेजें"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 9. MY PROJECTS ==================== */

interface ProjectsPanelProps {
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  dataRevision: number;
  onDataChanged: () => void;
}

export function ProjectsPanel({
  activeProfile,
  guestSaveConsent,
  dataRevision,
  onDataChanged,
}: ProjectsPanelProps) {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [stage, setStage] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [progress, setProgress] = useState(20);

  const isTempGuest = activeProfile.role === "guest" && !guestSaveConsent;

  useEffect(() => {
    if (isTempGuest) {
      setProjects([]);
      return;
    }
    void listProjects(activeProfile.id).then(setProjects);
  }, [activeProfile.id, isTempGuest, dataRevision]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isTempGuest) return;
    const now = Date.now();
    await saveProject({
      id: createId("proj"),
      userId: activeProfile.id,
      name: name.trim(),
      description: "",
      status: progress >= 100 ? "completed" : "active",
      progress,
      currentStage: stage.trim() || "शुरुआती चरण",
      nextStep: nextStep.trim(),
      createdAt: now,
      updatedAt: now,
    });
    setName("");
    setStage("");
    setNextStep("");
    setProgress(20);
    setShowForm(false);
    onDataChanged();
  };

  if (isTempGuest) {
    return (
      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-6 text-center text-xs text-purple-200/70">
        प्रोजेक्ट्स सहेजने के लिए अपनी प्रोफ़ाइल चुनें। गेस्ट मोड अस्थायी है।
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-purple-200/70">
          जोया आपके प्रोजेक्ट्स की प्रगति याद रखती है ताकि बातचीत वहीं से आगे बढ़े।
        </p>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-medium text-white shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          नया प्रोजेक्ट
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-white/[0.04] border border-white/[0.1] p-4 space-y-3"
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="प्रोजेक्ट का नाम (जैसे: ZOYA AI ऐप)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-fuchsia-400"
          />
          <input
            type="text"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            placeholder="वर्तमान चरण (जैसे: वॉइस फीचर तैयार)"
            className="w-full px-3.5 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white focus:outline-none"
          />
          <input
            type="text"
            value={nextStep}
            onChange={(e) => setNextStep(e.target.value)}
            placeholder="अगला कदम (जैसे: मेमोरी टेस्टिंग)"
            className="w-full px-3.5 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white focus:outline-none"
          />
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-purple-200/70">
              <span>प्रगति</span>
              <span className="tabular-nums">{progress}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="w-full accent-fuchsia-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 text-xs text-purple-200/70 cursor-pointer"
            >
              रद्द करें
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-fuchsia-600 text-xs font-semibold text-white cursor-pointer"
            >
              सहेजें
            </button>
          </div>
        </form>
      )}

      {projects.length === 0 ? (
        <p className="text-center text-xs text-purple-200/50 py-8">
          अभी कोई प्रोजेक्ट नहीं जोड़ा गया है।
        </p>
      ) : (
        <div className="space-y-3">
          {projects.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl bg-white/[0.04] border border-white/[0.09] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{p.name}</p>
                  <p className="text-xs text-purple-200/60 mt-0.5">
                    चरण: {p.currentStage || "जारी"}
                    {p.nextStep ? ` · अगला: ${p.nextStep}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteProject(p.id).then(onDataChanged)}
                  className="p-1.5 text-purple-200/45 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={p.progress}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    void saveProject({
                      ...p,
                      progress: nextVal,
                      status: nextVal >= 100 ? "completed" : "active",
                    }).then(onDataChanged);
                  }}
                  className="flex-1 accent-pink-500 cursor-pointer"
                />
                <span className="text-xs font-medium text-amber-200 tabular-nums w-10 text-right">
                  {p.progress}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== 11. PRIVACY CENTER ==================== */

interface PrivacyCenterPanelProps {
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  dataRevision?: number;
  onUpdateActiveProfile: (profile: UserProfile) => void;
  onProfilesChanged: () => Promise<void>;
  onDataChanged: () => void;
  onOpenCamera?: () => void;
  onReEnrollFace?: (face: FaceProfile) => void;
}

export function PrivacyCenterPanel({
  activeProfile,
  guestSaveConsent,
  dataRevision = 0,
  onUpdateActiveProfile,
  onProfilesChanged,
  onDataChanged,
  onOpenCamera,
  onReEnrollFace,
}: PrivacyCenterPanelProps) {
  const [newPin, setNewPin] = useState("");
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const isGuest = activeProfile.role === "guest";

  const updatePref = async (patch: Partial<UserProfile>) => {
    const updated = { ...activeProfile, ...patch };
    onUpdateActiveProfile(updated);
    if (!isGuest) {
      await saveProfile(updated);
      await onProfilesChanged();
    }
  };

  const handleSetPin = async () => {
    if (isGuest || newPin.trim().length < 4) {
      setPinMsg("PIN कम से कम 4 अंकों का होना चाहिए।");
      return;
    }
    const { salt, hash } = await hashPin(newPin.trim());
    await updatePref({ pinSalt: salt, pinHash: hash });
    setNewPin("");
    setPinMsg("प्रोफ़ाइल PIN लॉक अपडेट हो गया।");
    window.setTimeout(() => setPinMsg(null), 3000);
  };

  const handleExportAll = async () => {
    const file = await buildHistoryExport(activeProfile.id, activeProfile.displayName, "json");
    const blob = new Blob([file.content], { type: file.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleWipeAll = async () => {
    await clearAllMemoriesForUser(activeProfile.id);
    await clearAllConversationsForUser(activeProfile.id);
    await clearAllFaceProfilesForUser(activeProfile.id);
    setConfirmWipe(false);
    onDataChanged();
  };

  const handleWipeFacesOnly = async () => {
    await clearAllFaceProfilesForUser(activeProfile.id);
    onDataChanged();
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-emerald-500/[0.08] border border-emerald-400/25 p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
        <div className="text-xs text-emerald-50/90 leading-relaxed space-y-1">
          <p className="font-semibold">सुरक्षा व गोपनीयता गारंटी</p>
          <p className="text-emerald-100/75">
            पासवर्ड, OTP, टोकन और भुगतान विवरण कभी सेव नहीं होते। कैमरा कभी बिना अनुमति चालू नहीं
            होता और गेस्ट डेटा हमेशा ओनर की निजी मेमोरी से अलग रहता है।
          </p>
        </div>
      </div>

      {/* Dedicated Face & Voice Privacy Dashboard (Register, Edit, Delete, Pause, History, Permissions, Export) */}
      <BiometricPrivacyDashboard
        activeProfile={activeProfile}
        guestSaveConsent={guestSaveConsent}
        dataRevision={dataRevision}
        onUpdateActiveProfile={onUpdateActiveProfile}
        onProfilesChanged={onProfilesChanged}
        onDataChanged={onDataChanged}
        onOpenCamera={onOpenCamera}
        onReEnrollFace={onReEnrollFace}
      />

      {/* Pause/Resume Auto Memory */}
      {!isGuest && (
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08]">
          <div>
            <p className="text-sm text-white">ऑटोमैटिक मेमोरी</p>
            <p className="text-xs text-purple-200/55">
              {activeProfile.memoryPaused ? "अभी रुकी हुई है" : "बैकग्राउंड में सक्रिय"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void updatePref({ memoryPaused: !activeProfile.memoryPaused })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs text-white cursor-pointer"
          >
            {activeProfile.memoryPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {activeProfile.memoryPaused ? "चालू करें" : "रोकें"}
          </button>
        </div>
      )}

      {/* Toggles */}
      <div className="space-y-2.5">
        {[
          {
            key: "autoSaveConversations" as const,
            title: "पूरी बातचीत अपने आप सहेजें",
            desc: "बात करते ही हर संदेश सुरक्षित हो जाता है।",
          },
          {
            key: "saveTranscriptions" as const,
            title: "टेक्स्ट ट्रांसक्रिप्शन सहेजें",
            desc: "पुरानी बातचीत खोजने और आगे बढ़ाने के लिए आवश्यक।",
          },
          {
            key: "autoExtractMemories" as const,
            title: "उपयोगी यादें स्वतः पहचानें",
            desc: "लक्ष्य, पढ़ाई, प्रोजेक्ट और पसंद को बिना बार-बार पूछे सहेजें।",
          },
          {
            key: "allowAudioStorage" as const,
            title: "कच्ची आवाज़ रिकॉर्डिंग सहेजें (डिफ़ॉल्ट बंद)",
            desc: "सामान्यतः केवल टेक्स्ट सहेजा जाता है, ऑडियो नहीं।",
          },
        ].map((opt) => (
          <label
            key={opt.key}
            className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.07] cursor-pointer"
          >
            <div>
              <p className="text-sm text-white">{opt.title}</p>
              <p className="text-xs text-purple-200/55 mt-0.5">{opt.desc}</p>
            </div>
            <input
              type="checkbox"
              disabled={isGuest}
              checked={Boolean(activeProfile[opt.key])}
              onChange={(e) => void updatePref({ [opt.key]: e.target.checked })}
              className="mt-1 accent-fuchsia-500 w-4 h-4 shrink-0"
            />
          </label>
        ))}
      </div>

      {/* PIN Lock */}
      {!isGuest && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-100">
            <Lock className="w-3.5 h-3.5" />
            <span>प्रोफ़ाइल PIN लॉक</span>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="नया PIN (4+ अंक)"
              className="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white focus:outline-none focus:border-fuchsia-400"
            />
            <button
              type="button"
              onClick={() => void handleSetPin()}
              className="px-3.5 py-2 rounded-xl bg-fuchsia-600 text-xs font-medium text-white cursor-pointer"
            >
              लॉक लगाएं
            </button>
            {activeProfile.pinHash && (
              <button
                type="button"
                onClick={() => void updatePref({ pinSalt: undefined, pinHash: undefined })}
                className="px-3 py-2 rounded-xl bg-white/[0.08] text-xs text-purple-100 cursor-pointer"
              >
                हटाएं
              </button>
            )}
          </div>
          {pinMsg && <p className="text-xs text-emerald-300">{pinMsg}</p>}
        </div>
      )}

      {/* Export & Wipe */}
      {!isGuest || guestSaveConsent ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={() => void handleExportAll()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            सारा डेटा डाउनलोड (JSON)
          </button>

          <button
            type="button"
            onClick={() => void handleWipeFacesOnly()}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-400/25 bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-200 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            सभी फेस प्रोफ़ाइल मिटाएं
          </button>

          {confirmWipe ? (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => void handleWipeAll()}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
              >
                पक्का मिटाएं
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="text-purple-200/70 hover:text-white cursor-pointer"
              >
                रद्द
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="inline-flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              सभी यादें व इतिहास मिटाएं
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
