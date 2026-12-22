import { useRef, useState } from "react";
import {
  Camera,
  Check,
  Crown,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { changeAccountPassword, type SafeAuthUser } from "../services/authClient";
import {
  compressImageToDataUrl,
  createFriendProfile,
  deleteFriendProfileAndData,
  hashPin,
  saveProfile,
  verifyPin,
} from "../services/memoryStore";
import {
  APP_NAME,
  CREATOR_NAME,
  OWNER_PROFILE_ID,
  type LanguagePreference,
  type UserProfile,
} from "../types/zoya";

interface ProfilePanelProps {
  activeProfile: UserProfile;
  authUser?: SafeAuthUser | null;
  onLogout?: () => void;
  profiles: UserProfile[];
  guestSaveConsent: boolean;
  onGuestConsentChange: (consent: boolean) => void;
  onSelectProfile: (profile: UserProfile) => void;
  onStartGuest: () => void;
  onProfilesChanged: () => Promise<void>;
  onUpdateActiveProfile: (profile: UserProfile) => void;
}

export function ProfilePanel({
  activeProfile,
  authUser,
  onLogout,
  profiles,
  guestSaveConsent,
  onGuestConsentChange,
  onSelectProfile,
  onStartGuest,
  onProfilesChanged,
  onUpdateActiveProfile,
}: ProfilePanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);

  // Add friend form state
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [friendName, setFriendName] = useState("");
  const [friendNickname, setFriendNickname] = useState("");
  const [friendLang, setFriendLang] = useState<LanguagePreference>("hinglish");
  const [friendPin, setFriendPin] = useState("");
  const [creatingFriend, setCreatingFriend] = useState(false);
  const [friendError, setFriendError] = useState<string | null>(null);

  // PIN unlock prompt when switching to a locked profile
  const [pinTarget, setPinTarget] = useState<UserProfile | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  // Delete confirmation
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Active profile PIN setup / removal (PBKDF2 salted hash)
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [newPinValue, setNewPinValue] = useState("");
  const [currentPinCheck, setCurrentPinCheck] = useState("");
  const [pinSetupMsg, setPinSetupMsg] = useState<string | null>(null);
  const [pinSetupErr, setPinSetupErr] = useState<string | null>(null);

  // Account password change (server-backed scrypt)
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [curAcctPwd, setCurAcctPwd] = useState("");
  const [newAcctPwd, setNewAcctPwd] = useState("");
  const [confirmAcctPwd, setConfirmAcctPwd] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

  const isGuest = activeProfile.role === "guest";
  const isOwner = Boolean(authUser && authUser.role === "owner" && activeProfile.role === "owner");

  const handleChangeAccountPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdErr(null);
    setPwdMsg(null);
    if (newAcctPwd.length < 8) {
      setPwdErr("नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।");
      return;
    }
    if (newAcctPwd !== confirmAcctPwd) {
      setPwdErr("दोनों नए पासवर्ड एक जैसे नहीं हैं।");
      return;
    }
    setPwdBusy(true);
    try {
      await changeAccountPassword(curAcctPwd, newAcctPwd);
      setCurAcctPwd("");
      setNewAcctPwd("");
      setConfirmAcctPwd("");
      setPwdMsg("आपका ZOYA Password सुरक्षित रूप से बदल गया।");
      setShowPasswordForm(false);
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : "पासवर्ड नहीं बदला जा सका।");
    } finally {
      setPwdBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 512, 0.85);
      setPreviewUrl(compressed);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Could not load selected image.");
    }
  };

  const handleSavePhoto = async () => {
    if (!previewUrl || isGuest) return;
    setSavingPhoto(true);
    setPhotoError(null);
    try {
      const updated = await saveProfile({ ...activeProfile, photoDataUrl: previewUrl });
      onUpdateActiveProfile(updated);
      await onProfilesChanged();
      setPreviewUrl(null);
    } catch {
      setPhotoError("Failed to save profile photo.");
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (isGuest) return;
    setSavingPhoto(true);
    try {
      const updated = await saveProfile({ ...activeProfile, photoDataUrl: undefined });
      onUpdateActiveProfile(updated);
      await onProfilesChanged();
      setPreviewUrl(null);
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleAttemptSwitch = (profile: UserProfile) => {
    if (profile.id === activeProfile.id) return;
    if (profile.pinHash && profile.pinSalt) {
      setPinTarget(profile);
      setPinInput("");
      setPinError(null);
      return;
    }
    setPreviewUrl(null);
    onSelectProfile(profile);
  };

  const handleVerifyPin = async () => {
    if (!pinTarget) return;
    const ok = await verifyPin(pinInput.trim(), pinTarget);
    if (!ok) {
      setPinError("Incorrect PIN. Please try again.");
      return;
    }
    const target = pinTarget;
    setPinTarget(null);
    setPinInput("");
    setPinError(null);
    setPreviewUrl(null);
    onSelectProfile(target);
  };

  const handleCreateFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) {
      setFriendError("Please enter a name.");
      return;
    }
    if (friendPin.trim() && friendPin.trim().length < 4) {
      setFriendError("Optional PIN must be at least 4 characters.");
      return;
    }
    setCreatingFriend(true);
    setFriendError(null);
    try {
      const created = await createFriendProfile({
        displayName: friendName,
        nickname: friendNickname || undefined,
        preferredLanguage: friendLang,
        pin: friendPin || undefined,
      });
      await onProfilesChanged();
      onSelectProfile(created);
      setFriendName("");
      setFriendNickname("");
      setFriendPin("");
      setShowAddFriend(false);
    } catch {
      setFriendError("Could not create profile.");
    } finally {
      setCreatingFriend(false);
    }
  };

  const handleDeleteFriend = async (id: string) => {
    try {
      await deleteFriendProfileAndData(id);
      await onProfilesChanged();
      if (activeProfile.id === id) {
        const owner = profiles.find((p) => p.id === OWNER_PROFILE_ID);
        if (owner) onSelectProfile(owner);
      }
      setDeleteTargetId(null);
    } catch {
      // ignore
    }
  };

  const handleSaveProfilePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) return;
    setPinSetupErr(null);
    setPinSetupMsg(null);
    if (activeProfile.pinHash && activeProfile.pinSalt) {
      const ok = await verifyPin(currentPinCheck.trim(), activeProfile);
      if (!ok) {
        setPinSetupErr("मौजूदा PIN गलत है।");
        return;
      }
    }
    if (newPinValue.trim().length < 4) {
      setPinSetupErr("PIN कम से कम 4 अंकों/अक्षरों का होना चाहिए।");
      return;
    }
    const { salt, hash } = await hashPin(newPinValue.trim());
    const updated = await saveProfile({ ...activeProfile, pinSalt: salt, pinHash: hash });
    onUpdateActiveProfile(updated);
    await onProfilesChanged();
    setNewPinValue("");
    setCurrentPinCheck("");
    setPinSetupMsg("PIN सुरक्षित रूप से सहेजा गया।");
    setShowPinSetup(false);
  };

  const handleRemoveProfilePin = async () => {
    if (isGuest) return;
    setPinSetupErr(null);
    setPinSetupMsg(null);
    if (activeProfile.pinHash && activeProfile.pinSalt) {
      const ok = await verifyPin(currentPinCheck.trim(), activeProfile);
      if (!ok) {
        setPinSetupErr("PIN हटाने के लिए पहले मौजूदा PIN सही दर्ज करें।");
        return;
      }
    }
    const updated = await saveProfile({ ...activeProfile, pinSalt: undefined, pinHash: undefined });
    onUpdateActiveProfile(updated);
    await onProfilesChanged();
    setCurrentPinCheck("");
    setPinSetupMsg("प्रोफ़ाइल PIN हटा दिया गया।");
    setShowPinSetup(false);
  };

  const displayedPhoto = previewUrl || activeProfile.photoDataUrl;
  const initials = (activeProfile.displayName || "U")
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6">
      {/* Main Circular Profile Card */}
      <div className="rounded-3xl bg-gradient-to-br from-fuchsia-500/[0.14] via-purple-600/[0.1] to-violet-900/[0.2] border border-white/[0.1] p-6 text-center">
        <div className="relative mx-auto w-28 h-28 rounded-full p-[3px] bg-gradient-to-tr from-fuchsia-500 via-pink-400 to-violet-500 shadow-[0_0_32px_rgba(217,70,239,0.35)]">
          <div className="w-full h-full rounded-full overflow-hidden bg-[#140b24] flex items-center justify-center">
            {displayedPhoto ? (
              <img
                src={displayedPhoto}
                alt={activeProfile.displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display text-3xl font-semibold text-fuchsia-200">
                {isGuest ? <User className="w-10 h-10 text-purple-200/70" /> : initials}
              </span>
            )}
          </div>
          {!isGuest && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Choose profile photo from gallery"
              className="absolute bottom-0 right-0 flex items-center justify-center w-9 h-9 rounded-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white border-2 border-[#120922] shadow-lg transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" />
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="mt-4 space-y-1">
          <h3 className="font-display text-2xl font-semibold text-white tracking-tight">
            {activeProfile.displayName}
          </h3>
          <p className="text-sm text-pink-200/90 font-medium">
            {isOwner
              ? "Creator & Owner"
              : isGuest
                ? "Guest Mode"
                : "Personal Friend Profile"}
          </p>
          <p className="text-xs text-purple-200/60">
            {APP_NAME} · Separate Private Memory Space
          </p>
        </div>

        {/* Photo upload / preview actions */}
        {!isGuest && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {previewUrl ? (
              <>
                <button
                  type="button"
                  onClick={handleSavePhoto}
                  disabled={savingPhoto}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium bg-fuchsia-600 hover:bg-fuchsia-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {savingPhoto ? "Saving..." : "Save Photo"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewUrl(null)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium bg-white/[0.08] hover:bg-white/[0.14] text-purple-100 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium bg-white/[0.1] hover:bg-white/[0.16] text-white transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {activeProfile.photoDataUrl ? "Change Photo" : "Upload Photo"}
                </button>
                {activeProfile.photoDataUrl && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={savingPhoto}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove Photo
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {photoError && <p className="mt-2 text-xs text-rose-300">{photoError}</p>}

        {isGuest && (
          <label className="mt-4 flex items-start gap-2.5 text-left text-xs text-purple-100/80 bg-white/[0.05] rounded-2xl p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={guestSaveConsent}
              onChange={(e) => onGuestConsentChange(e.target.checked)}
              className="mt-0.5 accent-fuchsia-500"
            />
            <span>
              Allow Zoya to remember this guest session on this device. Leave unchecked to keep the
              conversation completely temporary.
            </span>
          </label>
        )}
      </div>

      {/* Authenticated Account Login Status, Change Password & Logout */}
      {authUser && (
        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.1] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                {authUser.role === "owner" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                    <Crown className="w-3 h-3" /> Owner Account
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                    <ShieldCheck className="w-3 h-3" /> Private Guest Account
                  </span>
                )}
                <span className="text-[11px] text-emerald-300 font-medium">● लॉगिन सक्रिय</span>
              </div>
              <p className="text-xs text-purple-100/80 truncate">{authUser.email}</p>
              <p className="text-[11px] text-purple-200/50 font-mono truncate">ID: {authUser.id}</p>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 px-3.5 py-2 text-xs font-semibold text-rose-100 cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs text-purple-100/85">
              <KeyRound className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>ZOYA Password बदलें</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowPasswordForm((v) => !v);
                setPwdErr(null);
                setPwdMsg(null);
              }}
              className="px-3 py-1.5 rounded-full text-[11px] font-medium bg-white/[0.08] hover:bg-white/[0.14] text-white cursor-pointer"
            >
              {showPasswordForm ? "बंद करें" : "Change Password"}
            </button>
          </div>

          {pwdMsg && <p className="text-xs text-emerald-300">{pwdMsg}</p>}
          {showPasswordForm && (
            <form onSubmit={handleChangeAccountPassword} className="space-y-2 pt-1">
              <input
                type="password"
                value={curAcctPwd}
                onChange={(e) => setCurAcctPwd(e.target.value)}
                placeholder="मौजूदा ZOYA Password"
                className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              <input
                type="password"
                minLength={8}
                value={newAcctPwd}
                onChange={(e) => setNewAcctPwd(e.target.value)}
                placeholder="नया Password (कम से कम 8 अक्षर)"
                className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              <input
                type="password"
                minLength={8}
                value={confirmAcctPwd}
                onChange={(e) => setConfirmAcctPwd(e.target.value)}
                placeholder="नया Password दोबारा लिखें"
                className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              {pwdErr && <p className="text-xs text-rose-300">{pwdErr}</p>}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer disabled:opacity-50"
                >
                  {pwdBusy ? "बदल रहा है..." : "Password अपडेट करें"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Owner / Active Profile PIN Lock Protection */}
      {!isGuest && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.09] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="w-4 h-4 text-pink-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">
                  {activeProfile.pinHash ? "प्रोफ़ाइल PIN सुरक्षा चालू है" : "निजी मेमोरी के लिए PIN लॉक लगाएं"}
                </p>
                <p className="text-[11px] text-purple-200/55">
                  अतिरिक्त सुरक्षा के लिए PBKDF2-SHA256 हैशिंग। (फ़िंगरप्रिंट वेब बायोमेट्रिक के लिए HTTPS passkey सपोर्ट आवश्यक है।)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowPinSetup((v) => !v);
                setPinSetupErr(null);
                setPinSetupMsg(null);
              }}
              className="px-3 py-1.5 rounded-full text-[11px] font-medium bg-white/[0.08] hover:bg-white/[0.14] text-white cursor-pointer shrink-0"
            >
              {activeProfile.pinHash ? "बदलें" : "PIN सेट करें"}
            </button>
          </div>
          {pinSetupMsg && <p className="text-xs text-emerald-300">{pinSetupMsg}</p>}
          {showPinSetup && (
            <form onSubmit={handleSaveProfilePin} className="space-y-2 pt-1">
              {activeProfile.pinHash && (
                <input
                  type="password"
                  inputMode="numeric"
                  value={currentPinCheck}
                  onChange={(e) => setCurrentPinCheck(e.target.value)}
                  placeholder="मौजूदा PIN"
                  className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-white focus:outline-none focus:border-fuchsia-400"
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                value={newPinValue}
                onChange={(e) => setNewPinValue(e.target.value)}
                placeholder="नया PIN (कम से कम 4 अंक)"
                className="w-full px-3.5 py-2 rounded-xl bg-black/35 border border-white/[0.12] text-xs text-white focus:outline-none focus:border-fuchsia-400"
              />
              {pinSetupErr && <p className="text-xs text-rose-300">{pinSetupErr}</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {activeProfile.pinHash && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveProfilePin()}
                    className="px-3 py-1.5 rounded-lg text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                  >
                    PIN हटाएं
                  </button>
                )}
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-fuchsia-600 hover:bg-fuchsia-500 text-white cursor-pointer"
                >
                  PIN सेव करें
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* PIN Unlock Modal Inline */}
      {pinTarget && (
        <div className="rounded-2xl bg-violet-950/60 border border-fuchsia-400/35 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <Lock className="w-4 h-4 text-fuchsia-300" />
              <span>Unlock {pinTarget.displayName}</span>
            </div>
            <button
              type="button"
              onClick={() => setPinTarget(null)}
              className="text-purple-200/60 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="password"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleVerifyPin()}
            placeholder="Enter profile PIN"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.12] text-sm text-white placeholder:text-purple-200/40 focus:outline-none focus:border-fuchsia-400"
          />
          {pinError && <p className="text-xs text-rose-300">{pinError}</p>}
          <button
            type="button"
            onClick={() => void handleVerifyPin()}
            className="w-full py-2.5 rounded-xl text-xs font-semibold bg-fuchsia-600 hover:bg-fuchsia-500 text-white transition-colors cursor-pointer"
          >
            Unlock Profile
          </button>
        </div>
      )}

      {/* Switch User Profiles (Strict Isolation — Owner Account Only!) */}
      {Boolean(authUser && authUser.role === "owner") && (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold tracking-wider text-purple-200/60">
            Profiles on this device
          </h4>
          <button
            type="button"
            onClick={() => setShowAddFriend((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-pink-300 hover:text-pink-200 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Friend
          </button>
        </div>

        {showAddFriend && (
          <form
            onSubmit={handleCreateFriend}
            className="rounded-2xl bg-white/[0.04] border border-white/[0.09] p-4 space-y-3"
          >
            <p className="text-xs text-purple-200/70">
              Each profile has its own private photo, memories, preferences, and conversation history.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder="Full name (e.g. Rahul)"
                className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
              />
              <input
                type="text"
                value={friendNickname}
                onChange={(e) => setFriendNickname(e.target.value)}
                placeholder="Nickname (optional)"
                className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={friendLang}
                onChange={(e) => setFriendLang(e.target.value as LanguagePreference)}
                className="px-3.5 py-2.5 rounded-xl bg-[#160d29] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-fuchsia-400"
              >
                <option value="hinglish">Hinglish</option>
                <option value="hindi">Hindi</option>
                <option value="awadhi">Awadhi</option>
                <option value="english">English</option>
                <option value="auto">Auto match</option>
              </select>
              <input
                type="password"
                inputMode="numeric"
                value={friendPin}
                onChange={(e) => setFriendPin(e.target.value)}
                placeholder="Optional PIN (4+ chars)"
                className="px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-sm text-white placeholder:text-purple-200/35 focus:outline-none focus:border-fuchsia-400"
              />
            </div>
            {friendError && <p className="text-xs text-rose-300">{friendError}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddFriend(false)}
                className="px-3.5 py-2 rounded-xl text-xs text-purple-200/70 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingFriend}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-fuchsia-600 hover:bg-fuchsia-500 text-white cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {creatingFriend ? "Creating..." : "Create Profile"}
              </button>
            </div>
          </form>
        )}

        <div className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] border border-white/[0.08] overflow-hidden">
          {profiles.map((p) => {
            const active = activeProfile.id === p.id;
            const pInitials = (p.displayName || "U")
              .split(/\s+/)
              .map((w) => w[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                  active ? "bg-fuchsia-500/[0.12]" : "hover:bg-white/[0.04]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleAttemptSwitch(p)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-violet-950 border border-white/[0.12] flex items-center justify-center shrink-0">
                    {p.photoDataUrl ? (
                      <img
                        src={p.photoDataUrl}
                        alt={p.displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-semibold text-fuchsia-200">{pInitials}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-white truncate">
                      <span>{p.displayName}</span>
                      {p.pinHash && <Lock className="w-3 h-3 text-purple-300/70 shrink-0" />}
                    </div>
                    <p className="text-xs text-purple-200/55 truncate">
                      {p.role === "owner" ? "Creator & Owner" : "Friend Profile"}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {active && <UserCheck className="w-4 h-4 text-pink-300" />}
                  {p.role !== "owner" && (
                    deleteTargetId === p.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteFriend(p.id)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-600 text-white cursor-pointer"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(p.id)}
                        aria-label={`Delete ${p.displayName}`}
                        className="p-2 text-purple-200/45 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}

          {/* Guest Mode Row */}
          <button
            type="button"
            onClick={() => {
              setPreviewUrl(null);
              onStartGuest();
            }}
            className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
              isGuest ? "bg-fuchsia-500/[0.12]" : "hover:bg-white/[0.04]"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/[0.1] flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-purple-200/80" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Guest Mode</p>
                <p className="text-xs text-purple-200/55">
                  Temporary session · Zero access to owner memories
                </p>
              </div>
            </div>
            {isGuest && <UserCheck className="w-4 h-4 text-pink-300 shrink-0" />}
          </button>
        </div>
      </div>
      )}

      {/* Creator & Tech Attribution */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-fuchsia-300 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-purple-100/75 leading-relaxed">
          <p>
            <span className="text-white font-semibold">{APP_NAME}</span> was created and developed by{" "}
            <span className="text-pink-200 font-semibold">{CREATOR_NAME}</span>. Underlying AI
            technology is powered by Google Gemini.
          </p>
          <p className="text-purple-200/50">
            Data is isolated per authenticated account ID and synced securely with your private
            server store alongside your browser&apos;s local database (Firebase setup was skipped).
          </p>
        </div>
      </div>
    </div>
  );
}
