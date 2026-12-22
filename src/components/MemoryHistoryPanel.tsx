import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckSquare,
  Download,
  Edit3,
  History,
  MessageSquarePlus,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteConversationOnServer,
  deleteMemoryOnServer,
  syncMemoryToServer,
} from "../services/authClient";
import {
  addMemory,
  buildHistoryExport,
  clearAllMemoriesForUser,
  containsSensitiveSecret,
  createId,
  deleteConversation,
  deleteMemory,
  deleteReminder,
  listConversations,
  listMemories,
  listMessages,
  listReminders,
  saveMemory,
  saveProfile,
  saveReminder,
  seedOwnerMasterMemoriesIfNeeded,
} from "../services/memoryStore";
import {
  MEMORY_CATEGORY_META,
  type ConversationMessage,
  type ConversationRecord,
  type FaceProfile,
  type MemoryCategory,
  type MemoryItem,
  type PendingMemorySuggestion,
  type ReminderItem,
  type UserProfile,
} from "../types/zoya";
import { VisualMemoryTab } from "./VisualMemoryTab";

interface MemoryHistoryPanelProps {
  activeProfile: UserProfile;
  guestSaveConsent: boolean;
  dataRevision: number;
  lastSavedAt: number | null;
  pendingMemories: PendingMemorySuggestion[];
  onApproveSuggestion: (s: PendingMemorySuggestion) => Promise<void>;
  onDismissSuggestion: (id: string) => void;
  onContinueConversation: (conv: ConversationRecord) => Promise<void>;
  onUpdateActiveProfile: (profile: UserProfile) => void;
  onProfilesChanged: () => Promise<void>;
  onDataChanged: () => void;
  onOpenCamera?: () => void;
  onReEnrollFace?: (face: FaceProfile) => void;
}

export function MemoryHistoryPanel({
  activeProfile,
  guestSaveConsent,
  dataRevision,
  lastSavedAt,
  pendingMemories,
  onApproveSuggestion,
  onDismissSuggestion,
  onContinueConversation,
  onUpdateActiveProfile,
  onProfilesChanged,
  onDataChanged,
  onOpenCamera,
  onReEnrollFace,
}: MemoryHistoryPanelProps) {
  const [subTab, setSubTab] = useState<"memories" | "faces" | "history" | "tasks">("memories");
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);

  const [memoryQuery, setMemoryQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [newMemContent, setNewMemContent] = useState("");
  const [newMemCategory, setNewMemCategory] = useState<MemoryCategory>("user_profile");
  const [memError, setMemError] = useState<string | null>(null);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [historyQuery, setHistoryQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [selectedConv, setSelectedConv] = useState<ConversationRecord | null>(null);
  const [selectedMessages, setSelectedMessages] = useState<ConversationMessage[]>([]);

  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskWhen, setNewTaskWhen] = useState("");
  const [newTaskType, setNewTaskType] = useState<"reminder" | "note" | "task">("reminder");

  const isTempGuest = activeProfile.role === "guest" && !guestSaveConsent;

  useEffect(() => {
    if (isTempGuest) {
      setMemories([]);
      setConversations([]);
      setReminders([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      listMemories(activeProfile.id),
      listConversations(activeProfile.id),
      listReminders(activeProfile.id),
    ]).then(([mems, convs, rems]) => {
      if (cancelled) return;
      setMemories(mems);
      setConversations(convs);
      setReminders(rems);
    });
    return () => {
      cancelled = true;
    };
  }, [activeProfile.id, isTempGuest, dataRevision]);

  const [masterSeedNotice, setMasterSeedNotice] = useState<string | null>(null);
  const isOwner = activeProfile.role === "owner";

  const availableCategories = useMemo(
    () => MEMORY_CATEGORY_META.filter((c) => isOwner || !c.ownerPrivate),
    [isOwner],
  );

  const categoryLabel = (cat: MemoryCategory) =>
    MEMORY_CATEGORY_META.find((c) => c.value === cat)?.label || cat;

  const filteredMemories = useMemo(() => {
    const q = memoryQuery.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== "all" && m.category !== categoryFilter) return false;
      if (q && !`${m.category} ${categoryLabel(m.category)} ${m.content}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [memories, memoryQuery, categoryFilter]);

  const filteredConversations = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (dateFilter && c.dateKey !== dateFilter) return false;
      if (q && !`${c.title} ${c.summary} ${c.dateKey}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [conversations, historyQuery, dateFilter]);

  const handleTogglePauseMemory = async () => {
    if (isTempGuest) return;
    const updated = { ...activeProfile, memoryPaused: !activeProfile.memoryPaused };
    onUpdateActiveProfile(updated);
    if (activeProfile.role !== "guest") {
      await saveProfile(updated);
      await onProfilesChanged();
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemError(null);
    if (!newMemContent.trim() || isTempGuest) return;
    if (containsSensitiveSecret(newMemContent)) {
      setMemError("सुरक्षा कारणों से पासवर्ड, OTP, टोकन या भुगतान जानकारी मेमोरी में सेव नहीं की जाती।");
      return;
    }
    const saved = await addMemory({
      userId: activeProfile.id,
      category: newMemCategory,
      content: newMemContent,
      approved: true,
      source: "manual",
    });
    if (saved) void syncMemoryToServer(saved);
    setNewMemContent("");
    onDataChanged();
  };

  const handleSaveEditMemory = async (item: MemoryItem) => {
    if (!editingMemText.trim()) return;
    setMemError(null);
    try {
      const saved = await saveMemory({ ...item, content: editingMemText.trim() });
      void syncMemoryToServer(saved);
      setEditingMemId(null);
      onDataChanged();
    } catch (err) {
      setMemError(err instanceof Error ? err.message : "मेमोरी अपडेट नहीं हो सकी।");
    }
  };

  const handleDeleteMemory = async (id: string) => {
    await deleteMemory(id);
    void deleteMemoryOnServer(id);
    onDataChanged();
  };

  const handleClearAllMemories = async () => {
    const ids = memories.map((m) => m.id);
    await clearAllMemoriesForUser(activeProfile.id);
    ids.forEach((id) => void deleteMemoryOnServer(id));
    setConfirmClearAll(false);
    onDataChanged();
  };

  const openConversation = async (conv: ConversationRecord) => {
    setSelectedConv(conv);
    const msgs = await listMessages(conv.id);
    setSelectedMessages(msgs);
  };

  const handleDeleteConversation = async (id: string) => {
    await deleteConversation(id);
    void deleteConversationOnServer(id);
    if (selectedConv?.id === id) {
      setSelectedConv(null);
      setSelectedMessages([]);
    }
    onDataChanged();
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || isTempGuest) return;
    const now = Date.now();
    await saveReminder({
      id: createId("rem"),
      userId: activeProfile.id,
      type: newTaskType,
      title: newTaskTitle.trim(),
      whenText: newTaskWhen.trim() || undefined,
      done: false,
      createdAt: now,
      updatedAt: now,
    });
    setNewTaskTitle("");
    setNewTaskWhen("");
    onDataChanged();
  };

  const handleExport = async (format: "json" | "markdown") => {
    const file = await buildHistoryExport(activeProfile.id, activeProfile.displayName, format);
    const blob = new Blob([file.content], { type: file.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isTempGuest) {
    return (
      <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-6 text-center space-y-2">
        <History className="w-8 h-8 text-purple-300/70 mx-auto" />
        <h3 className="font-display text-lg font-medium text-white">अस्थायी गेस्ट मोड</h3>
        <p className="text-xs text-purple-200/70 leading-relaxed max-w-xs mx-auto">
          गेस्ट बातचीत अस्थायी है और मुख्य ओनर की मेमोरी से बिल्कुल अलग रहती है। यादें सहेजने के
          लिए अपनी अलग प्रोफ़ाइल चुनें या प्रोफ़ाइल टैब में सहमति दें।
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Auto-Memory Pause / Resume Banner */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/[0.09] px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white">
            {activeProfile.memoryPaused ? "ऑटो-मेमोरी रुकी हुई है" : "ऑटो-मेमोरी सक्रिय है"}
          </p>
          <p className="text-[11px] text-purple-200/60 mt-0.5">
            {activeProfile.memoryPaused
              ? "नई बातचीत से कोई नई याद अपने आप नहीं जुड़ेगी।"
              : "ज़रूरी बातें अपने आप बैकग्राउंड में सहेजी जाती हैं।"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleTogglePauseMemory()}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeProfile.memoryPaused
              ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30"
              : "bg-amber-500/20 text-amber-200 border border-amber-400/35 hover:bg-amber-500/30"
          }`}
        >
          {activeProfile.memoryPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          <span>{activeProfile.memoryPaused ? "चालू करें" : "रोकें"}</span>
        </button>
      </div>

      {/* Owner Master Personal Memory v2.0 Status (never shown to guests/friends) */}
      {isOwner && subTab === "memories" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pink-400/25 bg-pink-500/[0.07] px-4 py-2.5 text-[11px]">
          <div className="min-w-0 text-pink-100/90">
            <span className="font-semibold text-white">Master Personal Memory v2.1</span> · छोटू तिवारी (केवल ओनर के लिए)
            {masterSeedNotice && <span className="ml-2 text-emerald-200">{masterSeedNotice}</span>}
          </div>
          <button
            type="button"
            onClick={() => {
              void seedOwnerMasterMemoriesIfNeeded(true).then((added) => {
                setMasterSeedNotice(
                  added > 0 ? `${added} छूटी हुई यादें जोड़ी गईं` : "सभी 14 सेक्शन पहले से सुरक्षित हैं",
                );
                if (added > 0) onDataChanged();
                window.setTimeout(() => setMasterSeedNotice(null), 3500);
              });
            }}
            className="rounded-full border border-pink-300/30 bg-white/[0.06] px-2.5 py-1 text-[10px] font-medium text-pink-100 hover:bg-white/[0.12] cursor-pointer shrink-0"
          >
            छूटी यादें जांचें
          </button>
        </div>
      )}

      {/* Stats & export bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-purple-200/65 pb-3 border-b border-white/[0.08]">
        <div className="tabular-nums">
          <span className="text-white font-medium">{memories.length}</span> यादें ·{" "}
          <span className="text-white font-medium">{conversations.length}</span> बातचीत
          {lastSavedAt ? (
            <>
              {" "}
              · सेव {new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleExport("markdown")}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-purple-100 transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" />
            MD
          </button>
          <button
            type="button"
            onClick={() => void handleExport("json")}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-purple-100 transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3" />
            JSON
          </button>
        </div>
      </div>

      {/* Sub-tab segmented switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-white/[0.05]">
        {(
          [
            { id: "memories", label: "यादें" },
            { id: "faces", label: "चेहरे" },
            { id: "history", label: "इतिहास" },
            { id: "tasks", label: "कार्य" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setSelectedConv(null);
            }}
            className={`py-2 px-2 rounded-lg text-xs font-medium min-w-0 truncate transition-colors cursor-pointer ${
              subTab === tab.id
                ? "bg-gradient-to-r from-fuchsia-600/85 to-pink-600/85 text-white shadow-sm"
                : "text-purple-200/70 hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Pending Sensitive Memory Suggestions */}
      {subTab === "memories" && pendingMemories.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold text-amber-200">
            संवेदनशील जानकारी — आपकी अनुमति चाहिए
          </p>
          {pendingMemories.map((s) => (
            <div
              key={s.id}
              className="flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-amber-500/[0.12] border border-amber-300/30"
            >
              <div className="min-w-0">
                <p className="text-[11px] text-amber-100/80">{categoryLabel(s.category)}</p>
                <p className="text-sm text-white leading-snug">{s.content}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void onApproveSuggestion(s)}
                  className="px-2.5 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-medium text-white cursor-pointer"
                >
                  सेव करें
                </button>
                <button
                  type="button"
                  onClick={() => onDismissSuggestion(s.id)}
                  className="p-1.5 text-purple-200/60 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MEMORIES TAB */}
      {subTab === "memories" && (
        <div className="space-y-4">
          <form onSubmit={handleAddMemory} className="space-y-2">
            <select
              value={newMemCategory}
              onChange={(e) => setNewMemCategory(e.target.value as MemoryCategory)}
              className="w-full px-3 py-2 rounded-xl bg-[#160d29] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-fuchsia-400"
            >
              {availableCategories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={newMemContent}
                onChange={(e) => setNewMemContent(e.target.value)}
                placeholder="कोई बात जोया को याद दिलाने के लिए लिखें..."
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
              />
              <button
                type="submit"
                aria-label="मेमोरी जोड़ें"
                className="flex items-center justify-center w-10 h-10 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            {memError && <p className="text-xs text-rose-300">{memError}</p>}
          </form>

          {/* Search & 14-category filter */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-purple-200/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={memoryQuery}
                onChange={(e) => setMemoryQuery(e.target.value)}
                placeholder="यादें खोजें..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#160d29] border border-white/[0.08] text-xs text-white focus:outline-none"
            >
              <option value="all">सभी श्रेणियाँ ({memories.length})</option>
              {availableCategories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {filteredMemories.length === 0 ? (
            <p className="text-center text-xs text-purple-200/55 py-8">
              अभी कोई याद सेव नहीं है। बात करते-करते जोया अपने आप ज़रूरी बातें याद रख लेती है।
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.08]">
              {filteredMemories.map((m) => (
                <div key={m.id} className="p-3.5 space-y-1.5">
                  {editingMemId === m.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editingMemText}
                        onChange={(e) => setEditingMemText(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && void handleSaveEditMemory(m)}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-black/40 border border-fuchsia-400/50 text-sm text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveEditMemory(m)}
                        className="p-2 rounded-lg bg-fuchsia-600 text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingMemId(null)}
                        className="p-2 text-purple-200/60 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm text-white leading-snug">{m.content}</p>
                        <p className="text-[11px] text-purple-200/50 mt-0.5">
                          {categoryLabel(m.category)} ·{" "}
                          {m.source === "auto"
                            ? "अपने आप सहेजा"
                            : m.source === "voice_tool"
                              ? "आवाज़ से सहेजा"
                              : "मैन्युअल"}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMemId(m.id);
                            setEditingMemText(m.content);
                          }}
                          aria-label="Edit memory"
                          className="p-2 text-purple-200/50 hover:text-white cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMemory(m.id)}
                          aria-label="Delete memory"
                          className="p-2 text-purple-200/50 hover:text-rose-300 cursor-pointer"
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

          <div className="flex items-center gap-2 text-[11px] text-purple-200/50 px-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300/75 shrink-0" />
            <span>पासवर्ड, OTP, टोकन और पेमेंट विवरण कभी सेव नहीं किए जाते।</span>
          </div>

          {memories.length > 0 && (
            <div className="flex justify-end pt-1">
              {confirmClearAll ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-rose-200">सभी {memories.length} यादें मिटा दें?</span>
                  <button
                    type="button"
                    onClick={() => void handleClearAllMemories()}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
                  >
                    हाँ, मिटाएं
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-2.5 py-1.5 text-purple-200/70 hover:text-white cursor-pointer"
                  >
                    रद्द करें
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="text-xs text-rose-300/80 hover:text-rose-200 cursor-pointer"
                >
                  सभी यादें साफ करें
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* FACES / VISUAL MEMORY TAB */}
      {subTab === "faces" && (
        <VisualMemoryTab
          activeProfile={activeProfile}
          dataRevision={dataRevision}
          onDataChanged={onDataChanged}
          onOpenCamera={onOpenCamera}
          onUpdateActiveProfile={onUpdateActiveProfile}
          onProfilesChanged={onProfilesChanged}
          onReEnrollFace={onReEnrollFace}
        />
      )}

      {/* HISTORY TAB */}
      {subTab === "history" &&
        (selectedConv ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedConv(null)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-200/80 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                वापस इतिहास पर
              </button>
              <button
                type="button"
                onClick={() => void onContinueConversation(selectedConv)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-fuchsia-600 hover:bg-fuchsia-500 text-white cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                आवाज़ में जारी रखें
              </button>
            </div>

            <div className="space-y-1">
              <h4 className="font-display text-lg font-semibold text-white">{selectedConv.title}</h4>
              <p className="text-xs text-purple-200/55 tabular-nums">
                {selectedConv.dateKey} · {selectedMessages.length} संदेश
              </p>
              {selectedConv.summary && (
                <p className="text-xs text-amber-100/85 pt-1 leading-relaxed">
                  {selectedConv.summary}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              {selectedMessages.length === 0 ? (
                <p className="text-xs text-purple-200/50 py-6 text-center">कोई संदेश नहीं मिला।</p>
              ) : (
                selectedMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-white/[0.06] text-white"
                        : "bg-fuchsia-500/[0.11] text-pink-50"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-purple-200/55 mb-1 tabular-nums">
                      <span className="font-medium">
                        {msg.role === "user" ? activeProfile.nickname || activeProfile.displayName : "जोया"}
                      </span>
                      <span>
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p>{msg.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-purple-200/45 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="पुरानी बातचीत खोजें..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
                />
              </div>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-purple-200/45 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="pl-8 pr-2 py-2 rounded-xl bg-[#160d29] border border-white/[0.08] text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            {filteredConversations.length === 0 ? (
              <p className="text-center text-xs text-purple-200/50 py-8">
                आपकी हर आवाज़ बातचीत यहाँ अपने आप सुरक्षित रहती है।
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.08]">
                {filteredConversations.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-start justify-between gap-2 p-3.5 hover:bg-white/[0.04] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => void openConversation(c)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="text-sm font-medium text-white truncate">{c.title}</p>
                      {c.summary && (
                        <p className="text-xs text-purple-200/65 line-clamp-2 mt-0.5">{c.summary}</p>
                      )}
                      <p className="text-[11px] text-purple-200/45 mt-1 tabular-nums">
                        {c.dateKey} · {c.messageCount} संदेश
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation(c.id)}
                      aria-label="Delete conversation"
                      className="p-2 text-purple-200/45 hover:text-rose-300 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

      {/* NOTES & TASKS TAB */}
      {subTab === "tasks" && (
        <div className="space-y-4">
          <form onSubmit={handleAddReminder} className="space-y-2">
            <div className="flex gap-2">
              <select
                value={newTaskType}
                onChange={(e) => setNewTaskType(e.target.value as "reminder" | "note" | "task")}
                className="px-2.5 py-2.5 rounded-xl bg-[#160d29] border border-white/[0.1] text-xs text-white focus:outline-none"
              >
                <option value="reminder">रिमाइंडर</option>
                <option value="task">कार्य</option>
                <option value="note">नोट</option>
              </select>
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="नया रिमाइंडर, नोट या कार्य..."
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTaskWhen}
                onChange={(e) => setNewTaskWhen(e.target.value)}
                placeholder="कब? (जैसे: कल सुबह 7 बजे)"
                className="flex-1 px-3 py-2 rounded-xl bg-black/25 border border-white/[0.08] text-xs text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                जोड़ें
              </button>
            </div>
          </form>

          {reminders.length === 0 ? (
            <p className="text-center text-xs text-purple-200/50 py-8">
              जोया से बोलकर या यहाँ से रिमाइंडर और नोट्स सहेजें।
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.08]">
              {reminders.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-2 p-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      void saveReminder({ ...r, done: !r.done }).then(onDataChanged);
                    }}
                    className="flex items-start gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    {r.done ? (
                      <CheckSquare className="w-4 h-4 text-emerald-300 mt-0.5 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-purple-300/60 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className={`text-sm ${r.done ? "line-through text-purple-200/45" : "text-white"}`}>
                        {r.title}
                      </p>
                      <p className="text-[11px] text-purple-200/50">
                        {r.type === "reminder" ? "रिमाइंडर" : r.type === "task" ? "कार्य" : "नोट"}
                        {r.whenText ? ` · ${r.whenText}` : ""}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void deleteReminder(r.id).then(onDataChanged);
                    }}
                    aria-label="Delete item"
                    className="p-2 text-purple-200/45 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
