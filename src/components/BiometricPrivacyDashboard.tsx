import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Download,
  Edit3,
  History,
  Lock,
  Mic,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  clearAllFaceProfilesForUser,
  clearAllVoiceProfilesForUser,
  clearRecognitionHistory,
  createId,
  deleteFaceProfile,
  deleteVoiceProfile,
  exportUserDataBundle,
  listFaceProfiles,
  listRecognitionHistory,
  listVoiceProfiles,
  saveFaceProfile,
  saveProfile,
  saveVoiceProfile,
} from "../services/memoryStore";
import {
  extractVoiceEmbedding,
  SPEAKER_MIN_VOICED_ENROLL_SEC,
  VOICE_SPOOF_LIMITATION_NOTE,
} from "../services/speakerRecognition";
import { FACE_SPOOF_LIMITATION_NOTE } from "../services/faceRecognition";
import type {
  FaceProfile,
  FaceRelationship,
  RecognitionHistoryEntry,
  UserProfile,
  VoiceProfile,
} from "../types/zoya";

const REL_LABELS: Record<FaceRelationship, string> = {
  owner: "मुख्य ओनर (Owner)",
  friend: "दोस्त (Friend)",
  family: "परिवार (Family)",
  colleague: "सहयोगी (Colleague)",
  other: "परिचित (Other)",
};

interface BiometricPrivacyDashboardProps {
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  dataRevision: number;
  onUpdateActiveProfile: (profile: UserProfile) => void;
  onProfilesChanged: () => Promise<void>;
  onDataChanged: () => void;
  onOpenCamera?: () => void;
  onReEnrollFace?: (face: FaceProfile) => void;
}

export function BiometricPrivacyDashboard({
  activeProfile,
  guestSaveConsent,
  dataRevision,
  onUpdateActiveProfile,
  onProfilesChanged,
  onDataChanged,
  onOpenCamera,
  onReEnrollFace,
}: BiometricPrivacyDashboardProps) {
  const isGuest = activeProfile.role === "guest";
  const isTempGuest = isGuest && !guestSaveConsent;

  const [faces, setFaces] = useState<FaceProfile[]>([]);
  const [voices, setVoices] = useState<VoiceProfile[]>([]);
  const [recHistory, setRecHistory] = useState<RecognitionHistoryEntry[]>([]);
  const [perms, setPerms] = useState<{ mic: string; cam: string; notif: string }>({
    mic: "unknown",
    cam: "unknown",
    notif: typeof Notification !== "undefined" ? Notification.permission : "unsupported",
  });

  // Real microphone voice enrollment state
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollTarget, setEnrollTarget] = useState<VoiceProfile | null>(null);
  const [enrollName, setEnrollName] = useState("");
  const [enrollRel, setEnrollRel] = useState<FaceRelationship>("owner");
  const [enrollNotes, setEnrollNotes] = useState("");
  const [enrollConsent, setEnrollConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recLevel, setRecLevel] = useState(0);
  const [recSeconds, setRecSeconds] = useState(0);
  const [capturedSample, setCapturedSample] = useState<{
    embedding: number[];
    meanF0Hz: number;
    voicedSeconds: number;
  } | null>(null);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Edit profile state (works for both Face & Voice profiles)
  const [editVoiceId, setEditVoiceId] = useState<string | null>(null);
  const [editFaceId, setEditFaceId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRel, setEditRel] = useState<FaceRelationship>("friend");
  const [editNotes, setEditNotes] = useState("");

  // Active recording refs
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const procRef = useRef<ScriptProcessorNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isTempGuest) {
      setFaces([]);
      setVoices([]);
      setRecHistory([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      listFaceProfiles(activeProfile.id),
      listVoiceProfiles(activeProfile.id),
      listRecognitionHistory(activeProfile.id),
    ]).then(([f, v, h]) => {
      if (cancelled) return;
      setFaces(f);
      setVoices(v);
      setRecHistory(h);
    });
    return () => {
      cancelled = true;
    };
  }, [activeProfile.id, isTempGuest, dataRevision]);

  useEffect(() => {
    const readPerms = async () => {
      let mic = "unknown";
      let cam = "unknown";
      if (navigator.permissions?.query) {
        try {
          mic = (await navigator.permissions.query({ name: "microphone" as PermissionName })).state;
        } catch {
          mic = "unknown";
        }
        try {
          cam = (await navigator.permissions.query({ name: "camera" as PermissionName })).state;
        } catch {
          cam = "unknown";
        }
      }
      setPerms({
        mic,
        cam,
        notif: typeof Notification !== "undefined" ? Notification.permission : "unsupported",
      });
    };
    void readPerms();
  }, []);

  const stopRecordingHardware = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (procRef.current) {
      procRef.current.onaudioprocess = null;
      try {
        procRef.current.disconnect();
      } catch {
        // ignore
      }
      procRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    setRecording(false);
    setRecLevel(0);
  };

  useEffect(() => {
    return () => stopRecordingHardware();
  }, []);

  const updatePref = async (patch: Partial<UserProfile>) => {
    const updated = { ...activeProfile, ...patch };
    onUpdateActiveProfile(updated);
    if (!isGuest) {
      await saveProfile(updated);
      await onProfilesChanged();
    }
  };

  const openVoiceEnroll = (isOwnerMode: boolean, target: VoiceProfile | null = null) => {
    stopRecordingHardware();
    setEnrollTarget(target);
    setEnrollName(target ? target.personName : isOwnerMode ? "Chhotu Tiwari" : "");
    setEnrollRel(target ? target.relationship : isOwnerMode ? "owner" : "friend");
    setEnrollNotes(
      target ? target.notes || "" : isOwnerMode ? "ZOYA AI के क्रिएटर और मुख्य ओनर" : "",
    );
    setEnrollConsent(false);
    setCapturedSample(null);
    setEnrollError(null);
    setStatusMsg(null);
    setRecSeconds(0);
    setEnrollOpen(true);
  };

  const startVoiceSampleCapture = async () => {
    if (!enrollConsent) {
      setEnrollError("कृपया पहले स्पष्ट सहमति बॉक्स पर टिक करें।");
      return;
    }
    setEnrollError(null);
    setCapturedSample(null);
    chunksRef.current = [];

    if (!navigator.mediaDevices?.getUserMedia) {
      setEnrollError("इस डिवाइस या ब्राउज़र पर माइक्रोफ़ोन उपलब्ध नहीं है।");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      ctxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume().catch(() => {});

      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      procRef.current = proc;

      const sink = ctx.createGain();
      sink.gain.value = 0;

      const startedAt = Date.now();
      proc.onaudioprocess = (ev) => {
        const ch = ev.inputBuffer.getChannelData(0);
        chunksRef.current.push(ch.slice());
        let sum = 0;
        for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
        setRecLevel(Math.min(1, Math.sqrt(sum / Math.max(1, ch.length)) * 3.8));
      };

      src.connect(proc);
      proc.connect(sink);
      sink.connect(ctx.destination);
      setRecording(true);
      setRecSeconds(0);

      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setRecSeconds(elapsed);
        if (elapsed >= 4) {
          finishVoiceSampleCapture(ctx.sampleRate);
        }
      }, 250);
    } catch (err) {
      setEnrollError(
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "माइक्रोफ़ोन अनुमति अस्वीकार की गई। कृपया सेटिंग्स में अनुमति दें।"
          : "माइक्रोफ़ोन शुरू नहीं हो सका।",
      );
      stopRecordingHardware();
    }
  };

  const finishVoiceSampleCapture = (sampleRate = 16000) => {
    const rate = ctxRef.current?.sampleRate || sampleRate;
    const chunks = chunksRef.current;
    stopRecordingHardware();

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    const extracted = extractVoiceEmbedding(merged, rate, SPEAKER_MIN_VOICED_ENROLL_SEC);
    if (!extracted.ok) {
      setEnrollError(
        `${extracted.messageHi || "आवाज़ साफ नहीं मिली।"} (प्राप्त स्पष्ट आवाज़: ${extracted.voicedSeconds.toFixed(1)}s — कम से कम ${SPEAKER_MIN_VOICED_ENROLL_SEC}s चाहिए)।`,
      );
      return;
    }

    setCapturedSample({
      embedding: extracted.embedding,
      meanF0Hz: extracted.meanF0Hz,
      voicedSeconds: extracted.voicedSeconds,
    });
    setStatusMsg(
      `साफ वॉइस सैंपल मिल गया (${extracted.voicedSeconds.toFixed(1)}s, औसत पिच ~${Math.round(extracted.meanF0Hz)} Hz)। अब "सहमति से सेव करें" दबाएं।`,
    );
  };

  const handleSaveVoiceProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollConsent) {
      setEnrollError("कृपया स्पष्ट सहमति बॉक्स पर टिक करें।");
      return;
    }
    if (!enrollName.trim()) {
      setEnrollError("कृपया व्यक्ति का नाम लिखें।");
      return;
    }
    if (!capturedSample) {
      setEnrollError("पहले 3–4 सेकंड का वॉइस सैंपल रिकॉर्ड करें।");
      return;
    }

    const now = Date.now();
    try {
      if (enrollTarget) {
        await saveVoiceProfile({
          ...enrollTarget,
          personName: enrollName.trim(),
          relationship: enrollRel,
          isOwner: enrollRel === "owner",
          notes: enrollNotes.trim() || undefined,
          embeddings: [...enrollTarget.embeddings, capturedSample.embedding].slice(-5),
          meanF0Hz: capturedSample.meanF0Hz,
          consentGiven: true,
          consentTimestamp: now,
          lastSeenAt: now,
        });
        setStatusMsg(`"${enrollName.trim()}" का वॉइस प्रोफ़ाइल नई सहमति से अपडेट हो गया।`);
      } else {
        await saveVoiceProfile({
          id: createId("voice"),
          ownerUserId: activeProfile.id,
          personName: enrollName.trim(),
          relationship: enrollRel,
          isOwner: enrollRel === "owner",
          consentGiven: true,
          consentTimestamp: now,
          notes: enrollNotes.trim() || undefined,
          embeddings: [capturedSample.embedding],
          meanF0Hz: capturedSample.meanF0Hz,
          sampleCount: 1,
          lastSeenAt: now,
          createdAt: now,
          updatedAt: now,
        });
        setStatusMsg(
          `"${enrollName.trim()}" का वॉइस प्रोफ़ाइल केवल इस डिवाइस पर सुरक्षित सेव हो गया।`,
        );
      }
      setEnrollOpen(false);
      setEnrollTarget(null);
      setCapturedSample(null);
      onDataChanged();
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : "वॉइस प्रोफ़ाइल सेव नहीं हो सका।");
    }
  };

  const handleSaveEditVoice = async (v: VoiceProfile) => {
    if (!editName.trim()) return;
    await saveVoiceProfile({
      ...v,
      personName: editName.trim(),
      relationship: editRel,
      isOwner: editRel === "owner",
      notes: editNotes.trim() || undefined,
    });
    setEditVoiceId(null);
    onDataChanged();
  };

  const handleSaveEditFace = async (f: FaceProfile) => {
    if (!editName.trim()) return;
    await saveFaceProfile({
      ...f,
      personName: editName.trim(),
      relationship: editRel,
      isOwner: editRel === "owner",
      notes: editNotes.trim() || undefined,
    });
    setEditFaceId(null);
    onDataChanged();
  };

  const handleExportPersonalBundle = async () => {
    const bundle = await exportUserDataBundle(activeProfile.id);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `zoya-ai-personal-data-${activeProfile.role}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Recognition Pause Controls (Independent Face & Voice) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">फेस पहचान</p>
            <p className="text-[11px] text-purple-200/60">
              {activeProfile.faceRecognitionPaused ? "रुकी हुई (Paused)" : "सक्रिय (On-Device)"}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              void updatePref({ faceRecognitionPaused: !activeProfile.faceRecognitionPaused })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-medium text-white cursor-pointer shrink-0"
          >
            {activeProfile.faceRecognitionPaused ? (
              <Play className="w-3 h-3 text-emerald-300" />
            ) : (
              <Pause className="w-3 h-3 text-amber-300" />
            )}
            {activeProfile.faceRecognitionPaused ? "चालू" : "रोकें"}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">वॉइस पहचान</p>
            <p className="text-[11px] text-purple-200/60">
              {activeProfile.voiceRecognitionPaused ? "रुकी हुई (Paused)" : "सक्रिय (On-Device)"}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              void updatePref({ voiceRecognitionPaused: !activeProfile.voiceRecognitionPaused })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-medium text-white cursor-pointer shrink-0"
          >
            {activeProfile.voiceRecognitionPaused ? (
              <Play className="w-3 h-3 text-emerald-300" />
            ) : (
              <Pause className="w-3 h-3 text-amber-300" />
            )}
            {activeProfile.voiceRecognitionPaused ? "चालू" : "रोकें"}
          </button>
        </div>
      </div>

      {/* Quick Registration CTAs */}
      {!isTempGuest && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {onOpenCamera && (
            <button
              type="button"
              onClick={onOpenCamera}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-pink-400/35 bg-pink-500/15 hover:bg-pink-500/25 py-2.5 px-3 text-xs font-medium text-pink-100 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              चेहरा रजिस्टर करें
            </button>
          )}
          <button
            type="button"
            onClick={() => openVoiceEnroll(true)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 py-2.5 px-3 text-xs font-medium text-emerald-100 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" />
            मेरी आवाज़ (Chhotu)
          </button>
          <button
            type="button"
            onClick={() => openVoiceEnroll(false)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 py-2.5 px-3 text-xs font-medium text-sky-100 cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
            अन्य आवाज़ जोड़ें
          </button>
        </div>
      )}

      {/* Real Microphone Voice Enrollment Form */}
      {enrollOpen && (
        <form
          onSubmit={(e) => void handleSaveVoiceProfile(e)}
          className="rounded-2xl bg-[#160d29] border border-emerald-400/35 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-emerald-200">
              {enrollTarget
                ? `"${enrollTarget.personName}" की आवाज़ अपडेट करें`
                : enrollRel === "owner"
                  ? "Chhotu Tiwari का सुरक्षित वॉइस प्रोफ़ाइल"
                  : "नया वॉइस प्रोफ़ाइल (सहमति आवश्यक)"}
            </p>
            <button
              type="button"
              onClick={() => {
                stopRecordingHardware();
                setEnrollOpen(false);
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
              placeholder="व्यक्ति का नाम"
              className="px-3 py-2 rounded-xl bg-black/35 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            <select
              value={enrollRel}
              onChange={(e) => setEnrollRel(e.target.value as FaceRelationship)}
              className="px-3 py-2 rounded-xl bg-[#120920] border border-white/10 text-xs text-white focus:outline-none"
            >
              {(Object.keys(REL_LABELS) as FaceRelationship[]).map((r) => (
                <option key={r} value={r}>
                  {REL_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <input
            type="text"
            value={enrollNotes}
            onChange={(e) => setEnrollNotes(e.target.value)}
            placeholder="पहचान नोट (वैकल्पिक)"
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
              मैं स्पष्ट सहमति देता/देती हूँ कि इस व्यक्ति की आवाज़ का कॉम्पैक्ट गणितीय पैटर्न केवल इस डिवाइस के लोकल स्टोरेज में पहचान संकेत के लिए सेव किया जाए (कच्ची रिकॉर्डिंग नहीं)।
            </span>
          </label>

          {/* Real Mic Level & Capture Controls */}
          <div className="rounded-xl bg-black/30 border border-white/[0.08] p-3 space-y-2">
            <p className="text-[11px] text-purple-100/80">
              बोलें: <span className="text-amber-200">"नमस्ते जोया, मेरा नाम {enrollName || "..."} है और आज मैं तुमसे बात कर रहा हूँ।"</span> (शांत जगह पर 3–4 सेकंड)
            </p>
            <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-amber-300 transition-all duration-75"
                style={{ width: `${Math.round((recording ? recLevel : capturedSample ? 1 : 0) * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-purple-200/60 tabular-nums">
                {recording
                  ? `रिकॉर्डिंग चालू... ${recSeconds}/4 सेकंड`
                  : capturedSample
                    ? `तैयार (${capturedSample.voicedSeconds.toFixed(1)}s, ~${Math.round(capturedSample.meanF0Hz)} Hz)`
                    : "अभी रिकॉर्ड नहीं हुआ"}
              </span>
              {recording ? (
                <button
                  type="button"
                  onClick={() => finishVoiceSampleCapture()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-medium text-white cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  रोकें व जांचें
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!enrollConsent}
                  onClick={() => void startVoiceSampleCapture()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer disabled:opacity-45"
                >
                  <Mic className="w-3.5 h-3.5" />
                  आवाज़ रिकॉर्ड करें
                </button>
              )}
            </div>
          </div>

          {enrollError && <p className="text-xs text-rose-300">{enrollError}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                stopRecordingHardware();
                setEnrollOpen(false);
              }}
              className="px-3 py-1.5 text-xs text-purple-200/70 cursor-pointer"
            >
              रद्द
            </button>
            <button
              type="submit"
              disabled={!enrollConsent || !capturedSample}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-45"
            >
              सहमति से सेव करें
            </button>
          </div>
        </form>
      )}

      {statusMsg && (
        <p className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 text-xs text-emerald-100">
          {statusMsg}
        </p>
      )}

      {/* Registered Voice Profiles */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-white">
            रजिस्टर्ड वॉइस प्रोफ़ाइल ({voices.length})
          </h4>
          {voices.length > 0 && (
            <button
              type="button"
              onClick={() => void clearAllVoiceProfilesForUser(activeProfile.id).then(onDataChanged)}
              className="text-[11px] text-rose-300/80 hover:text-rose-200 cursor-pointer"
            >
              सभी वॉइस डेटा मिटाएं
            </button>
          )}
        </div>
        {voices.length === 0 ? (
          <p className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 text-xs text-purple-200/55">
            अभी कोई वॉइस प्रोफ़ाइल रजिस्टर्ड नहीं है।
          </p>
        ) : (
          <div className="space-y-2">
            {voices.map((v) => (
              <div
                key={v.id}
                className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 space-y-2"
              >
                {editVoiceId === v.id ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-fuchsia-400/40 text-xs text-white"
                      />
                      <select
                        value={editRel}
                        onChange={(e) => setEditRel(e.target.value as FaceRelationship)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#160d29] border border-white/10 text-xs text-white"
                      >
                        {(Object.keys(REL_LABELS) as FaceRelationship[]).map((r) => (
                          <option key={r} value={r}>
                            {REL_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="नोट"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditVoiceId(null)}
                        className="text-xs text-purple-200/70 cursor-pointer"
                      >
                        रद्द
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEditVoice(v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fuchsia-600 text-xs text-white cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        सहेजें
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {v.personName}{" "}
                        <span className="text-[10px] font-normal text-amber-200">
                          · {v.isOwner ? "मालिक" : REL_LABELS[v.relationship].split(" ")[0]}
                        </span>
                      </p>
                      <p className="text-[11px] text-purple-200/50 tabular-nums">
                        सैंपल: {v.sampleCount} · औसत पिच: ~{Math.round(v.meanF0Hz)} Hz
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openVoiceEnroll(v.isOwner, v)}
                        title="नया सैंपल जोड़ें"
                        className="p-1.5 text-sky-300/80 hover:text-sky-200 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditVoiceId(v.id);
                          setEditName(v.personName);
                          setEditRel(v.relationship);
                          setEditNotes(v.notes || "");
                        }}
                        className="p-1.5 text-purple-200/55 hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteVoiceProfile(v.id).then(onDataChanged)}
                        className="p-1.5 text-purple-200/55 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Registered Face Profiles */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-white">
            रजिस्टर्ड फेस प्रोफ़ाइल ({faces.length})
          </h4>
          {faces.length > 0 && (
            <button
              type="button"
              onClick={() => void clearAllFaceProfilesForUser(activeProfile.id).then(onDataChanged)}
              className="text-[11px] text-rose-300/80 hover:text-rose-200 cursor-pointer"
            >
              सभी फेस डेटा मिटाएं
            </button>
          )}
        </div>
        {faces.length === 0 ? (
          <p className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 text-xs text-purple-200/55">
            अभी कोई फेस प्रोफ़ाइल रजिस्टर्ड नहीं है।
          </p>
        ) : (
          <div className="space-y-2">
            {faces.map((f) => (
              <div
                key={f.id}
                className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3 space-y-2"
              >
                {editFaceId === f.id ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-fuchsia-400/40 text-xs text-white"
                      />
                      <select
                        value={editRel}
                        onChange={(e) => setEditRel(e.target.value as FaceRelationship)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#160d29] border border-white/10 text-xs text-white"
                      >
                        {(Object.keys(REL_LABELS) as FaceRelationship[]).map((r) => (
                          <option key={r} value={r}>
                            {REL_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="नोट"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditFaceId(null)}
                        className="text-xs text-purple-200/70 cursor-pointer"
                      >
                        रद्द
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEditFace(f)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fuchsia-600 text-xs text-white cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        सहेजें
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {f.personName}{" "}
                        <span className="text-[10px] font-normal text-amber-200">
                          · {f.isOwner ? "मालिक" : REL_LABELS[f.relationship].split(" ")[0]}
                        </span>
                      </p>
                      <p className="text-[11px] text-purple-200/50 tabular-nums">
                        सैंपल: {f.sampleCount} · सहमति प्राप्त
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onReEnrollFace && (
                        <button
                          type="button"
                          onClick={() => onReEnrollFace(f)}
                          title="दोबारा रजिस्टर करें"
                          className="p-1.5 text-sky-300/80 hover:text-sky-200 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditFaceId(f.id);
                          setEditName(f.personName);
                          setEditRel(f.relationship);
                          setEditNotes(f.notes || "");
                        }}
                        className="p-1.5 text-purple-200/55 hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteFaceProfile(f.id).then(onDataChanged)}
                        className="p-1.5 text-purple-200/55 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recognition History */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <History className="w-3.5 h-3.5 text-amber-300" />
            पहचान इतिहास (Recognition History)
          </div>
          {recHistory.length > 0 && (
            <button
              type="button"
              onClick={() => void clearRecognitionHistory(activeProfile.id).then(onDataChanged)}
              className="text-[11px] text-rose-300/80 hover:text-rose-200 cursor-pointer"
            >
              साफ़ करें
            </button>
          )}
        </div>
        {recHistory.length === 0 ? (
          <p className="text-[11px] text-purple-200/50">अभी कोई पहचान लॉग दर्ज नहीं है।</p>
        ) : (
          <div className="space-y-1.5 max-h-44 overflow-y-auto zoya-scroll pr-1">
            {recHistory.slice(0, 20).map((h) => (
              <div
                key={h.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-black/25 px-2.5 py-2 text-[11px]"
              >
                <div className="min-w-0">
                  <span className="font-medium text-amber-200 uppercase mr-1.5">
                    {h.modality}
                  </span>
                  <span className="text-purple-100/85">{h.detail}</span>
                </div>
                <span className="text-purple-200/45 tabular-nums shrink-0">
                  {new Date(h.timestamp).toLocaleTimeString("hi-IN", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Permission Settings Status */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 space-y-2 text-[11px]">
        <p className="text-xs font-semibold text-white">अनुमति स्थिति (Permission Settings)</p>
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center">
          <div className="rounded-lg bg-black/25 py-2 px-1.5 min-w-0">
            <p className="text-purple-200/55 truncate">माइक्रोफ़ोन</p>
            <p className="font-semibold text-white mt-0.5 capitalize truncate">{perms.mic}</p>
          </div>
          <div className="rounded-lg bg-black/25 py-2 px-1.5 min-w-0">
            <p className="text-purple-200/55 truncate">कैमरा</p>
            <p className="font-semibold text-white mt-0.5 capitalize truncate">{perms.cam}</p>
          </div>
          <div className="rounded-lg bg-black/25 py-2 px-1.5 min-w-0">
            <p className="text-purple-200/55 truncate">सूचनाएँ</p>
            <p className="font-semibold text-white mt-0.5 capitalize truncate">{perms.notif}</p>
          </div>
        </div>
      </div>

      {/* Account Privacy + Honest Biometric Limits */}
      <div className="rounded-2xl bg-emerald-500/[0.06] border border-emerald-400/20 p-3.5 space-y-2 text-[11px] text-purple-100/85 leading-relaxed">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          अकाउंट गोपनीयता व सुरक्षित उपयोग
        </div>
        <p>
          सक्रिय अकाउंट: <strong className="text-white">{activeProfile.displayName}</strong> — सभी Face/Voice टेम्प्लेट, यादें और लॉग पूरी तरह इसी अकाउंट के लिए अलग रहते हैं। कभी बिना अनुमति बैकग्राउंड रिकॉर्डिंग नहीं होती।
        </p>
        <div className="space-y-1.5 pt-1 border-t border-emerald-400/15 text-amber-100/90">
          <p className="flex items-start gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{VOICE_SPOOF_LIMITATION_NOTE}</span>
          </p>
          <p className="flex items-start gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{FACE_SPOOF_LIMITATION_NOTE}</span>
          </p>
        </div>
      </div>

      {/* Safe Export Personal Data */}
      {!isTempGuest && (
        <button
          type="button"
          onClick={() => void handleExportPersonalBundle()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] py-2.5 text-xs font-medium text-white cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          व्यक्तिगत डेटा एक्सपोर्ट करें (बिना रॉ बायोमेट्रिक वेक्टर के)
        </button>
      )}
    </div>
  );
}
