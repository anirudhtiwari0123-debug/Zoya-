import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Brain,
  CalendarClock,
  Camera,
  FolderKanban,
  Home,
  Lightbulb,
  LogOut,
  Menu,
  Mic,
  Music,
  PhoneCall,
  Search,
  Settings2,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCircle,
  Users,
  Volume2,
  X,
} from "lucide-react";
import { authFetch, type SafeAuthUser } from "../services/authClient";
import { saveProfile } from "../services/memoryStore";
import {
  DEFAULT_VOICE_ID,
  type AvatarEmotion,
  type AvatarGesture,
  type AvatarMood,
  type AutomationMode,
  type AutomationRunResult,
  type CallCandidate,
  type ConversationRecord,
  type DashboardSection,
  type FaceProfile,
  type LanguagePreference,
  type PendingMemorySuggestion,
  type PendingWhatsAppMessage,
  type PersonalityTone,
  type PlaybackSpeed,
  type SocialTab,
  type ToolActivityItem,
  type UserProfile,
  type VoiceAssistantState,
  type VoiceOption,
} from "../types/zoya";
import { AnalyticsDashboardPanel } from "./AnalyticsDashboardPanel";
import {
  CameraVisionPanel,
  DailyAssistantPanel,
  HomeDashboardPanel,
  PrivacyCenterPanel,
  ProjectsPanel,
  SpecializedAssistantPanel,
} from "./AssistantPanels";
import { AndroidControlPanel } from "./AndroidControlPanel";
import { CallingPanel } from "./CallingPanel";
import { MemoryHistoryPanel } from "./MemoryHistoryPanel";
import { MusicPlayerPanel, type MusicPlayerState } from "./MusicPlayerPanel";
import { SecuritySettingsPanel, UserManagementPanel } from "./OwnerAdminPanels";
import { ProfilePanel } from "./ProfilePanel";
import { SmartHomePanel } from "./SmartHomePanel";
import { SocialManagerPanel } from "./SocialManagerPanel";
import { ZoyaAvatar } from "./ZoyaAvatar";

interface ControlCenterProps {
  open: boolean;
  initialSection: DashboardSection;
  onClose: () => void;
  activeProfile: UserProfile;
  authUser?: SafeAuthUser | null;
  onLogout?: () => void;
  profiles: UserProfile[];
  activeModel: string;
  guestSaveConsent: boolean;
  dataRevision: number;
  lastSavedAt: number | null;
  pendingMemories: PendingMemorySuggestion[];
  toolActivities: ToolActivityItem[];
  onGuestConsentChange: (consent: boolean) => void;
  onSelectProfile: (profile: UserProfile) => void;
  onStartGuest: () => void;
  onProfilesChanged: () => Promise<void>;
  onUpdateActiveProfile: (profile: UserProfile) => void;
  onApproveSuggestion: (s: PendingMemorySuggestion) => Promise<void>;
  onDismissSuggestion: (id: string) => void;
  onContinueConversation: (conv: ConversationRecord) => Promise<void>;
  onDataChanged: () => void;
  socialTab?: SocialTab;
  socialChannel?: string;
  voiceState?: VoiceAssistantState;
  avatarMood?: AvatarMood;
  detectedEmotion?: AvatarEmotion;
  activeGesture?: AvatarGesture;
  detectedGesture?: AvatarGesture;
  onGestureChange?: (gesture: AvatarGesture) => void;
  isLaughing?: boolean;
  animationEnabled?: boolean;
  onAnimationEnabledChange?: (enabled: boolean) => void;
  userGaze?: { x: number; y: number } | null;
  onAvatarMoodChange?: (mood: AvatarMood) => void;
  getAudioLevels?: () => { inLevel: number; outLevel: number; bins: number[] };
  music: MusicPlayerState;
  onMusicSearch: (query: string) => Promise<void>;
  onMusicSelectTrack: (idx: number) => void;
  onMusicTogglePlay: () => void;
  onMusicStop: () => void;
  onMusicNext: () => void;
  onMusicPrev: () => void;
  onMusicVolume: (v: number) => void;
  onMusicToggleMute: () => void;
  onMusicPlaybackRate: (rate: PlaybackSpeed) => void;
  onMusicSetSleepTimer: (minutes: number | null) => void;
  onMusicClear: () => void;
  onRequestCall: (candidate: CallCandidate) => void;
  torchOn: boolean;
  onToggleTorch: (next: boolean) => Promise<{ ok: boolean; active: boolean; note: string }>;
  onRunAutomation: (mode: AutomationMode) => Promise<AutomationRunResult>;
  lastAutomation: AutomationRunResult | null;
  onPrepareWhatsApp: (req: PendingWhatsAppMessage) => void;
  onRunOfflineCommand: (text: string) => Promise<string>;
}

const OWNER_NAV_ITEMS: Array<{ id: DashboardSection; label: string; icon: React.ReactNode }> = [
  { id: "home", label: "Home", icon: <Home className="w-4 h-4 shrink-0" /> },
  { id: "talk", label: "Talk to ZOYA", icon: <Mic className="w-4 h-4 shrink-0" /> },
  { id: "character", label: "AI Character", icon: <Sparkles className="w-4 h-4 shrink-0" /> },
  { id: "camera", label: "Camera", icon: <Camera className="w-4 h-4 shrink-0" /> },
  { id: "music", label: "Music", icon: <Music className="w-4 h-4 shrink-0" /> },
  { id: "calling", label: "Calling", icon: <PhoneCall className="w-4 h-4 shrink-0" /> },
  { id: "hub", label: "Smart Hub", icon: <Smartphone className="w-4 h-4 shrink-0" /> },
  { id: "smarthome", label: "Smart Home", icon: <Lightbulb className="w-4 h-4 shrink-0" /> },
  { id: "social", label: "Creator Studio", icon: <Share2 className="w-4 h-4 shrink-0" /> },
  { id: "analytics", label: "Analytics", icon: <BarChart3 className="w-4 h-4 shrink-0" /> },
  { id: "memory", label: "Memory", icon: <Brain className="w-4 h-4 shrink-0" /> },
  { id: "daily", label: "Daily Assistant", icon: <CalendarClock className="w-4 h-4 shrink-0" /> },
  { id: "privacy", label: "Privacy & ID", icon: <Shield className="w-4 h-4 shrink-0" /> },
  { id: "users", label: "User Management", icon: <Users className="w-4 h-4 shrink-0" /> },
  { id: "security", label: "Security Settings", icon: <ShieldCheck className="w-4 h-4 shrink-0" /> },
  { id: "settings", label: "Settings", icon: <Settings2 className="w-4 h-4 shrink-0" /> },
];

const GUEST_NAV_ITEMS: Array<{ id: DashboardSection; label: string; icon: React.ReactNode }> = [
  { id: "home", label: "Home", icon: <Home className="w-4 h-4 shrink-0" /> },
  { id: "talk", label: "Talk to ZOYA", icon: <Mic className="w-4 h-4 shrink-0" /> },
  { id: "character", label: "AI Character", icon: <Sparkles className="w-4 h-4 shrink-0" /> },
  { id: "camera", label: "Camera", icon: <Camera className="w-4 h-4 shrink-0" /> },
  { id: "music", label: "Music", icon: <Music className="w-4 h-4 shrink-0" /> },
  { id: "memory", label: "My Memory", icon: <Brain className="w-4 h-4 shrink-0" /> },
  { id: "daily", label: "Daily Assistant", icon: <CalendarClock className="w-4 h-4 shrink-0" /> },
  { id: "privacy", label: "Privacy & ID", icon: <Shield className="w-4 h-4 shrink-0" /> },
  { id: "settings", label: "Settings", icon: <Settings2 className="w-4 h-4 shrink-0" /> },
];

const OWNER_ONLY_SECTIONS = new Set<DashboardSection>([
  "calling",
  "hub",
  "smarthome",
  "social",
  "analytics",
  "creator",
  "projects",
  "users",
  "security",
]);

const SECTION_TITLES: Record<DashboardSection, string> = {
  home: "Home · राधे राधे",
  talk: "Talk to ZOYA",
  character: "AI Character · ज़ोया",
  camera: "Front & Back Camera",
  music: "Built-in Music Player",
  calling: "Smart Calling & Contacts",
  hub: "Smart Android Hub",
  smarthome: "Smart Home & Automation",
  social: "Creator Studio",
  analytics: "Social Analytics",
  memory: "My Memory Center",
  daily: "Daily Assistant",
  study: "Study Assistant",
  creator: "Creator Assistant",
  projects: "My Projects",
  profile: "My Profile",
  settings: "Settings & Voice",
  privacy: "Privacy Center",
  users: "User Management",
  security: "Security Settings",
};

export function ControlCenter({
  open,
  initialSection,
  onClose,
  activeProfile,
  authUser,
  onLogout,
  profiles,
  activeModel,
  guestSaveConsent,
  dataRevision,
  lastSavedAt,
  pendingMemories,
  onGuestConsentChange,
  onSelectProfile,
  onStartGuest,
  onProfilesChanged,
  onUpdateActiveProfile,
  onApproveSuggestion,
  onDismissSuggestion,
  onContinueConversation,
  onDataChanged,
  socialTab,
  socialChannel,
  voiceState = "IDLE",
  avatarMood = "auto",
  detectedEmotion,
  activeGesture = "none",
  detectedGesture = "none",
  onGestureChange,
  isLaughing = false,
  animationEnabled = true,
  onAnimationEnabledChange,
  userGaze = null,
  onAvatarMoodChange,
  getAudioLevels,
  music,
  onMusicSearch,
  onMusicSelectTrack,
  onMusicTogglePlay,
  onMusicStop,
  onMusicNext,
  onMusicPrev,
  onMusicVolume,
  onMusicToggleMute,
  onMusicPlaybackRate,
  onMusicSetSleepTimer,
  onMusicClear,
  onRequestCall,
  torchOn,
  onToggleTorch,
  onRunAutomation,
  lastAutomation,
  onPrepareWhatsApp,
  onRunOfflineCommand,
}: ControlCenterProps) {
  const [section, setSection] = useState<DashboardSection>(initialSection);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [reEnrollFaceTarget, setReEnrollFaceTarget] = useState<FaceProfile | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navQuery, setNavQuery] = useState("");

  const isOwnerAccount = Boolean(authUser && authUser.role === "owner");
  const NAV_ITEMS = isOwnerAccount ? OWNER_NAV_ITEMS : GUEST_NAV_ITEMS;

  useEffect(() => {
    if (open) {
      const next = initialSection === "talk" ? "home" : initialSection;
      setSection(!isOwnerAccount && OWNER_ONLY_SECTIONS.has(next) ? "home" : next);
      setMobileMenuOpen(false);
      setNavQuery("");
    } else {
      setReEnrollFaceTarget(null);
      setMobileMenuOpen(false);
      setNavQuery("");
    }
  }, [initialSection, open, isOwnerAccount]);

  useEffect(() => {
    if (!open || voices.length > 0) return;
    void authFetch("/api/voices")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.voices)) {
          setVoices(data.voices);
        }
      })
      .catch(() => {});
  }, [open, voices.length]);

  if (!open) return null;

  const normalizedQuery = navQuery.trim().toLowerCase();
  const filteredNavItems = normalizedQuery
    ? NAV_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          SECTION_TITLES[item.id].toLowerCase().includes(normalizedQuery) ||
          item.id.toLowerCase().includes(normalizedQuery),
      )
    : NAV_ITEMS;

  const handleNavigate = (target: DashboardSection) => {
    setMobileMenuOpen(false);
    if (target === "talk") {
      onClose();
      return;
    }
    if (!isOwnerAccount && OWNER_ONLY_SECTIONS.has(target)) {
      setSection("home");
      return;
    }
    setSection(target);
  };

  const updatePref = async (patch: Partial<UserProfile>) => {
    const updated = { ...activeProfile, ...patch };
    onUpdateActiveProfile(updated);
    if (activeProfile.role !== "guest") {
      await saveProfile(updated);
      await onProfilesChanged();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end overflow-hidden">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close dashboard"
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-sm cursor-pointer"
      />

      {/* Responsive Dashboard Drawer (full mobile sheet / tablet / spacious desktop split) */}
      <aside className="relative z-10 w-full max-w-full md:max-w-2xl lg:max-w-4xl h-dvh max-h-dvh flex flex-col lg:flex-row bg-[#0f081d]/98 backdrop-blur-2xl border-l border-amber-200/[0.12] shadow-2xl overflow-hidden min-w-0">
        {/* Desktop Permanent Sidebar Navigation (1024px+ / laptop & desktop) */}
        <nav
          aria-label="Dashboard sections"
          className="hidden lg:flex flex-col w-56 shrink-0 border-r border-white/[0.07] bg-black/25 p-3 pt-safe pb-safe gap-1 overflow-y-auto zoya-scroll min-h-0"
        >
          <div className="px-2.5 py-2 mb-1">
            <p className="font-display text-base font-semibold text-white">ZOYA AI</p>
            <p className="text-[11px] text-amber-200/80">राधे राधे</p>
          </div>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-purple-200/50" />
            <input
              type="search"
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              placeholder="मेन्यू खोजें..."
              aria-label="मेन्यू खोजें"
              className="w-full rounded-xl bg-white/[0.06] border border-white/[0.08] pl-8 pr-3 py-2 text-xs text-white placeholder:text-purple-200/45 focus:outline-none focus:border-fuchsia-400/60"
            />
          </div>
          <div className="flex-1 space-y-0.5 overflow-y-auto zoya-scroll min-h-0">
            {filteredNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors cursor-pointer ${
                  section === item.id
                    ? "bg-gradient-to-r from-fuchsia-600/35 to-pink-500/25 text-white border border-amber-200/20"
                    : "text-purple-200/65 hover:text-white hover:bg-white/[0.05]"
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
            {filteredNavItems.length === 0 && (
              <p className="px-3 py-4 text-[11px] text-purple-200/45 text-center">कोई विकल्प नहीं मिला</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => handleNavigate("profile")}
            className="mt-2 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-purple-100 cursor-pointer shrink-0"
          >
            <UserCircle className="w-4 h-4 text-amber-200 shrink-0" />
            <span className="truncate">{activeProfile.nickname || activeProfile.displayName}</span>
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="mt-1 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-xs text-rose-200 cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="truncate">Logout</span>
            </button>
          )}
        </nav>

        {/* Mobile / Tablet Slide-Over Hamburger Navigation Drawer (< 1024px) */}
        {mobileMenuOpen && (
          <div className="lg:hidden absolute inset-0 z-40 flex overflow-hidden">
            <button
              type="button"
              aria-label="मेन्यू बंद करें"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm cursor-pointer"
            />
            <nav
              aria-label="Mobile dashboard menu"
              className="relative z-10 w-[min(285px,82vw)] max-w-full h-full flex flex-col bg-[#120924] border-r border-amber-200/15 shadow-2xl pt-safe pb-safe pl-safe pr-3 gap-2 min-h-0"
            >
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-white/[0.08] shrink-0">
                <div className="min-w-0">
                  <p className="font-display text-base font-semibold text-white truncate">ZOYA AI</p>
                  <p className="text-[11px] text-amber-200/80 truncate">राधे राधे · सभी फीचर्स</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="मेन्यू बंद करें"
                  className="flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-purple-100 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="relative px-1 shrink-0">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-purple-200/50" />
                <input
                  type="search"
                  value={navQuery}
                  onChange={(e) => setNavQuery(e.target.value)}
                  placeholder="फीचर खोजें..."
                  aria-label="फीचर खोजें"
                  className="w-full rounded-xl bg-white/[0.06] border border-white/[0.1] pl-9 pr-3 py-2 text-xs text-white placeholder:text-purple-200/45 focus:outline-none focus:border-fuchsia-400/70"
                />
              </div>
              <div className="flex-1 overflow-y-auto zoya-scroll space-y-1 px-1 min-h-0">
                {filteredNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors cursor-pointer ${
                      section === item.id
                        ? "bg-gradient-to-r from-fuchsia-600/80 to-pink-600/70 text-white border border-amber-200/20"
                        : "text-purple-100/80 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
                {filteredNavItems.length === 0 && (
                  <p className="px-3 py-4 text-[11px] text-purple-200/45 text-center">कोई विकल्प नहीं मिला</p>
                )}
              </div>
              <div className="border-t border-white/[0.08] pt-2 px-1 shrink-0 space-y-1.5">
                <button
                  type="button"
                  onClick={() => handleNavigate("profile")}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs text-white cursor-pointer"
                >
                  <UserCircle className="w-4 h-4 text-amber-200 shrink-0" />
                  <span className="truncate">{activeProfile.displayName}</span>
                </button>
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-xs text-rose-200 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span className="truncate">Logout</span>
                  </button>
                )}
              </div>
            </nav>
          </div>
        )}

        {/* Main Panel Area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
          {/* Header (Mobile Hamburger + Title + Profile Icon + Close) */}
          <div className="flex items-center justify-between gap-2 px-3 sm:px-5 pt-safe pb-3 border-b border-white/[0.08] shrink-0 min-w-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="मेन्यू खोलें"
                title="Menu"
                className="lg:hidden flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.1] text-white cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-sm sm:text-lg font-semibold text-white truncate leading-tight">
                  {SECTION_TITLES[section]}
                </h2>
                <p className="text-[11px] sm:text-xs text-purple-200/55 truncate">
                  {activeProfile.nickname || activeProfile.displayName} · राधे राधे
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleNavigate("profile")}
                aria-label="प्रोफ़ाइल खोलें"
                title="Profile"
                className="lg:hidden flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-amber-200/15 text-amber-100 cursor-pointer shrink-0"
              >
                <UserCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="बंद करें"
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-purple-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Quick Horizontal Section Bar (secondary shortcut; Hamburger holds full list + Search) */}
          <div className="lg:hidden flex items-center gap-1.5 px-3 sm:px-5 py-2 border-b border-white/[0.07] overflow-x-auto zoya-scroll shrink-0 min-w-0">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  section === item.id
                    ? "bg-gradient-to-r from-fuchsia-600/80 to-pink-600/80 text-white"
                    : "bg-white/[0.05] text-purple-200/75"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden zoya-scroll px-3.5 sm:px-5 py-4 sm:py-5 pb-safe min-w-0 min-h-0">
            {section === "home" && (
              <HomeDashboardPanel
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                onNavigate={handleNavigate}
              />
            )}

            {section === "memory" && (
              <MemoryHistoryPanel
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                lastSavedAt={lastSavedAt}
                pendingMemories={pendingMemories}
                onApproveSuggestion={onApproveSuggestion}
                onDismissSuggestion={onDismissSuggestion}
                onContinueConversation={async (c) => {
                  onClose();
                  await onContinueConversation(c);
                }}
                onUpdateActiveProfile={onUpdateActiveProfile}
                onProfilesChanged={onProfilesChanged}
                onDataChanged={onDataChanged}
                onOpenCamera={() => {
                  setReEnrollFaceTarget(null);
                  setSection("camera");
                }}
                onReEnrollFace={(face) => {
                  setReEnrollFaceTarget(face);
                  setSection("camera");
                }}
              />
            )}

            {section === "profile" && (
              <ProfilePanel
                activeProfile={activeProfile}
                authUser={authUser}
                onLogout={onLogout}
                profiles={profiles}
                guestSaveConsent={guestSaveConsent}
                onGuestConsentChange={onGuestConsentChange}
                onSelectProfile={onSelectProfile}
                onStartGuest={onStartGuest}
                onProfilesChanged={onProfilesChanged}
                onUpdateActiveProfile={onUpdateActiveProfile}
              />
            )}

            {section === "camera" && (
              <CameraVisionPanel
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                onDataChanged={onDataChanged}
                reEnrollTarget={reEnrollFaceTarget}
                onClearReEnrollTarget={() => setReEnrollFaceTarget(null)}
              />
            )}

            {section === "daily" && (
              <DailyAssistantPanel
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                onDataChanged={onDataChanged}
              />
            )}

            {section === "study" && (
              <SpecializedAssistantPanel
                mode="study"
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                onDataChanged={onDataChanged}
              />
            )}

            {section === "creator" && isOwnerAccount && (
              <SpecializedAssistantPanel
                mode="creator"
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                onDataChanged={onDataChanged}
              />
            )}

            {section === "character" && (
              <div className="flex flex-col items-center gap-5 py-2">
                <ZoyaAvatar
                  state={voiceState}
                  mood={avatarMood}
                  emotion={detectedEmotion}
                  gesture={activeGesture !== "none" ? activeGesture : detectedGesture}
                  isLaughing={isLaughing}
                  animationEnabled={animationEnabled}
                  userGaze={userGaze}
                  getAudioLevels={getAudioLevels}
                  size="showcase"
                />
                <div className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-white">हाव-भाव चुनें (Gestures)</p>
                    <button
                      type="button"
                      onClick={() => onAnimationEnabledChange?.(!animationEnabled)}
                      className={`rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer transition ${
                        animationEnabled
                          ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
                          : "border-white/15 bg-white/[0.05] text-zinc-300"
                      }`}
                    >
                      Animation: {animationEnabled ? "ON" : "OFF"}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: "none", label: "ऑटो" },
                        { id: "namaste", label: "नमस्ते 🙏" },
                        { id: "heart", label: "खुशी ❤️" },
                        { id: "thinking", label: "सोचना 🤔" },
                        { id: "thanks", label: "धन्यवाद" },
                        { id: "bye", label: "अलविदा 👋" },
                        { id: "cheer", label: "उत्साह 🎉" },
                        { id: "wink", label: "विंक 😉" },
                      ] as const
                    ).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onGestureChange?.(g.id)}
                        className={`rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                          activeGesture === g.id
                            ? "border-amber-300/70 bg-amber-400/20 text-white"
                            : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]"
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                  <div className="pt-1">
                    <p className="text-xs font-semibold text-white mb-2">चेहरे के भाव (Expression Mode)</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: "auto", label: "ऑटो (वॉइस)" },
                          { id: "happiness", label: "खुश 😊" },
                          { id: "excitement", label: "उत्साहित ✨" },
                          { id: "calmness", label: "शांत 🌸" },
                          { id: "serious", label: "गंभीर" },
                          { id: "surprise", label: "हैरान 😮" },
                          { id: "confusion", label: "जिज्ञासु 🤔" },
                          { id: "sadness", label: "सहानुभूति" },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onAvatarMoodChange?.(m.id)}
                          className={`rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                            avatarMood === m.id
                              ? "border-pink-400/60 bg-pink-500/20 text-white"
                              : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-400">
                    यह <strong className="text-pink-200">बैकग्राउंड-रिमूव्ड 9-पोज़ ट्रांसपेरेंट एटलस + Three.js 2.5D रियल-टाइम रिग</strong> आपके अपलोड किए गए ज़ोया कैरेक्टर पर चलता है — स्मूद क्रॉस-फ़ेड, असली आँख झपकना, साँस लेना, सिर हिलाना, आई-कॉन्टैक्ट, हाव-भाव और लाइव ऑडियो लिप-सिंक के साथ।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-600 to-fuchsia-600 px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                  सीधे ज़ोया से बात करें
                </button>
              </div>
            )}

            {section === "music" && (
              <MusicPlayerPanel
                music={music}
                onSearch={onMusicSearch}
                onSelectTrack={onMusicSelectTrack}
                onTogglePlay={onMusicTogglePlay}
                onStop={onMusicStop}
                onNext={onMusicNext}
                onPrev={onMusicPrev}
                onVolumeChange={onMusicVolume}
                onToggleMute={onMusicToggleMute}
                onPlaybackRateChange={onMusicPlaybackRate}
                onSetSleepTimer={onMusicSetSleepTimer}
                onClearPlayer={onMusicClear}
              />
            )}

            {section === "calling" && isOwnerAccount && (
              <CallingPanel
                activeProfile={activeProfile}
                dataRevision={dataRevision}
                onDataChanged={onDataChanged}
                onRequestCall={onRequestCall}
              />
            )}

            {section === "hub" && isOwnerAccount && (
              <AndroidControlPanel
                activeProfile={activeProfile}
                dataRevision={dataRevision}
                torchOn={torchOn}
                onToggleTorch={onToggleTorch}
                onRunAutomation={onRunAutomation}
                lastAutomation={lastAutomation}
                onPrepareWhatsApp={onPrepareWhatsApp}
                onDataChanged={onDataChanged}
                onRunOfflineCommand={onRunOfflineCommand}
              />
            )}

            {section === "smarthome" && isOwnerAccount && (
              <SmartHomePanel
                activeProfile={activeProfile}
                dataRevision={dataRevision}
                onDataChanged={onDataChanged}
              />
            )}

            {section === "social" && isOwnerAccount && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSection("creator")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-purple-100 hover:bg-white/[0.08] cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />
                    Creator Script & Ideas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection("projects")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-purple-100 hover:bg-white/[0.08] cursor-pointer"
                  >
                    <FolderKanban className="h-3.5 w-3.5 text-emerald-300" />
                    My Projects
                  </button>
                </div>
                <SocialManagerPanel
                  activeProfile={activeProfile}
                  initialTab={socialTab}
                  requestedChannel={socialChannel}
                  draftRefreshTick={dataRevision}
                />
              </div>
            )}

            {section === "analytics" && isOwnerAccount && (
              <AnalyticsDashboardPanel onNavigate={handleNavigate} />
            )}

            {section === "projects" && isOwnerAccount && (
              <ProjectsPanel
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                onDataChanged={onDataChanged}
              />
            )}

            {section === "users" && isOwnerAccount && <UserManagementPanel />}

            {section === "security" && isOwnerAccount && <SecuritySettingsPanel />}

            {section === "privacy" && (
              <PrivacyCenterPanel
                activeProfile={activeProfile}
                guestSaveConsent={guestSaveConsent}
                dataRevision={dataRevision}
                onUpdateActiveProfile={onUpdateActiveProfile}
                onProfilesChanged={onProfilesChanged}
                onDataChanged={onDataChanged}
                onOpenCamera={() => {
                  setReEnrollFaceTarget(null);
                  setSection("camera");
                }}
                onReEnrollFace={(face) => {
                  setReEnrollFaceTarget(face);
                  setSection("camera");
                }}
              />
            )}

            {section === "settings" && (
              <div className="space-y-5">
                {/* Quick access to Profile, Study, Projects & Privacy (preserved) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: "profile" as DashboardSection, label: "Profile", icon: <UserCircle className="w-4 h-4 text-amber-200" /> },
                    { id: "study" as DashboardSection, label: "Study", icon: <BookOpen className="w-4 h-4 text-sky-300" /> },
                    { id: "projects" as DashboardSection, label: "Projects", icon: <FolderKanban className="w-4 h-4 text-emerald-300" /> },
                    { id: "privacy" as DashboardSection, label: "Privacy", icon: <Shield className="w-4 h-4 text-pink-300" /> },
                  ].map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSection(q.id)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] px-3 py-2.5 text-xs font-medium text-white cursor-pointer"
                    >
                      {q.icon}
                      {q.label}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-purple-100/85">
                    जोया की सिंथेटिक आवाज़ (Youthful Synthetic Voice)
                  </label>
                  <select
                    value={activeProfile.voiceName || DEFAULT_VOICE_ID}
                    onChange={(e) => void updatePref({ voiceName: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#190f2f] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-fuchsia-400"
                  >
                    {(voices.length > 0
                      ? voices
                      : [
                          {
                            id: "Leda",
                            name: "Leda (Youthful & Sweet)",
                            description: "Soft, innocent youthful synthetic female voice",
                            gender: "female",
                          },
                          {
                            id: "Aoede",
                            name: "Aoede",
                            description: "Light, gentle conversational voice",
                            gender: "female",
                          },
                          {
                            id: "Zephyr",
                            name: "Zephyr",
                            description: "Bright, cheerful friendly voice",
                            gender: "female",
                          },
                        ]
                    ).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} — {v.description}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-purple-200/50">
                    यह एक सुरक्षित सिंथेटिक युवा आवाज़ है (लगभग 16 वर्षीय काल्पनिक किरदार जैसा कोमल
                    स्वर)। किसी असली व्यक्ति की आवाज़ की नकल नहीं की जाती।
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs text-purple-100/85">भाषा (Language)</label>
                    <select
                      value={activeProfile.preferredLanguage}
                      onChange={(e) =>
                        void updatePref({ preferredLanguage: e.target.value as LanguagePreference })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#190f2f] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-fuchsia-400"
                    >
                      <option value="hindi_awadhi">हिंदी व अवधी (मुख्य · Auto)</option>
                      <option value="hindi">केवल सरल हिंदी</option>
                      <option value="awadhi">केवल अवधी (ग्रामीण शैली)</option>
                      <option value="hinglish">हल्की बोलचाल हिंदी</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-purple-100/85">स्वभाव (Tone)</label>
                    <select
                      value={activeProfile.personalityTone}
                      onChange={(e) =>
                        void updatePref({ personalityTone: e.target.value as PersonalityTone })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#190f2f] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-fuchsia-400"
                    >
                      <option value="warm">मीठी व अपनापन भरी</option>
                      <option value="playful">चंचल व हँसमुख</option>
                      <option value="calm">शांत व भक्तिमय</option>
                      <option value="focused">सरल व केंद्रित</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-purple-100/85">
                      <Volume2 className="w-3.5 h-3.5" />
                      स्पीकर वॉल्यूम
                    </span>
                    <span className="tabular-nums text-purple-200/70">
                      {Math.round((activeProfile.outputVolume ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={activeProfile.outputVolume ?? 1}
                    onChange={(e) => void updatePref({ outputVolume: Number(e.target.value) })}
                    className="w-full accent-pink-500 cursor-pointer"
                  />
                </div>

                {/* Voice Speed & Pitch Controls (ZOYA Personal Voice Identity) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-purple-100/85">बोलने की गति (Speed)</span>
                      <span className="tabular-nums text-amber-200">
                        {(activeProfile.voiceSpeed ?? 1).toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={activeProfile.voiceSpeed ?? 1}
                      onChange={(e) => void updatePref({ voiceSpeed: Number(e.target.value) })}
                      className="w-full accent-fuchsia-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-purple-100/85">आवाज़ की पिच (Pitch)</span>
                      <span className="tabular-nums text-amber-200">
                        {(activeProfile.voicePitch ?? 0) > 0
                          ? `+${(activeProfile.voicePitch ?? 0).toFixed(1)}`
                          : (activeProfile.voicePitch ?? 0).toFixed(1)}{" "}
                        st
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-3}
                      max={3}
                      step={0.5}
                      value={activeProfile.voicePitch ?? 0}
                      onChange={(e) => void updatePref({ voicePitch: Number(e.target.value) })}
                      className="w-full accent-sky-500 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Proactive Briefing / Reminders Toggle (K) */}
                <label className="flex items-start justify-between gap-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3.5 cursor-pointer">
                  <div>
                    <p className="text-xs font-semibold text-white">सक्रिय (Proactive) दैनिक सुझाव</p>
                    <p className="text-[11px] text-purple-200/55 mt-0.5 leading-snug">
                      होम स्क्रीन पर आपके लंबित कार्य व प्रोजेक्ट्स का छोटा सारांश दिखाएँ (कोई गुप्त ऑडियो रिकॉर्डिंग नहीं)।
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={activeProfile.proactiveNotificationsEnabled !== false}
                    onChange={(e) => void updatePref({ proactiveNotificationsEnabled: e.target.checked })}
                    className="mt-1 accent-pink-500 w-4 h-4 shrink-0"
                  />
                </label>

                <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 text-xs text-purple-200/65 space-y-1.5 leading-relaxed">
                  <p className="text-white font-medium">मॉडल व तकनीक जानकारी</p>
                  <p>
                    लाइव वॉइस मॉडल: <span className="text-amber-200 font-mono">{activeModel}</span>{" "}
                    (16kHz इनपुट / 24kHz आउटपुट PCM)।
                  </p>
                  <p>
                    मेमोरी, विज़न और असिस्टेंट: <span className="text-white font-mono">gemini-helium</span>।
                  </p>
                  <p>क्रिएटर व ओनर: छोटू तिवारी · तकनीक: Google Gemini।</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
