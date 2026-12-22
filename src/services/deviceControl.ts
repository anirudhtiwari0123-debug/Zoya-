import type { DeviceHealthSnapshot } from "../types/zoya";
import { sanitizePhoneNumber } from "./phoneUtils";

/* ---------- Real Torch / Flashlight Control (Android Chrome Camera LED) ---------- */

let activeTorchStream: MediaStream | null = null;
let torchOnState = false;

export function isTorchActive(): boolean {
  return torchOnState && Boolean(activeTorchStream);
}

export async function setTorchEnabled(enabled: boolean): Promise<{
  ok: boolean;
  active: boolean;
  note: string;
}> {
  if (!enabled) {
    if (activeTorchStream) {
      for (const track of activeTorchStream.getTracks()) {
        try {
          await track.applyConstraints({
            advanced: [{ torch: false } as MediaTrackConstraintSet],
          });
        } catch {
          // ignore constraint release errors
        }
        track.stop();
      }
      activeTorchStream = null;
    }
    torchOnState = false;
    return {
      ok: true,
      active: false,
      note: "टॉर्च बंद कर दी गई है।",
    };
  }

  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      active: false,
      note: "इस ब्राउज़र/डिवाइस में टॉर्च API उपलब्ध नहीं है। Android Chrome पर आज़माएं।",
    };
  }

  try {
    if (!activeTorchStream) {
      activeTorchStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
    }
    const track = activeTorchStream.getVideoTracks()[0];
    if (!track) {
      throw new Error("बैक कैमरा उपलब्ध नहीं है।");
    }
    const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & {
      torch?: boolean;
    };
    if (!caps.torch) {
      track.stop();
      activeTorchStream = null;
      torchOnState = false;
      return {
        ok: false,
        active: false,
        note: "इस डिवाइस या ब्राउज़र पर LED टॉर्च कंट्रोल उपलब्ध नहीं है (Android फ़ोन के बैक कैमरे में ही यह काम करता है)।",
      };
    }

    await track.applyConstraints({
      advanced: [{ torch: true } as MediaTrackConstraintSet],
    });
    torchOnState = true;
    return {
      ok: true,
      active: true,
      note: "टॉर्च चालू कर दी गई है। बंद करने के लिए 'टॉर्च बंद करो' बोलें।",
    };
  } catch (err) {
    if (activeTorchStream) {
      activeTorchStream.getTracks().forEach((t) => t.stop());
      activeTorchStream = null;
    }
    torchOnState = false;
    const msg =
      err instanceof Error && /denied|permission/i.test(err.message)
        ? "टॉर्च चालू करने के लिए कैमरा अनुमति की आवश्यकता है।"
        : "टॉर्च चालू नहीं हो सकी — कृपया किसी दूसरे कैमरा ऐप को बंद करके फिर कोशिश करें।";
    return { ok: false, active: false, note: msg };
  }
}

/* ---------- Official WhatsApp Deep Link Builder ---------- */

export function buildWhatsAppUri(rawPhone: string, message: string): string | null {
  const clean = sanitizePhoneNumber(rawPhone);
  if (!clean) return null;
  let waDigits = clean.replace(/^\+/, "");
  // For standard 10-digit Indian mobile numbers without country code, prefix 91
  if (/^[6-9]\d{9}$/.test(waDigits)) {
    waDigits = `91${waDigits}`;
  }
  const encodedText = encodeURIComponent(message.trim().slice(0, 1500));
  return `https://wa.me/${waDigits}?text=${encodedText}`;
}

export function buildWhatsAppShareTextUri(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message.trim().slice(0, 1500))}`;
}

/* ---------- Safe External App & Android Settings Resolver ---------- */

export type ExternalAppTarget =
  | "youtube"
  | "instagram"
  | "whatsapp"
  | "chrome"
  | "google_search"
  | "gallery"
  | "dialer"
  | "maps"
  | "wifi_settings"
  | "mobile_data_settings"
  | "hotspot_settings"
  | "bluetooth_settings"
  | "location_settings"
  | "dnd_settings"
  | "silent_mode"
  | "brightness"
  | "system_settings"
  | "lock"
  | "screenshot"
  | "scroll"
  | "back"
  | "home";

export interface ExternalAppResolution {
  supportedInBrowser: boolean;
  labelHi: string;
  url?: string;
  note: string;
}

export function buildGoogleSearchUrl(query: string): string {
  const clean = query.trim().slice(0, 300);
  return `https://www.google.com/search?q=${encodeURIComponent(clean)}`;
}

export function resolveExternalAppAction(
  target: ExternalAppTarget,
  searchQuery?: string,
): ExternalAppResolution {
  switch (target) {
    case "youtube":
      return {
        supportedInBrowser: true,
        labelHi: "YouTube खोलें",
        url: searchQuery?.trim()
          ? `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery.trim().slice(0, 200))}`
          : "https://www.youtube.com/",
        note: "YouTube लिंक तैयार है — सुरक्षित रूप से खोलने के लिए बटन दबाएँ।",
      };
    case "instagram":
      return {
        supportedInBrowser: true,
        labelHi: "Instagram खोलें",
        url: "https://www.instagram.com/",
        note: "Instagram लिंक तैयार है — सुरक्षित रूप से खोलने के लिए बटन दबाएँ।",
      };
    case "whatsapp":
      return {
        supportedInBrowser: true,
        labelHi: "WhatsApp खोलें",
        url: "https://web.whatsapp.com/",
        note: "WhatsApp लिंक तैयार है (मैसेज भेजने के लिए Preview कार्ड का उपयोग करें)।",
      };
    case "chrome":
      return {
        supportedInBrowser: true,
        labelHi: searchQuery?.trim() ? `Google पर खोजें: ${searchQuery.trim().slice(0, 40)}` : "Chrome / Google खोलें",
        url: searchQuery?.trim() ? buildGoogleSearchUrl(searchQuery) : "https://www.google.com/",
        note: "सुरक्षित Google/Chrome वेब लिंक तैयार है।",
      };
    case "google_search":
      return {
        supportedInBrowser: true,
        labelHi: searchQuery?.trim() ? `Google खोज: ${searchQuery.trim().slice(0, 40)}` : "Google Search",
        url: buildGoogleSearchUrl(searchQuery || ""),
        note: "Google पर खोज खोलने के लिए बटन दबाएँ।",
      };
    case "gallery":
      return {
        supportedInBrowser: false,
        labelHi: "फ़ोन गैलरी",
        note: "वेब ब्राउज़र सुरक्षा के कारण Android की मुख्य Gallery ऐप सीधे नहीं खोल सकता; फ़ोटो चुनने के लिए अपलोड/कैमरा पिकर या नेटिव Android Intent उपयोग होता है।",
      };
    case "dialer":
      return {
        supportedInBrowser: true,
        labelHi: "Phone Dialer खोलें",
        url: "tel:",
        note: "Android/फ़ोन का Dialer खोलने के लिए बटन दबाएँ।",
      };
    case "maps":
      return {
        supportedInBrowser: true,
        labelHi: "Google Maps खोलें",
        url: searchQuery?.trim()
          ? `https://www.google.com/maps/search/${encodeURIComponent(searchQuery.trim().slice(0, 200))}`
          : "https://maps.google.com/",
        note: "Maps खोलने के लिए बटन दबाएँ।",
      };
    case "wifi_settings":
      return {
        supportedInBrowser: false,
        labelHi: "Wi-Fi Settings",
        note: "ब्राउज़र सुरक्षा के कारण Wi-Fi Settings सीधे नहीं खोली जा सकतीं। Android नेटिव ऐप में Settings Panel Intent का उपयोग होता है; अभी ऊपर से स्वाइप करके Wi-Fi बदलें।",
      };
    case "mobile_data_settings":
      return {
        supportedInBrowser: false,
        labelHi: "Mobile Data Settings",
        note: "Android 10+ और वेब सुरक्षा के कारण Mobile Data को सीधे टॉगल नहीं किया जा सकता (नेटिव DATA_ROAMING/INTERNET_CONNECTIVITY पैनल आवश्यक)।",
      };
    case "hotspot_settings":
      return {
        supportedInBrowser: false,
        labelHi: "Hotspot Settings",
        note: "ब्राउज़र से Hotspot चालू या बंद नहीं हो सकता। कृपया ऊपर से Quick Settings स्वाइप करके Hotspot सेटिंग खोलें।",
      };
    case "bluetooth_settings":
      return {
        supportedInBrowser: false,
        labelHi: "Bluetooth Settings",
        note: "ब्राउज़र सुरक्षा के कारण Bluetooth को सीधे चालू/बंद या Settings पैनल नहीं खोला जा सकता (Android नेटिव Intent आवश्यक)।",
      };
    case "location_settings":
      return {
        supportedInBrowser: false,
        labelHi: "Location Settings",
        note: "ब्राउज़र Android की GPS/Location Settings सीधे नहीं खोल सकता; केवल अनुमति के साथ ऐप के अंदर लोकेशन पढ़ सकता है।",
      };
    case "dnd_settings":
      return {
        supportedInBrowser: false,
        labelHi: "Do Not Disturb (DND)",
        note: "वेब ब्राउज़र Android Do Not Disturb मोड नहीं बदल सकता (Notification Policy Access वाला नेटिव ऐप आवश्यक)।",
      };
    case "silent_mode":
      return {
        supportedInBrowser: false,
        labelHi: "फ़ोन साइलेंट मोड",
        note: "वेब ब्राउज़र फ़ोन की रिंगर वॉल्यूम साइलेंट नहीं कर सकता — केवल ZOYA के अंदर चल रहे म्यूज़िक को Mute कर सकता है।",
      };
    case "brightness":
      return {
        supportedInBrowser: false,
        labelHi: "स्क्रीन ब्राइटनेस",
        note: "ब्राउज़र Android की सिस्टम ब्राइटनेस नहीं बदल सकता (WRITE_SETTINGS अनुमति वाला नेटिव ऐप चाहिए)।",
      };
    case "system_settings":
      return {
        supportedInBrowser: false,
        labelHi: "फ़ोन Settings",
        note: "वेब ब्राउज़र Android की मुख्य System Settings ऐप सीधे लॉन्च नहीं कर सकता (नेटिव Kotlin/Capacitor wrapper आवश्यक)।",
      };
    case "lock":
      return {
        supportedInBrowser: false,
        labelHi: "फ़ोन लॉक",
        note: "सुरक्षा के कारण वेब ऐप आपका फ़ोन लॉक नहीं कर सकता (Device Admin / Accessibility अनुमति वाला नेटिव ऐप चाहिए)।",
      };
    case "screenshot":
      return {
        supportedInBrowser: false,
        labelHi: "स्क्रीनशॉट",
        note: "वेब ब्राउज़र सिस्टम-वाइड स्क्रीनशॉट नहीं ले सकता। Android फ़ोन पर Power + Volume Down बटन दबाएँ।",
      };
    case "scroll":
      return {
        supportedInBrowser: true,
        labelHi: "नीचे स्क्रॉल",
        note: "ZOYA के अंदर स्क्रॉल किया जा सकता है; बाहरी ऐप्स स्क्रॉल करने के लिए Accessibility Service वाला नेटिव Android ऐप आवश्यक है।",
      };
    case "back":
      return {
        supportedInBrowser: true,
        labelHi: "वापस जाएँ",
        note: "ZOYA में पीछे जाने के लिए ब्राउज़र Back का उपयोग हो सकता है।",
      };
    case "home":
      return {
        supportedInBrowser: false,
        labelHi: "होम स्क्रीन",
        note: "ब्राउज़र से Android की होम स्क्रीन पर सीधे नहीं जाया जा सकता।",
      };
  }
}

/* ---------- Real Device Health & Permissions Snapshot ---------- */

interface NavigatorBattery {
  level: number;
  charging: boolean;
}

interface NavigatorExtended extends Navigator {
  getBattery?: () => Promise<NavigatorBattery>;
  deviceMemory?: number;
  connection?: { effectiveType?: string; type?: string };
}

export async function readDeviceHealthSnapshot(): Promise<DeviceHealthSnapshot> {
  const nav = typeof navigator !== "undefined" ? (navigator as NavigatorExtended) : null;

  let batteryLevel: number | null = null;
  let batteryCharging: boolean | null = null;
  if (nav?.getBattery) {
    try {
      const bat = await nav.getBattery();
      batteryLevel = Math.round(bat.level * 100);
      batteryCharging = Boolean(bat.charging);
    } catch {
      // unavailable
    }
  }

  let storageUsedMb: number | null = null;
  let storageQuotaMb: number | null = null;
  if (nav?.storage?.estimate) {
    try {
      const est = await nav.storage.estimate();
      if (typeof est.usage === "number") storageUsedMb = Math.round((est.usage / (1024 * 1024)) * 10) / 10;
      if (typeof est.quota === "number") storageQuotaMb = Math.round(est.quota / (1024 * 1024));
    } catch {
      // unavailable
    }
  }

  const checkPerm = async (name: string): Promise<PermissionState | "unknown"> => {
    if (!nav?.permissions?.query) return "unknown";
    try {
      const status = await nav.permissions.query({ name: name as PermissionName });
      return status.state;
    } catch {
      return "unknown";
    }
  };

  const [micPermission, cameraPermission] = await Promise.all([
    checkPerm("microphone"),
    checkPerm("camera"),
  ]);

  const notificationPermission: NotificationPermission | "unsupported" =
    typeof Notification !== "undefined" ? Notification.permission : "unsupported";

  const connectionType =
    nav?.connection?.effectiveType || nav?.connection?.type || null;

  return {
    checkedAt: Date.now(),
    online: nav ? nav.onLine : true,
    connectionType,
    batteryLevel,
    batteryCharging,
    storageUsedMb,
    storageQuotaMb,
    deviceMemoryGb: typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null,
    micPermission,
    cameraPermission,
    notificationPermission,
    torchSupported: Boolean(nav?.mediaDevices?.getUserMedia),
  };
}

/* ---------- Real Gentle Web Audio Chime for Timers & Alarms ---------- */

export function playTimerChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5 peaceful chime
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + i * 0.22 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.22 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.22);
      osc.stop(ctx.currentTime + i * 0.22 + 0.6);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 1800);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "granted") return "granted";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showLocalNotification(title: string, body: string): boolean {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return false;
  }
  try {
    new Notification(title, { body, tag: "zoya-timer-alarm" });
    return true;
  } catch {
    return false;
  }
}
