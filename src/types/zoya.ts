export type VoiceAssistantState =
  | "IDLE"
  | "CONNECTING"
  | "LISTENING"
  | "THINKING"
  | "SPEAKING"
  | "ERROR";

export type UserRole = "owner" | "friend" | "guest";

export type LanguagePreference =
  | "hindi_awadhi"
  | "hindi"
  | "awadhi"
  | "hinglish"
  | "english"
  | "auto";

export type PersonalityTone = "warm" | "playful" | "calm" | "focused";

export type MemoryCategory =
  | "user_profile"
  | "family"
  | "friends"
  | "education_studies"
  | "daily_routine"
  | "personality"
  | "emotional_preferences"
  | "relationship_private"
  | "food_music_prefs"
  | "creator_goals"
  | "social_media_accounts"
  | "dreams_goals"
  | "village_info"
  | "zoya_project"
  | "name_preferences"
  | "friends_family"
  | "important_conversations"
  | "projects_dev"
  | "likes_dislikes"
  | "important_dates"
  | "previous_decisions"
  | "ongoing_tasks"
  | "communication_prefs";

export const MEMORY_CATEGORY_META: Array<{ value: MemoryCategory; label: string; ownerPrivate?: boolean }> = [
  { value: "user_profile", label: "व्यक्तिगत पहचान (Personal Identity)" },
  { value: "family", label: "परिवार (Family)" },
  { value: "friends", label: "दोस्त (Friends)" },
  { value: "education_studies", label: "पढ़ाई (Education)" },
  { value: "daily_routine", label: "दिनचर्या (Daily Routine)" },
  { value: "personality", label: "व्यक्तित्व व स्वभाव (Personality)" },
  { value: "emotional_preferences", label: "भावनात्मक समझ (Emotional Preferences)" },
  { value: "relationship_private", label: "निजी संबंध (Private Relationship)", ownerPrivate: true },
  { value: "food_music_prefs", label: "खान-पान व संगीत (Food & Music)" },
  { value: "creator_goals", label: "क्रिएटर प्रोफ़ाइल (Creator Profile)" },
  { value: "social_media_accounts", label: "सोशल मीडिया अकाउंट (Social Media)" },
  { value: "dreams_goals", label: "सपने व लक्ष्य (Dreams & Goals)" },
  { value: "village_info", label: "गाँव की जानकारी (Village Info)" },
  { value: "zoya_project", label: "ZOYA AI प्रोजेक्ट (Project Info)" },
  { value: "name_preferences", label: "नाम व पसंद (Name & Prefs)" },
  { value: "friends_family", label: "दोस्त व परिवार (अन्य)" },
  { value: "important_conversations", label: "ज़रूरी बातचीत (Conversations)" },
  { value: "projects_dev", label: "प्रोजेक्ट्स (Projects & Dev)" },
  { value: "likes_dislikes", label: "पसंद व नापसंद (Likes & Dislikes)" },
  { value: "important_dates", label: "महत्वपूर्ण तिथियाँ (Dates)" },
  { value: "previous_decisions", label: "पिछले निर्णय (Decisions)" },
  { value: "ongoing_tasks", label: "चालू काम (Ongoing Tasks)" },
  { value: "communication_prefs", label: "बातचीत शैली (Communication)" },
];

export type DashboardSection =
  | "home"
  | "talk"
  | "character"
  | "camera"
  | "music"
  | "calling"
  | "hub"
  | "smarthome"
  | "social"
  | "analytics"
  | "memory"
  | "daily"
  | "study"
  | "creator"
  | "projects"
  | "profile"
  | "settings"
  | "privacy"
  | "users"
  | "security";

export interface UserProfile {
  id: string;
  role: UserRole;
  displayName: string;
  nickname?: string;
  label?: string;
  photoDataUrl?: string;
  preferredLanguage: LanguagePreference;
  voiceName: string;
  personalityTone: PersonalityTone;
  outputVolume: number; // 0 to 1
  voiceSpeed?: number; // 0.75 to 1.35 (default 1.0)
  voicePitch?: number; // -3 to +3 semitones (default 0)
  autoSaveConversations: boolean;
  saveTranscriptions: boolean;
  allowAudioStorage: boolean; // Always false by default
  autoExtractMemories: boolean;
  memoryPaused: boolean;
  requireConsentForSensitiveMemory: boolean;
  proactiveNotificationsEnabled?: boolean;
  faceRecognitionPaused?: boolean;
  voiceRecognitionPaused?: boolean;
  pinSalt?: string;
  pinHash?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryItem {
  id: string;
  userId: string;
  category: MemoryCategory;
  content: string;
  sensitivity: "normal" | "sensitive";
  approved: boolean;
  source: "auto" | "voice_tool" | "manual";
  sourceConversationId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectItem {
  id: string;
  userId: string;
  name: string;
  description: string;
  status: "planning" | "active" | "paused" | "completed";
  progress: number; // 0..100
  currentStage: string;
  nextStep: string;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  summary: string;
  dateKey: string; // YYYY-MM-DD
  startedAt: number;
  updatedAt: number;
  messageCount: number;
  continuedFromId?: string;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: "user" | "assistant" | "tool";
  text: string;
  sequence: number;
  timestamp: number;
  toolName?: string;
  toolData?: Record<string, unknown>;
}

export interface ReminderItem {
  id: string;
  userId: string;
  type: "reminder" | "note" | "task";
  title: string;
  whenText?: string;
  done: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PendingMemorySuggestion {
  id: string;
  toolCallId?: string;
  category: MemoryCategory;
  content: string;
  sensitivity: "normal" | "sensitive";
  createdAt: number;
}

export interface ToolActivityItem {
  id: string;
  name: string;
  status: "running" | "done" | "error";
  summary: string;
  timestamp: number;
  url?: string;
  sources?: Array<{ url: string; title?: string }>;
  weather?: {
    location: string;
    temperatureC: number;
    feelsLikeC: number;
    humidity: number;
    windKmh: number;
    condition: string;
  };
}

export interface VoiceOption {
  id: string;
  name: string;
  description: string;
  gender: string;
  languageCode?: string;
}

export type SaveSyncStatus = "idle" | "saving" | "saved" | "retrying" | "error" | "temporary" | "paused";

export const OWNER_PROFILE_ID = "owner_chhotu";
export const CREATOR_NAME = "Chhotu Tiwari";
export const APP_NAME = "ZOYA AI";
export const APP_TAGLINE = "राधे राधे · आपकी प्यारी AI साथी";
export const APP_GREETING = "राधे राधे! आपका स्वागत है। बताइए, आज मैं आपकी क्या मदद करूँ?";
export const DEFAULT_VOICE_ID = "Leda";

/* ---------- Social Media Manager Types ---------- */

export type SocialPlatform = "youtube" | "instagram";
export type SocialTab = "accounts" | "publish" | "comments" | "analytics" | "agent";

export interface SocialPresetChannel {
  presetId: string;
  platform: SocialPlatform;
  displayName: string;
  expectedHandle: string;
  niche: string;
  defaultTone: string;
}

export interface SocialConnectedYouTube {
  id: string;
  platform: "youtube";
  channelId: string;
  channelUrl?: string;
  title: string;
  handle: string;
  avatarUrl?: string;
  subscriberCount?: number;
  videoCount?: number;
  viewCount?: number;
  connectedAt: number;
  presetId?: string;
}

export interface SocialConnectedInstagram {
  id: string;
  platform: "instagram";
  igUserId: string;
  pageId: string;
  pageName?: string;
  username: string;
  profileUrl?: string;
  name: string;
  avatarUrl?: string;
  followersCount?: number;
  mediaCount?: number;
  connectedAt: number;
  presetId?: string;
}

export interface SocialStatusResponse {
  youtubeConfigured: boolean;
  instagramConfigured: boolean;
  callbackUrls: {
    youtube: string;
    instagram: string;
  };
  presets: SocialPresetChannel[];
  connected: {
    youtube: SocialConnectedYouTube[];
    instagram: SocialConnectedInstagram[];
  };
  notes: {
    youtube: string;
    instagram: string;
  };
}

export interface SocialContentDraft {
  id: string;
  userId: string;
  platform: SocialPlatform;
  channelName: string;
  format: "video" | "short" | "reel" | "image";
  title: string;
  description: string;
  caption: string;
  tags: string[];
  hashtags: string[];
  mediaUrl?: string;
  privacyStatus?: "private" | "unlisted" | "public";
  scheduledFor?: string;
  status: "draft" | "pending_approval" | "scheduled" | "published" | "failed";
  publishedUrl?: string;
  errorNote?: string;
  source: "manual" | "voice" | "agent";
  createdAt: number;
  updatedAt: number;
}

export interface SocialActivityLog {
  id: string;
  userId: string;
  platform: SocialPlatform | "all";
  channelName: string;
  action: string;
  status: "pending_approval" | "completed" | "info" | "error";
  createdAt: number;
}

export interface SocialCommentItem {
  id: string;
  threadId: string;
  platform: SocialPlatform;
  accountId: string;
  accountName: string;
  videoId?: string;
  mediaId?: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  likeCount: number;
  replyCount: number;
  publishedAt?: string;
  category?: "praise" | "question" | "suggestion" | "spam" | "unwanted" | "neutral";
  isFlagged?: boolean;
  flagReason?: string;
  suggestedReply?: string;
}

export interface SocialAgentPlan {
  summary: string;
  recommendedChannel: string;
  recommendedTopic: string;
  dailyTasks: Array<{
    channel: string;
    platform: SocialPlatform;
    action: string;
    priority: "high" | "medium" | "low";
    requiresApproval: boolean;
  }>;
  analyticsInsight: string;
  generatedAt: number;
}

/* ---------- Music Player, Camera & Animated Avatar Types ---------- */

export type CameraFacing = "user" | "environment";
export type AvatarEmotion =
  | "happiness"
  | "sadness"
  | "surprise"
  | "confusion"
  | "excitement"
  | "calmness"
  | "serious";
export type AvatarGesture =
  | "none"
  | "namaste"
  | "thanks"
  | "bye"
  | "wave"
  | "heart"
  | "thinking"
  | "cheer"
  | "wink";
export type AvatarMood = "auto" | "happy" | "calm" | "concerned" | AvatarEmotion;

export interface MusicTrack {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  duration: string;
  thumbnailUrl: string;
  embedUrl: string;
  watchUrl: string;
  embeddable: boolean;
  source: "youtube_data_api" | "youtube_public_search";
}

export interface UnifiedAnalyticsResponse {
  period: "daily" | "weekly" | "monthly";
  range: { startDate: string; endDate: string };
  anyConnected: boolean;
  totals: {
    views: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    subscribers: number | null;
    followers: number | null;
    reach: number | null;
    impressions: number | null;
  };
  youtube: Array<
    SocialConnectedYouTube & {
      periodViews: number | null;
      periodLikes: number | null;
      periodComments: number | null;
      periodShares: number | null;
      watchMinutes: number | null;
      dailySeries: Array<{ date: string; views: number }>;
    }
  >;
  instagram: Array<
    SocialConnectedInstagram & {
      periodReach: number | null;
      periodImpressions: number | null;
      recentLikes: number;
      recentComments: number;
    }
  >;
  topContent: Array<{
    platform: SocialPlatform;
    accountName: string;
    title: string;
    views: number | null;
    likes: number | null;
    comments: number | null;
    url?: string;
    thumbnailUrl?: string;
  }>;
  notes: string[];
}

/* ---------- Smart Camera, Face Recognition & Visual Memory Types ---------- */

export type FaceRelationship = "owner" | "friend" | "family" | "colleague" | "other";

export interface FaceProfile {
  id: string;
  ownerUserId: string; // Isolated per active ZOYA account profile
  personName: string;
  nickname?: string;
  relationship: FaceRelationship;
  isOwner: boolean;
  consentGiven: boolean;
  consentTimestamp: number;
  notes?: string;
  /** Multiple 128-d on-device face embedding descriptors (stored purely locally in IndexedDB) */
  descriptors: number[][];
  /** Optional small cropped face thumbnail stored strictly locally after consent */
  thumbnailDataUrl?: string;
  sampleCount: number;
  lastSeenAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface FaceDetectionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FaceMatchStatus = "matched" | "uncertain" | "unknown";

export interface FaceMatchResult {
  status: FaceMatchStatus;
  box: FaceDetectionBox;
  descriptor: number[];
  profile?: FaceProfile;
  /** Best Euclidean distance (lower is closer; <= 0.46 is reliable match) */
  distance?: number;
  /** 0..100 estimated similarity percentage for UI transparency */
  confidence?: number;
}

export interface PendingFaceEnrollRequest {
  id: string;
  toolCallId?: string;
  personName: string;
  relationship: FaceRelationship;
  isOwner: boolean;
  notes?: string;
  createdAt: number;
}

/* ---------- Smart Music Control & Calling Types ---------- */

export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export type MusicControlAction =
  | "play"
  | "pause"
  | "resume"
  | "stop"
  | "next"
  | "prev"
  | "speed_set"
  | "speed_up"
  | "speed_down"
  | "speed_normal"
  | "volume_set"
  | "volume_up"
  | "volume_down"
  | "mute"
  | "unmute"
  | "close"
  | "open_player";

export interface MusicControlCommand {
  action: MusicControlAction;
  speed?: number;
  volume?: number;
  delta?: number;
}

export interface MusicControlResult {
  ok: boolean;
  action: string;
  hasTrack: boolean;
  isPlaying: boolean;
  playbackRate: PlaybackSpeed;
  volume: number;
  isMuted: boolean;
  availableRates?: number[];
  note?: string;
}

export interface ContactEntry {
  id: string;
  userId: string;
  name: string;
  relationship?: string;
  phone: string;
  source: "manual" | "device_picker";
  createdAt: number;
  updatedAt: number;
}

export interface CallLogEntry {
  id: string;
  userId: string;
  contactName: string;
  phone: string;
  status: "dialer_opened" | "cancelled";
  source: "voice" | "manual";
  timestamp: number;
}

export interface CallCandidate {
  id?: string;
  name: string;
  relationship?: string;
  phone: string;
}

export interface PendingCallConfirmation {
  id: string;
  toolCallId?: string;
  query?: string;
  selected?: CallCandidate;
  candidates: CallCandidate[];
  createdAt: number;
}

/* ---------- Smart Android Hub, WhatsApp, Calendar, Timers & Automation ---------- */

export interface CalendarEventItem {
  id: string;
  userId: string;
  title: string;
  dateKey: string; // YYYY-MM-DD (IST)
  timeText?: string; // HH:mm optional
  category: "event" | "birthday" | "study" | "creator" | "medicine" | "task";
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TimerAlarmItem {
  id: string;
  userId: string;
  kind: "timer" | "alarm";
  label: string;
  targetAt: number; // epoch ms
  durationSec?: number;
  timeHHMM?: string; // e.g. "06:30"
  active: boolean;
  fired: boolean;
  createdAt: number;
}

export interface PendingWhatsAppMessage {
  id: string;
  toolCallId?: string;
  query?: string;
  message: string;
  selected?: CallCandidate;
  candidates: CallCandidate[];
  createdAt: number;
}

export type AutomationMode = "creator" | "study" | "good_night";

export interface AutomationStepResult {
  label: string;
  status: "completed" | "needs_action" | "unavailable_in_browser";
  detail: string;
}

export interface AutomationRunResult {
  mode: AutomationMode;
  title: string;
  steps: AutomationStepResult[];
  startedAt: number;
}

export interface DeviceHealthSnapshot {
  checkedAt: number;
  online: boolean;
  connectionType: string | null;
  batteryLevel: number | null; // 0..100
  batteryCharging: boolean | null;
  storageUsedMb: number | null;
  storageQuotaMb: number | null;
  deviceMemoryGb: number | null;
  micPermission: PermissionState | "unknown";
  cameraPermission: PermissionState | "unknown";
  notificationPermission: NotificationPermission | "unsupported";
  torchSupported: boolean;
}

export type HistoryTimeframe = "all" | "yesterday" | "last_week" | "last_month" | "last_year";

export interface AuditLogEntry {
  id: string;
  userId: string;
  action: string;
  detail: string;
  status: "allowed" | "confirmed" | "cancelled" | "blocked";
  timestamp: number;
}

export type SmartDeviceKind = "light" | "plug" | "fan" | "automation";

export interface SmartHomeDevice {
  id: string;
  name: string;
  kind: SmartDeviceKind;
  room: string;
  entityId: string; // e.g. light.study_room or switch.fan_1
  lastKnownState: "unknown" | "on" | "off";
  requiresConfirmation: boolean;
}

export interface SmartHomeConfig {
  bridgeType: "none" | "home_assistant";
  baseUrl: string; // Optional user-provided HTTPS Home Assistant URL
  devices: SmartHomeDevice[];
  updatedAt: number;
}

/* ---------- Smart Voice Recognition (Speaker Identity) & Combined Identity ---------- */

export interface VoiceProfile {
  id: string;
  ownerUserId: string; // Strictly isolated per active ZOYA account profile
  personName: string;
  nickname?: string;
  relationship: FaceRelationship;
  isOwner: boolean;
  consentGiven: boolean;
  consentTimestamp: number;
  notes?: string;
  /** Compact L2-normalized 20-d acoustic spectral+pitch speaker embeddings (local IndexedDB only) */
  embeddings: number[][];
  /** Mean fundamental frequency in Hz across voiced enrollment frames */
  meanF0Hz: number;
  sampleCount: number;
  lastSeenAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type SpeakerMatchStatus = "matched" | "uncertain" | "unknown" | "owner_mismatch" | "unclear";

export interface SpeakerMatchResult {
  status: SpeakerMatchStatus;
  profile?: VoiceProfile;
  similarity?: number; // 0..100 cosine similarity estimate
  meanF0Hz?: number;
  voicedSeconds?: number;
  messageHi: string;
}

export type CombinedIdentityStatus =
  | "both_match"
  | "mismatch"
  | "face_only"
  | "voice_only"
  | "unknown_both"
  | "uncertain"
  | "none";

export interface CombinedIdentityResult {
  status: CombinedIdentityStatus;
  faceStatus: FaceMatchStatus | "unavailable" | "paused";
  voiceStatus: SpeakerMatchStatus | "unavailable" | "paused";
  faceName?: string;
  voiceName?: string;
  isOwnerFace?: boolean;
  isOwnerVoice?: boolean;
  summaryHi: string;
  checkedAt: number;
}

export interface RecognitionHistoryEntry {
  id: string;
  userId: string;
  modality: "face" | "voice" | "combined";
  status: string;
  personName?: string;
  detail: string;
  confidence?: number;
  timestamp: number;
}

