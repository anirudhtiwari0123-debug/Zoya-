import { useEffect, useState } from "react";
import {
  BookUser,
  Clock,
  Info,
  Phone,
  PhoneCall,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  clearCallLogs,
  deleteContact,
  listCallLogs,
  listContacts,
  saveContact,
} from "../services/memoryStore";
import {
  formatPhoneDisplay,
  isContactPickerSupported,
  isLikelyMobileTelephonyDevice,
  pickDeviceContacts,
  sanitizePhoneNumber,
} from "../services/phoneUtils";
import type { CallCandidate, CallLogEntry, ContactEntry, UserProfile } from "../types/zoya";

interface CallingPanelProps {
  activeProfile: UserProfile;
  dataRevision: number;
  onDataChanged: () => void;
  onRequestCall: (candidate: CallCandidate) => void;
}

export function CallingPanel({
  activeProfile,
  dataRevision,
  onDataChanged,
  onRequestCall,
}: CallingPanelProps) {
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>([]);
  const [tab, setTab] = useState<"contacts" | "dial" | "history">("contacts");

  // Add contact form
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [phone, setPhone] = useState("");
  const [dialInput, setDialInput] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const pickerSupported = isContactPickerSupported();
  const isMobile = isLikelyMobileTelephonyDevice();

  const reload = async () => {
    const [cList, lList] = await Promise.all([
      listContacts(activeProfile.id),
      listCallLogs(activeProfile.id),
    ]);
    setContacts(cList);
    setCallLogs(lList);
  };

  useEffect(() => {
    void reload();
  }, [activeProfile.id, dataRevision]);

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      await saveContact({
        userId: activeProfile.id,
        name,
        relationship,
        phone,
        source: "manual",
      });
      setName("");
      setRelationship("");
      setPhone("");
      setShowAdd(false);
      setFeedback({ type: "ok", text: "कॉन्टैक्ट सुरक्षित रूप से इस डिवाइस पर सेव हो गया।" });
      onDataChanged();
      await reload();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "कॉन्टैक्ट सेव नहीं हो सका।",
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePickFromDevice = async () => {
    setFeedback(null);
    setBusy(true);
    try {
      const picked = await pickDeviceContacts();
      if (picked.length === 0) {
        setFeedback({ type: "error", text: "कोई मान्य नंबर नहीं चुना गया।" });
        return;
      }
      let added = 0;
      for (const item of picked) {
        await saveContact({
          userId: activeProfile.id,
          name: item.name,
          phone: item.phone,
          source: "device_picker",
        });
        added += 1;
      }
      setFeedback({ type: "ok", text: `${added} कॉन्टैक्ट अनुमति के साथ जोड़े गए।` });
      onDataChanged();
      await reload();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "कॉन्टैक्ट अनुमति नहीं मिली या रद्द कर दी गई।",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const clean = sanitizePhoneNumber(dialInput);
    if (!clean) {
      setFeedback({ type: "error", text: "कृपया सही मोबाइल नंबर लिखें (कम से कम 3 और अधिकतम 15 अंक)।" });
      return;
    }
    onRequestCall({ name: formatPhoneDisplay(clean), phone: clean });
  };

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h2 className="text-lg font-semibold text-white">स्मार्ट कॉलिंग व कॉन्टैक्ट्स</h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          बिना आपकी स्पष्ट पुष्टि के कोई कॉल नहीं लगेगी। पुष्टि के बाद फ़ोन का असली Dialer खुलता है।
        </p>
      </div>

      {/* Honest Device/Browser Capability Disclosure */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-sky-400/25 bg-sky-500/10 p-3 text-[11px] leading-relaxed text-sky-100/90">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
        <div className="space-y-1">
          <p>
            यह वेब ऐप <strong className="text-white">tel:</strong> लिंक के ज़रिए आपके Android/फ़ोन का असली Dialer खोलता है और{" "}
            <strong className="text-white">Contact Picker API</strong> (जहाँ उपलब्ध हो) से अनुमति के बाद कॉन्टैक्ट पढ़ता है।
          </p>
          {!isMobile && (
            <p className="text-amber-200/90">
              नोट: आप अभी डेस्कटॉप/नॉन-फ़ोन ब्राउज़र पर हैं — सीधी कॉल लगाने के लिए Android/मोबाइल फ़ोन पर खोलें।
            </p>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white/[0.04] p-1 border border-white/10">
        <button
          type="button"
          onClick={() => setTab("contacts")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium cursor-pointer transition ${
            tab === "contacts" ? "bg-pink-600/80 text-white" : "text-purple-200/70 hover:text-white"
          }`}
        >
          <BookUser className="h-3.5 w-3.5" />
          कॉन्टैक्ट ({contacts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("dial")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium cursor-pointer transition ${
            tab === "dial" ? "bg-pink-600/80 text-white" : "text-purple-200/70 hover:text-white"
          }`}
        >
          <Phone className="h-3.5 w-3.5" />
          नंबर डायल
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium cursor-pointer transition ${
            tab === "history" ? "bg-pink-600/80 text-white" : "text-purple-200/70 hover:text-white"
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          इतिहास ({callLogs.length})
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.type === "ok"
              ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-100"
              : "border-rose-400/35 bg-rose-500/10 text-rose-100"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Contacts Tab */}
      {tab === "contacts" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-fuchsia-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              नया कॉन्टैक्ट जोड़ें
            </button>
            <button
              type="button"
              disabled={busy || !pickerSupported}
              onClick={() => void handlePickFromDevice()}
              title={
                pickerSupported
                  ? "अनुमति के साथ फ़ोन के कॉन्टैक्ट चुनें"
                  : "केवल Android Chrome जैसे समर्थित मोबाइल ब्राउज़र पर उपलब्ध"
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-3.5 py-2 text-xs font-medium text-purple-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {pickerSupported ? "फ़ोन से कॉन्टैक्ट चुनें" : "फ़ोन पिकर (Android Chrome)"}
            </button>
          </div>

          {showAdd && (
            <form
              onSubmit={(e) => void handleSaveContact(e)}
              className="rounded-2xl border border-pink-400/25 bg-white/[0.04] p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-white">कॉन्टैक्ट इस डिवाइस पर जोड़ें</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="नाम (जैसे: पापा / नीरज / अमन)"
                  required
                  className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  placeholder="रिश्ता (वैकल्पिक, जैसे: पिता / भाई / दोस्त)"
                  className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none"
                />
              </div>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="मोबाइल नंबर (जैसे: +91 9876543210)"
                required
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-400 focus:outline-none tabular-nums"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  सेव करें
                </button>
              </div>
            </form>
          )}

          {contacts.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center space-y-1.5">
              <BookUser className="h-8 w-8 text-pink-300/60 mx-auto" />
              <p className="text-xs text-zinc-300">अभी कोई कॉन्टैक्ट सेव नहीं है।</p>
              <p className="text-[11px] text-zinc-500">
                पापा, नीरज या अमन का नंबर जोड़ें — फिर बोलकर कहें: “ZOYA, पापा को कॉल करो।”
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {c.name}
                      {c.relationship && (
                        <span className="ml-1.5 text-[11px] font-normal text-pink-200/75">
                          ({c.relationship})
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-zinc-400 tabular-nums">{formatPhoneDisplay(c.phone)}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onRequestCall({
                          id: c.id,
                          name: c.name,
                          relationship: c.relationship,
                          phone: c.phone,
                        })
                      }
                      aria-label={`${c.name} को कॉल करने की पुष्टि करें`}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <PhoneCall className="h-3.5 w-3.5" />
                      कॉल
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteContact(c.id);
                        onDataChanged();
                        await reload();
                      }}
                      aria-label={`${c.name} हटाएं`}
                      className="p-1.5 text-zinc-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Manual Dial Tab */}
      {tab === "dial" && (
        <form
          onSubmit={handleDialSubmit}
          className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3"
        >
          <label className="text-xs font-medium text-purple-100">
            मोबाइल नंबर लिखें (पुष्टि के बाद ही Dialer खुलेगा)
          </label>
          <input
            type="tel"
            value={dialInput}
            onChange={(e) => setDialInput(e.target.value)}
            placeholder="+91 9876543210"
            className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-base font-medium text-white tracking-wide placeholder:text-zinc-500 focus:border-emerald-400 focus:outline-none tabular-nums"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-semibold text-white cursor-pointer"
          >
            <PhoneCall className="h-4 w-4" />
            कॉल की पुष्टि खोलें
          </button>
          <p className="text-[11px] text-zinc-400">
            बोलकर भी कह सकते हैं: “ZOYA, इस नंबर पर कॉल लगाओ।”
          </p>
        </form>
      )}

      {/* Local Call History Tab */}
      {tab === "history" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-zinc-400">केवल ZOYA से शुरू या रद्द की गई कॉल्स</span>
            {callLogs.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await clearCallLogs(activeProfile.id);
                  onDataChanged();
                  await reload();
                }}
                className="text-rose-300 hover:text-rose-200 cursor-pointer"
              >
                साफ़ करें
              </button>
            )}
          </div>

          {callLogs.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center space-y-1.5">
              <Clock className="h-8 w-8 text-purple-300/60 mx-auto" />
              <p className="text-xs text-zinc-300">अभी कोई कॉल इतिहास नहीं है।</p>
              <p className="text-[11px] text-zinc-500">
                ब्राउज़र सुरक्षा के कारण फ़ोन की पूरी सिस्टम कॉल हिस्ट्री केवल नेटिव Android ऐप (`READ_CALL_LOG` अनुमति के साथ) पढ़ सकती है।
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {callLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{log.contactName}</p>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      {formatPhoneDisplay(log.phone)} ·{" "}
                      {log.status === "dialer_opened" ? "Dialer खोला गया" : "रद्द की गई"} ·{" "}
                      {new Date(log.timestamp).toLocaleString("hi-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestCall({ name: log.contactName, phone: log.phone })}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-100 hover:bg-emerald-500/25 cursor-pointer shrink-0"
                  >
                    <PhoneCall className="h-3 w-3" />
                    फिर कॉल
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
