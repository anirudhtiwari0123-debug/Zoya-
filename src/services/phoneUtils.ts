import type { ContactEntry } from "../types/zoya";

/**
 * Strips spaces, dashes, and parentheses while keeping an optional leading '+'
 * and ASCII digits. Rejects invalid or empty numbers safely so `tel:` links
 * never carry unexpected schemes or injection payloads.
 */
export function sanitizePhoneNumber(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 15) return null;
  return hasPlus ? `+${digits}` : digits;
}

export function isValidPhoneNumber(raw: string): boolean {
  return sanitizePhoneNumber(raw) !== null;
}

export function buildTelUri(raw: string): string | null {
  const clean = sanitizePhoneNumber(raw);
  return clean ? `tel:${clean}` : null;
}

export function formatPhoneDisplay(raw: string): string {
  const clean = sanitizePhoneNumber(raw);
  if (!clean) return raw;
  if (clean.startsWith("+91") && clean.length === 13) {
    return `+91 ${clean.slice(3, 8)} ${clean.slice(8)}`;
  }
  if (/^\d{10}$/.test(clean)) {
    return `${clean.slice(0, 5)} ${clean.slice(5)}`;
  }
  return clean;
}

const RELATIONSHIP_SYNONYMS: Array<string[]> = [
  ["पापा", "पिता", "पिताजी", "बाबूजी", "papa", "dad", "father", "daddy", "baba"],
  ["मम्मी", "माँ", "माता", "माताजी", "mummy", "mom", "mother", "maa", "ammi"],
  ["भैया", "भाई", "brother", "bhai", "bhaiya"],
  ["दीदी", "बहन", "sister", "didi", "behen"],
  ["नीरज", "neeraj", "niraj"],
  ["अमन", "aman"],
  ["छोटू", "chhotu", "chotu"],
  ["नीतू", "neetu", "nitu"],
  ["बेबी", "baby"],
  ["दोस्त", "मित्र", "friend", "dost"],
];

function expandQueryTerms(raw: string): string[] {
  const base = raw.trim().toLowerCase();
  if (!base) return [];
  const terms = new Set<string>([base]);
  for (const group of RELATIONSHIP_SYNONYMS) {
    if (group.some((token) => base === token || base.includes(token))) {
      for (const token of group) terms.add(token);
    }
  }
  return Array.from(terms);
}

export function matchContactsByQuery(contacts: ContactEntry[], query: string): ContactEntry[] {
  const terms = expandQueryTerms(query);
  if (terms.length === 0) return [];
  const rawDigits = query.replace(/\D/g, "");

  const scored = contacts
    .map((c) => {
      const nameLower = c.name.trim().toLowerCase();
      const relLower = (c.relationship || "").trim().toLowerCase();
      const phoneDigits = c.phone.replace(/\D/g, "");
      let score = 0;

      if (rawDigits.length >= 4 && phoneDigits.includes(rawDigits)) {
        score = Math.max(score, 100);
      }
      for (const t of terms) {
        if (nameLower === t) score = Math.max(score, 100);
        else if (relLower && relLower === t) score = Math.max(score, 95);
        else if (nameLower.startsWith(t) || nameLower.includes(t)) score = Math.max(score, 80);
        else if (relLower && relLower.includes(t)) score = Math.max(score, 75);
      }
      return { contact: c, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.contact.name.localeCompare(b.contact.name));

  return scored.map((s) => s.contact);
}

interface DeviceContactPickerResult {
  name?: string[];
  tel?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (props: string[], options?: { multiple?: boolean }) => Promise<DeviceContactPickerResult[]>;
  };
}

export function isContactPickerSupported(): boolean {
  if (typeof navigator === "undefined") return false;
  return typeof (navigator as NavigatorWithContacts).contacts?.select === "function";
}

/**
 * Triggers the real Android Chrome / W3C Contact Picker API.
 * Strictly requires a user gesture and never accesses contacts silently.
 */
export async function pickDeviceContacts(): Promise<Array<{ name: string; phone: string }>> {
  if (!isContactPickerSupported()) {
    throw new Error(
      "इस ब्राउज़र में Android Contact Picker उपलब्ध नहीं है। आप नीचे मैन्युअली कॉन्टैक्ट जोड़ सकते हैं (Android Chrome में यह सीधे काम करता है)।",
    );
  }
  const api = (navigator as NavigatorWithContacts).contacts!;
  const selected = await api.select(["name", "tel"], { multiple: true });
  const results: Array<{ name: string; phone: string }> = [];
  for (const item of selected || []) {
    const rawName = item.name?.[0]?.trim() || "";
    for (const rawTel of item.tel || []) {
      const cleanPhone = sanitizePhoneNumber(rawTel);
      if (cleanPhone) {
        results.push({
          name: (rawName || cleanPhone).slice(0, 60),
          phone: cleanPhone,
        });
      }
    }
  }
  return results;
}

export function isLikelyMobileTelephonyDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent || "");
}
