import { useEffect, useState } from "react";
import {
  Check,
  Edit3,
  Lock,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  clearAllFaceProfilesForUser,
  deleteFaceProfile,
  listFaceProfiles,
  saveFaceProfile,
  saveProfile,
} from "../services/memoryStore";
import { FACE_SPOOF_LIMITATION_NOTE } from "../services/faceRecognition";
import type { FaceProfile, FaceRelationship, UserProfile } from "../types/zoya";

const RELATIONSHIP_LABELS: Record<FaceRelationship, string> = {
  owner: "मुख्य ओनर (Owner)",
  friend: "दोस्त (Friend)",
  family: "परिवार (Family)",
  colleague: "सहयोगी (Colleague)",
  other: "परिचित (Other)",
};

interface VisualMemoryTabProps {
  activeProfile: UserProfile;
  dataRevision: number;
  onDataChanged: () => void;
  onOpenCamera?: () => void;
  onUpdateActiveProfile?: (profile: UserProfile) => void;
  onProfilesChanged?: () => Promise<void>;
  onReEnrollFace?: (face: FaceProfile) => void;
}

export function VisualMemoryTab({
  activeProfile,
  dataRevision,
  onDataChanged,
  onOpenCamera,
  onUpdateActiveProfile,
  onProfilesChanged,
  onReEnrollFace,
}: VisualMemoryTabProps) {
  const [faces, setFaces] = useState<FaceProfile[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRel, setEditRel] = useState<FaceRelationship>("friend");
  const [editNotes, setEditNotes] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listFaceProfiles(activeProfile.id).then((list) => {
      if (!cancelled) setFaces(list);
    });
    return () => {
      cancelled = true;
    };
  }, [activeProfile.id, dataRevision]);

  const recognitionPaused = Boolean(activeProfile.faceRecognitionPaused);

  const handleToggleRecognition = async () => {
    const updated: UserProfile = {
      ...activeProfile,
      faceRecognitionPaused: !recognitionPaused,
    };
    onUpdateActiveProfile?.(updated);
    if (activeProfile.role !== "guest") {
      await saveProfile(updated);
      await onProfilesChanged?.();
    }
  };

  const startEdit = (face: FaceProfile) => {
    setEditingId(face.id);
    setEditName(face.personName);
    setEditRel(face.relationship);
    setEditNotes(face.notes || "");
    setError(null);
  };

  const handleSaveEdit = async (face: FaceProfile) => {
    if (!editName.trim()) {
      setError("नाम खाली नहीं छोड़ा जा सकता।");
      return;
    }
    setError(null);
    try {
      await saveFaceProfile({
        ...face,
        personName: editName.trim(),
        relationship: editRel,
        isOwner: editRel === "owner",
        notes: editNotes.trim() || undefined,
      });
      setEditingId(null);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "प्रोफ़ाइल अपडेट नहीं हो सका।");
    }
  };

  const handleDelete = async (id: string) => {
    await deleteFaceProfile(id);
    onDataChanged();
  };

  const handleClearAll = async () => {
    await clearAllFaceProfilesForUser(activeProfile.id);
    setConfirmClearAll(false);
    onDataChanged();
  };

  return (
    <div className="space-y-4">
      {/* Pause / Resume Face Recognition Switch */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/[0.09] px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white">
            {recognitionPaused ? "फेस पहचान रुकी हुई है (Paused)" : "फेस पहचान सक्रिय है"}
          </p>
          <p className="text-[11px] text-purple-200/60 mt-0.5 leading-snug">
            {recognitionPaused
              ? "कैमरा खुलने पर भी किसी चेहरे का मिलान नहीं किया जाएगा।"
              : "केवल अनुमति से रजिस्टर्ड चेहरों को आपके डिवाइस पर ही पहचाना जाएगा।"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleToggleRecognition()}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            recognitionPaused
              ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30"
              : "bg-amber-500/20 text-amber-200 border border-amber-400/35 hover:bg-amber-500/30"
          }`}
        >
          {recognitionPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          <span>{recognitionPaused ? "चालू करें" : "रोकें"}</span>
        </button>
      </div>

      {onOpenCamera && (
        <button
          type="button"
          onClick={onOpenCamera}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-pink-400/35 bg-pink-500/15 hover:bg-pink-500/25 py-2.5 text-xs font-medium text-pink-100 cursor-pointer transition-colors"
        >
          <UserCheck className="w-4 h-4" />
          नया व्यक्ति जोड़ें · कैमरा खोलें (सहमति से)
        </button>
      )}

      {error && <p className="text-xs text-rose-300">{error}</p>}

      {faces.length === 0 ? (
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-8 text-center space-y-2">
          <Users className="w-8 h-8 text-purple-300/60 mx-auto" />
          <p className="text-sm font-medium text-white">अभी कोई फेस प्रोफ़ाइल सेव नहीं है</p>
          <p className="text-xs text-purple-200/60 leading-relaxed max-w-xs mx-auto">
            कैमरा टैब से अपना चेहरा (Chhotu Tiwari) या किसी दोस्त का चेहरा उनकी अनुमति से जोड़ें, या बात करते समय कहें: “जोया, इनका नाम सोभित है।”
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {faces.map((face) => (
            <div
              key={face.id}
              className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3.5 space-y-2.5"
            >
              {editingId === face.id ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="नाम"
                      className="px-3 py-2 rounded-xl bg-black/40 border border-fuchsia-400/40 text-sm text-white focus:outline-none"
                    />
                    <select
                      value={editRel}
                      onChange={(e) => setEditRel(e.target.value as FaceRelationship)}
                      className="px-3 py-2 rounded-xl bg-[#160d29] border border-white/[0.1] text-xs text-white focus:outline-none"
                    >
                      {(Object.keys(RELATIONSHIP_LABELS) as FaceRelationship[]).map((r) => (
                        <option key={r} value={r}>
                          {RELATIONSHIP_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="नोट (जैसे: बचपन का दोस्त, कॉलेज मित्र)"
                    className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-purple-200/70 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      रद्द
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveEdit(face)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-medium text-white cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      सहेजें
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-gradient-to-br from-pink-500/30 to-violet-700/40 border border-white/10 shrink-0 flex items-center justify-center">
                      {face.thumbnailDataUrl ? (
                        <img
                          src={face.thumbnailDataUrl}
                          alt={face.personName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-white">
                          {face.personName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-white truncate">{face.personName}</p>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.08] text-amber-200">
                          {face.isOwner ? "मालिक" : RELATIONSHIP_LABELS[face.relationship].split(" ")[0]}
                        </span>
                      </div>
                      {face.notes && (
                        <p className="text-xs text-purple-200/70 mt-0.5">{face.notes}</p>
                      )}
                      <p className="text-[11px] text-purple-200/45 mt-1 tabular-nums">
                        सैंपल: {face.sampleCount} · सहमति प्राप्त{" "}
                        {face.lastSeenAt
                          ? `· आखिरी पहचान ${new Date(face.lastSeenAt).toLocaleDateString("hi-IN")}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(face)}
                        aria-label="नाम व विवरण सुधारें"
                        className="p-2 text-purple-200/55 hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(face.id)}
                        aria-label="प्रोफ़ाइल मिटाएं"
                        className="p-2 text-purple-200/55 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {onReEnrollFace && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onReEnrollFace(face)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 cursor-pointer transition-colors"
                      >
                        <RefreshCw className="w-3 h-3" />
                        दोबारा रजिस्टर (Re-enroll)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {faces.length > 0 && (
        <div className="flex justify-end pt-1">
          {confirmClearAll ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-rose-200">सभी {faces.length} फेस प्रोफ़ाइल मिटा दें?</span>
              <button
                type="button"
                onClick={() => void handleClearAll()}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
              >
                हाँ, मिटाएं
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="px-2.5 py-1.5 text-purple-200/70 hover:text-white cursor-pointer"
              >
                रद्द
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="text-xs text-rose-300/80 hover:text-rose-200 cursor-pointer"
            >
              सभी फेस प्रोफ़ाइल मिटाएं
            </button>
          )}
        </div>
      )}

      {/* Privacy Settings & Security Guarantees */}
      <div className="rounded-2xl bg-emerald-500/[0.06] border border-emerald-400/20 p-3.5 space-y-2 text-[11px] text-emerald-100/90 leading-relaxed">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          गोपनीयता व बायोमेट्रिक सुरक्षा नियम (Privacy Settings)
        </div>
        <ul className="list-disc pl-4 space-y-1 text-purple-100/80">
          <li>बिना स्पष्ट सहमति के किसी भी व्यक्ति का चेहरा सेव नहीं किया जाता।</li>
          <li>सारा फेस मिलान आपके डिवाइस पर ही होता है — कोई बायोमेट्रिक डेटा सर्वर या इंटरनेट पर नहीं भेजा जाता।</li>
          <li>अज्ञात व्यक्तियों को इंटरनेट या बाहरी डेटाबेस में कभी नहीं खोजा जाता।</li>
          <li>फेस प्रोफ़ाइल हर यूज़र अकाउंट (<span className="text-white">{activeProfile.displayName}</span>) के लिए अलग और सुरक्षित रहते हैं।</li>
          <li>आप किसी भी समय प्रोफ़ाइल बदल, दोबारा रजिस्टर या मिटा सकते हैं।</li>
        </ul>
        <div className="flex items-start gap-2 pt-1.5 border-t border-emerald-400/15 text-amber-100/90">
          <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
          <p>{FACE_SPOOF_LIMITATION_NOTE}</p>
        </div>
      </div>
    </div>
  );
}
