export const IST_TIMEZONE = "Asia/Kolkata";

export function formatIstTime(date: Date = new Date(), withSeconds = true): string {
  return new Intl.DateTimeFormat("hi-IN", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hour12: true,
  }).format(date);
}

export function formatIstDateLong(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("hi-IN", {
    timeZone: IST_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function istDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Given HH:mm in 24-hour IST format, returns the next future epoch timestamp.
 */
export function computeNextAlarmTimestamp(timeHHMM: string, nowMs: number = Date.now()): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(timeHHMM.trim());
  if (!match) return null;
  const targetH = Number(match[1]);
  const targetM = Number(match[2]);
  const todayKey = istDateKey(new Date(nowMs));
  // IST is fixed UTC+05:30 (no DST)
  const candidate = Date.parse(
    `${todayKey}T${String(targetH).padStart(2, "0")}:${String(targetM).padStart(2, "0")}:00+05:30`,
  );
  if (Number.isNaN(candidate)) return null;
  return candidate > nowMs + 5000 ? candidate : candidate + 24 * 60 * 60 * 1000;
}

export interface MonthCell {
  dateKey: string | null;
  day: number | null;
  isToday: boolean;
}

export function buildMonthGrid(year: number, monthIndex: number): MonthCell[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = firstDay.getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const todayKey = istDateKey();
  const cells: MonthCell[] = [];

  for (let i = 0; i < startWeekday; i++) {
    cells.push({ dateKey: null, day: null, isToday: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ dateKey: key, day: d, isToday: key === todayKey });
  }
  return cells;
}

export interface FestivalRef {
  dateKey: string;
  name: string;
}

/** Curated reference dates (2026–2027) for key Indian festivals & national days */
export const INDIA_FESTIVAL_REFS: FestivalRef[] = [
  { dateKey: "2026-01-26", name: "गणतंत्र दिवस" },
  { dateKey: "2026-03-04", name: "होली" },
  { dateKey: "2026-08-15", name: "स्वतंत्रता दिवस" },
  { dateKey: "2026-09-04", name: "श्रीकृष्ण जन्माष्टमी" },
  { dateKey: "2026-10-02", name: "गांधी जयंती" },
  { dateKey: "2026-10-20", name: "दशहरा" },
  { dateKey: "2026-11-08", name: "दीपावली" },
  { dateKey: "2026-12-10", name: "छोटू का जन्मदिन 🎂" },
  { dateKey: "2026-12-25", name: "क्रिसमस" },
  { dateKey: "2027-01-01", name: "नव वर्ष 2027" },
  { dateKey: "2027-01-26", name: "गणतंत्र दिवस" },
  { dateKey: "2027-03-22", name: "होली" },
];

/**
 * Computes inclusive [startKey, endKey] YYYY-MM-DD bounds in IST for temporal history recall.
 */
export function computeHistoryDateRange(
  timeframe: "all" | "yesterday" | "last_week" | "last_month" | "last_year",
  nowMs: number = Date.now(),
): { startKey: string | null; endKey: string | null; labelHi: string } {
  const dayMs = 24 * 60 * 60 * 1000;
  if (timeframe === "yesterday") {
    const k = istDateKey(new Date(nowMs - dayMs));
    return { startKey: k, endKey: k, labelHi: "कल" };
  }
  if (timeframe === "last_week") {
    return {
      startKey: istDateKey(new Date(nowMs - 8 * dayMs)),
      endKey: istDateKey(new Date(nowMs)),
      labelHi: "पिछले हफ्ते",
    };
  }
  if (timeframe === "last_month") {
    return {
      startKey: istDateKey(new Date(nowMs - 35 * dayMs)),
      endKey: istDateKey(new Date(nowMs)),
      labelHi: "पिछले महीने",
    };
  }
  if (timeframe === "last_year") {
    return {
      startKey: istDateKey(new Date(nowMs - 400 * dayMs)),
      endKey: istDateKey(new Date(nowMs - 200 * dayMs)),
      labelHi: "पिछले साल",
    };
  }
  return { startKey: null, endKey: null, labelHi: "सारा इतिहास" };
}
