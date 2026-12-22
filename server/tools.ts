import { Type, type FunctionDeclaration } from "@google/genai";

export const ZOYA_LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: "openWebsite",
    description: "Open a safe HTTP or HTTPS website URL in a new tab when the user asks to visit a site.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: "Full safe URL starting with https:// or http:// (e.g. https://www.youtube.com).",
        },
        label: {
          type: Type.STRING,
          description: "Friendly short name for the website.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "getCurrentTime",
    description: "Return the current local date, day of week, and time.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        timezone: {
          type: Type.STRING,
          description: "Optional IANA timezone name (e.g. Asia/Kolkata). Defaults to server/user local time.",
        },
      },
    },
  },
  {
    name: "searchWeb",
    description: "Search the live web using Google Search grounding for up-to-date facts, news, prices, sports, or information.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Search query to look up online.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "getWeather",
    description: "Look up real current weather conditions and temperature for a city or location.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        location: {
          type: Type.STRING,
          description: "City name (e.g. Lucknow, Mumbai, Delhi, Ayodhya).",
        },
      },
      required: ["location"],
    },
  },
  {
    name: "calculate",
    description: "Evaluate a mathematical expression safely and accurately.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        expression: {
          type: Type.STRING,
          description: "Math expression using numbers and operators (+, -, *, /, %, ^, parentheses, sqrt, sin, cos, tan, abs, round, pi).",
        },
      },
      required: ["expression"],
    },
  },
  {
    name: "proposeMemory",
    description:
      "Save or suggest a useful long-term memory about the active user (name, interest, preference, goal, project, work/study, event, decision, task).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: "One of: personal, interest, preference, goal, project, work_study, event, decision, task.",
        },
        content: {
          type: Type.STRING,
          description: "Concise factual statement to remember about this user.",
        },
        requiresConsent: {
          type: Type.BOOLEAN,
          description: "True if this is sensitive or important personal information that needs user confirmation before saving permanently.",
        },
      },
      required: ["category", "content"],
    },
  },
  {
    name: "createReminder",
    description: "Save a reminder, note, or task for the active user's personal assistant list.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Clear description of the reminder, note, or task.",
        },
        whenText: {
          type: Type.STRING,
          description: "Optional human-readable time/date phrase (e.g. Tomorrow 8 AM).",
        },
        type: {
          type: Type.STRING,
          description: "One of: reminder, note, task.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "searchMyHistory",
    description:
      "Search the active user's saved past conversations, memories, and projects with optional IST date-range filtering (all, yesterday, last_week, last_month, last_year). Never modifies original saved messages.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Keywords describing what to recall (can be empty string '' when searching purely by timeframe).",
        },
        timeframe: {
          type: Type.STRING,
          description: "Optional IST date range: all, yesterday, last_week, last_month, or last_year.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "openSocialManager",
    description:
      "Open ZOYA AI's Social Media Manager dashboard to a specific tab (accounts, publish, comments, analytics, agent). Use when the user asks about YouTube, Instagram, uploads, comments, reports, or daily channel tasks.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: {
          type: Type.STRING,
          description: "One of: accounts, publish, comments, analytics, agent.",
        },
        channelName: {
          type: Type.STRING,
          description: "Optional channel name (Tech Chhotu Tiwari, Chhotu Vlogs 40, Chhotu Vlogs 360).",
        },
      },
      required: ["tab"],
    },
  },
  {
    name: "getSocialBrief",
    description:
      "Fetch the real connection status of YouTube (Tech Chhotu Tiwari) and Instagram (Chhotu Vlogs 40, Chhotu Vlogs 360), plus pending drafts and today's scheduled tasks.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description: "One of: today_tasks, status, recommend_next, analytics, comments.",
        },
      },
      required: ["focus"],
    },
  },
  {
    name: "prepareSocialDraft",
    description:
      "Prepare a pending YouTube video/Short or Instagram Reel/post draft for user approval. NEVER publishes automatically; always saves a draft and opens confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        platform: {
          type: Type.STRING,
          description: "youtube or instagram",
        },
        channelName: {
          type: Type.STRING,
          description: "Target channel: Tech Chhotu Tiwari, Chhotu Vlogs 40, or Chhotu Vlogs 360.",
        },
        format: {
          type: Type.STRING,
          description: "video, short, reel, or image",
        },
        topic: {
          type: Type.STRING,
          description: "Topic or idea for the video/reel.",
        },
        scheduledFor: {
          type: Type.STRING,
          description: "Optional ISO or human date/time (e.g. tomorrow 6 PM) if the user asked to schedule.",
        },
      },
      required: ["platform", "topic"],
    },
  },
  {
    name: "controlCamera",
    description:
      "Turn on camera ('कैमरा ऑन कर लो'), open front camera ('फ्रंट कैमरा खोलो'), open back camera ('बैक कैमरा खोलो'), switch cameras, close camera ('कैमरा बंद कर दो'), or describe what the camera sees. NEVER activate secretly without explicit user command.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "One of: open_front, open_back, switch, close, describe.",
        },
        question: {
          type: Type.STRING,
          description: "Optional user question about what is visible when action is describe.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "enrollFaceProfile",
    description:
      "Request EXPLICIT user consent on screen to save a face profile in local on-device Visual Memory (e.g., when Chhotu wants to save his own face, or introduces a friend like 'जोया, इनका नाम सोभित है।'). NEVER saves automatically without on-screen consent confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        personName: {
          type: Type.STRING,
          description: "Name of the person introduced (e.g. 'Chhotu', 'सोभित').",
        },
        relationship: {
          type: Type.STRING,
          description: "One of: owner, friend, family, colleague, other.",
        },
        isOwner: {
          type: Type.BOOLEAN,
          description: "True only if saving the main owner (Chhotu Tiwari) face profile.",
        },
        notes: {
          type: Type.STRING,
          description: "Optional brief non-sensitive introduction note (e.g. 'बचपन का दोस्त').",
        },
      },
      required: ["personName"],
    },
  },
  {
    name: "listKnownFaces",
    description:
      "List the names, relationships, and notes of people who gave explicit consent to be remembered in local on-device Visual Memory.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "searchMusic",
    description:
      "Search real playable YouTube songs/bhajans and display them in ZOYA's built-in music player inside the app.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Search query (e.g. 'Radha Rani bhajan', 'Pawan Singh song', 'Hindi sad song', 'Bhojpuri hit').",
        },
        category: {
          type: Type.STRING,
          description: "Optional mood/category label (bhakti, bhajan, bhojpuri, pawan_singh, hindi, sad, favorite).",
        },
        autoPlay: {
          type: Type.BOOLEAN,
          description: "If true, start playing the top embeddable result inside ZOYA.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "controlMusicPlayer",
    description:
      "Control ZOYA's built-in YouTube music player: play, pause, resume, stop, next, prev, close, open_player, playback speed (0.5x to 2x with preserved pitch), and volume/mute (separate from speed). Always report real returned ok/note honestly.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            "One of: play, pause, resume, stop, next, prev, speed_set, speed_up, speed_down, speed_normal, volume_set, volume_up, volume_down, mute, unmute, close, open_player.",
        },
        speed: {
          type: Type.NUMBER,
          description: "Target playback rate when action='speed_set'. Allowed: 0.5, 0.75, 1, 1.25, 1.5, 2.",
        },
        volume: {
          type: Type.NUMBER,
          description: "Target player volume percentage (0 to 100) when action='volume_set'.",
        },
        delta: {
          type: Type.NUMBER,
          description: "Relative percentage step (default 10) when action='volume_up' or 'volume_down', e.g. 10 or 20.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "requestPhoneCall",
    description:
      "Look up a contact or validate a phone number and show a mandatory on-screen confirmation/disambiguation card before opening the phone dialer. Never dials without user confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        contactQuery: {
          type: Type.STRING,
          description: "Contact name or relationship in Hindi/English (e.g. 'पापा', 'नीरज', 'अमन', 'Papa').",
        },
        phoneNumber: {
          type: Type.STRING,
          description: "Direct phone number if the user dictated digits.",
        },
      },
    },
  },
  {
    name: "confirmOrCancelCall",
    description:
      "Confirm or cancel a pending call confirmation card, or respond honestly when asked to hang up an active phone call.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        decision: {
          type: Type.STRING,
          description: "One of: confirm, cancel, end_active_call.",
        },
      },
      required: ["decision"],
    },
  },
  {
    name: "getCallHistory",
    description:
      "Open the Calling panel and return ZOYA's local on-device history of calls initiated or cancelled through ZOYA (does not claim to read Android system call log).",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "controlFlashlight",
    description:
      "Toggle the device rear camera LED torch/flashlight on or off where supported by Android Chrome. Always report the returned ok/note honestly.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: "true to turn torch on, false to turn torch off.",
        },
      },
      required: ["enabled"],
    },
  },
  {
    name: "prepareWhatsAppMessage",
    description:
      "Look up a contact (with duplicate disambiguation) and open a mandatory Preview & Confirmation card for an official WhatsApp wa.me message. Never sends silently without confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        contactQuery: {
          type: Type.STRING,
          description: "Recipient contact name or relationship (e.g. 'श्याम', 'अमन', 'पापा', 'नीरज').",
        },
        phoneNumber: {
          type: Type.STRING,
          description: "Optional phone number if user dictated digits.",
        },
        message: {
          type: Type.STRING,
          description: "Prepared message text in the user's language (Hindi/Hinglish/English).",
        },
      },
      required: ["message"],
    },
  },
  {
    name: "getLiveClockAndCalendar",
    description:
      "Return the real live IST (Asia/Kolkata) time, date, weekday, upcoming Indian festival references, and saved calendar events/reminders.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        dateKey: {
          type: Type.STRING,
          description: "Optional YYYY-MM-DD date in IST to inspect.",
        },
      },
    },
  },
  {
    name: "createTimerOrAlarm",
    description:
      "Create a real countdown timer or IST alarm saved locally in ZOYA. Note honestly that web alarms ring while the browser tab is open.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: {
          type: Type.STRING,
          description: "Either 'timer' or 'alarm'.",
        },
        minutes: {
          type: Type.NUMBER,
          description: "Duration in minutes when kind='timer'.",
        },
        timeHHMM: {
          type: Type.STRING,
          description: "24-hour IST time HH:mm (e.g. '06:30') when kind='alarm'.",
        },
        label: {
          type: Type.STRING,
          description: "Short label (e.g. 'पढ़ाई टाइमर', 'स्कूल अलार्म', 'दवाई').",
        },
      },
      required: ["kind", "label"],
    },
  },
  {
    name: "setMusicSleepTimer",
    description:
      "Set or cancel a real sleep timer that automatically pauses and stops ZOYA's built-in music player after the given minutes.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        minutes: {
          type: Type.NUMBER,
          description: "Minutes until built-in music stops (e.g. 15, 30, 60). Omit or 0 to cancel.",
        },
        cancel: {
          type: Type.BOOLEAN,
          description: "true to cancel the active sleep timer.",
        },
      },
    },
  },
  {
    name: "runAutomationMode",
    description:
      "Execute a multi-step Smart Mode ('creator', 'study', or 'good_night') and report truthful per-step statuses without claiming unavailable OS settings completed.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: "One of: creator, study, good_night.",
        },
      },
      required: ["mode"],
    },
  },
  {
    name: "getDeviceHealth",
    description:
      "Read real browser-available battery percentage, charging status, online status, storage, RAM estimate, and mic/camera/notification permissions.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "openExternalApp",
    description:
      "Open safe external app links (youtube, instagram, whatsapp, chrome, google_search, dialer, maps) or honestly report browser limitations for native Android OS actions (gallery, wifi_settings, mobile_data_settings, hotspot_settings, bluetooth_settings, location_settings, dnd_settings, silent_mode, brightness, system_settings, lock, screenshot, scroll, back, home).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        app: {
          type: Type.STRING,
          description:
            "One of: youtube, instagram, whatsapp, chrome, google_search, gallery, dialer, maps, wifi_settings, mobile_data_settings, hotspot_settings, bluetooth_settings, location_settings, dnd_settings, silent_mode, brightness, system_settings, lock, screenshot, scroll, back, home.",
        },
        searchQuery: {
          type: Type.STRING,
          description: "Optional search query for google_search, chrome, youtube, or maps.",
        },
      },
      required: ["app"],
    },
  },
];

export function validateSafeHttpUrl(rawUrl: string): { valid: boolean; normalized?: string; reason?: string } {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { valid: false, reason: "Empty URL provided." };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2048) {
    return { valid: false, reason: "URL exceeds allowed length." };
  }
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return { valid: false, reason: "Only HTTP and HTTPS links are allowed." };
    }
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { valid: false, reason: "Only HTTP and HTTPS protocols are allowed." };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, reason: "Embedded credentials in URLs are not allowed." };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "169.254.169.254" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return { valid: false, reason: "Private or local network URLs cannot be opened." };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, reason: "Invalid URL format." };
  }
}

export function getCurrentTimeResult(timezone?: string): {
  iso: string;
  formatted: string;
  timezone: string;
} {
  const now = new Date();
  let tz = "Asia/Kolkata";
  if (timezone && typeof timezone === "string") {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: timezone });
      tz = timezone;
    } catch {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
    }
  } else {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  }

  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: tz,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(now);

  return { iso: now.toISOString(), formatted, timezone: tz };
}

/**
 * Pure recursive-descent arithmetic evaluator — zero eval / Function usage.
 */
export function safeCalculate(expression: string): { result: number; expression: string } {
  if (typeof expression !== "string" || !expression.trim()) {
    throw new Error("Empty expression");
  }
  const src = expression
    .trim()
    .slice(0, 200)
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\bpi\b/gi, String(Math.PI));

  if (!/^[0-9+\-*/%^().,\sA-Za-z]+$/.test(src)) {
    throw new Error("Unsupported characters in expression");
  }

  let pos = 0;

  function skipWs() {
    while (pos < src.length && /\s/.test(src[pos])) pos++;
  }

  function peek(): string {
    skipWs();
    return src[pos] || "";
  }

  function parseExpression(): number {
    let val = parseTerm();
    while (true) {
      const ch = peek();
      if (ch === "+") {
        pos++;
        val += parseTerm();
      } else if (ch === "-") {
        pos++;
        val -= parseTerm();
      } else {
        break;
      }
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (true) {
      const ch = peek();
      if (ch === "*") {
        pos++;
        val *= parsePower();
      } else if (ch === "/") {
        pos++;
        const denom = parsePower();
        if (denom === 0) throw new Error("Division by zero");
        val /= denom;
      } else if (ch === "%") {
        pos++;
        const denom = parsePower();
        if (denom === 0) throw new Error("Modulo by zero");
        val %= denom;
      } else {
        break;
      }
    }
    return val;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek() === "^") {
      pos++;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    const ch = peek();
    if (ch === "+") {
      pos++;
      return parseUnary();
    }
    if (ch === "-") {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    skipWs();
    if (src[pos] === "(") {
      pos++;
      const val = parseExpression();
      if (peek() !== ")") throw new Error("Missing closing parenthesis");
      pos++;
      return val;
    }

    if (/[A-Za-z]/.test(src[pos] || "")) {
      const start = pos;
      while (pos < src.length && /[A-Za-z]/.test(src[pos])) pos++;
      const fn = src.slice(start, pos).toLowerCase();
      if (fn === "e") return Math.E;
      if (peek() !== "(") throw new Error(`Unknown identifier: ${fn}`);
      pos++;
      const arg = parseExpression();
      if (peek() !== ")") throw new Error("Missing closing parenthesis");
      pos++;
      switch (fn) {
        case "sqrt":
          if (arg < 0) throw new Error("Cannot take sqrt of negative number");
          return Math.sqrt(arg);
        case "abs":
          return Math.abs(arg);
        case "round":
          return Math.round(arg);
        case "floor":
          return Math.floor(arg);
        case "ceil":
          return Math.ceil(arg);
        case "sin":
          return Math.sin((arg * Math.PI) / 180);
        case "cos":
          return Math.cos((arg * Math.PI) / 180);
        case "tan":
          return Math.tan((arg * Math.PI) / 180);
        case "log":
          if (arg <= 0) throw new Error("Log input must be positive");
          return Math.log10(arg);
        default:
          throw new Error(`Unsupported function: ${fn}`);
      }
    }

    const start = pos;
    while (pos < src.length && /[0-9.]/.test(src[pos])) pos++;
    const numStr = src.slice(start, pos);
    if (!numStr || numStr === ".") throw new Error("Expected number");
    const num = Number(numStr);
    if (!Number.isFinite(num)) throw new Error("Invalid number");
    return num;
  }

  const result = parseExpression();
  skipWs();
  if (pos < src.length) {
    throw new Error(`Unexpected token near "${src.slice(pos, pos + 12)}"`);
  }
  if (!Number.isFinite(result)) {
    throw new Error("Result is not a finite number");
  }
  return { result: Math.round(result * 1e9) / 1e9, expression: expression.trim() };
}

const WEATHER_CODES: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Light rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Light snow",
  73: "Moderate snow",
  75: "Heavy snow",
  80: "Light rain showers",
  81: "Moderate rain showers",
  82: "Heavy rain showers",
  95: "Thunderstorm",
};

export interface WeatherInfo {
  location: string;
  temperatureC: number;
  feelsLikeC: number;
  humidity: number;
  windKmh: number;
  condition: string;
  updatedAt: string;
}

export async function fetchWeather(location: string): Promise<WeatherInfo> {
  const cleanLocation = location.trim().slice(0, 100);
  if (!cleanLocation) throw new Error("Location is required.");

  const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
  geoUrl.searchParams.set("name", cleanLocation);
  geoUrl.searchParams.set("count", "1");
  geoUrl.searchParams.set("language", "en");
  geoUrl.searchParams.set("format", "json");

  const geoRes = await fetch(geoUrl.toString(), { signal: AbortSignal.timeout(7000) });
  if (!geoRes.ok) throw new Error("Unable to look up that location right now.");
  const geoData = (await geoRes.json()) as {
    results?: Array<{ name: string; country?: string; admin1?: string; latitude: number; longitude: number }>;
  };

  const place = geoData.results?.[0];
  if (!place) {
    throw new Error(`Could not find coordinates for "${cleanLocation}".`);
  }

  const wxUrl = new URL("https://api.open-meteo.com/v1/forecast");
  wxUrl.searchParams.set("latitude", String(place.latitude));
  wxUrl.searchParams.set("longitude", String(place.longitude));
  wxUrl.searchParams.set("current", "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m");
  wxUrl.searchParams.set("timezone", "auto");

  const wxRes = await fetch(wxUrl.toString(), { signal: AbortSignal.timeout(7000) });
  if (!wxRes.ok) throw new Error("Unable to fetch current weather data.");
  const wxData = (await wxRes.json()) as {
    current?: {
      temperature_2m: number;
      apparent_temperature: number;
      relative_humidity_2m: number;
      weather_code: number;
      wind_speed_10m: number;
      time: string;
    };
  };

  const cur = wxData.current;
  if (!cur) throw new Error("Weather reading unavailable.");

  const label = [place.name, place.admin1, place.country].filter(Boolean).join(", ");
  return {
    location: label,
    temperatureC: Math.round(cur.temperature_2m * 10) / 10,
    feelsLikeC: Math.round(cur.apparent_temperature * 10) / 10,
    humidity: Math.round(cur.relative_humidity_2m),
    windKmh: Math.round(cur.wind_speed_10m * 10) / 10,
    condition: WEATHER_CODES[cur.weather_code] || "Variable conditions",
    updatedAt: cur.time,
  };
}
