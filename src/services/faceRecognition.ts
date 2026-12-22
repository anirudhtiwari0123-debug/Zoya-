import * as faceapi from "@vladmandic/face-api";
import type { FaceDetectionBox, FaceMatchResult, FaceProfile } from "../types/zoya";

const MODELS_URL = "/models";

/** Strict distance thresholds for 128-d Euclidean face recognition (lower = closer match) */
export const FACE_MATCH_THRESHOLD = 0.46; // Reliable identity match (prevents false guesses)
export const FACE_UNCERTAIN_THRESHOLD = 0.58; // Ask user to confirm instead of guessing
export const FACE_DUPLICATE_THRESHOLD = 0.48; // Prevent saving same person twice as new profile
export const FACE_MARGIN_THRESHOLD = 0.05; // Minimum gap between #1 and #2 match to be confident

export const FACE_MSG_OWNER_RECOGNIZED = "नमस्ते छोटू जी! मैं आपको पहचान गई हूँ।";
export const FACE_MSG_UNKNOWN_PERSON =
  "मैं इन्हें अभी पहचान नहीं पाई हूँ। आप चाहें तो इनका नाम बता सकते हैं।";
export const FACE_MSG_UNKNOWN_FRIEND =
  "मैं इन्हें अभी नहीं जानती हूँ। आप चाहें तो इनका नाम बता सकते हैं।";
export const FACE_MSG_MULTIPLE_FACES =
  "मेरे सामने एक से ज्यादा लोग हैं। मैं केवल उन्हीं को पहचान सकती हूँ जिनका प्रोफाइल अनुमति से रजिस्टर किया गया है।";
export const FACE_MSG_UNCLEAR_FACE =
  "मुझे चेहरा ठीक से दिखाई नहीं दे रहा है। कृपया कैमरे के सामने स्पष्ट रूप से आएँ।";
export const FACE_MSG_PAUSED = "फेस पहचान अभी रुकी हुई है (Paused)।";
export const FACE_SPOOF_LIMITATION_NOTE =
  "सुरक्षा सीमा: सामान्य 2D कैमरा फोटो, वीडियो या स्क्रीन और असली व्यक्ति में 100% अंतर नहीं कर सकता। इसलिए केवल चेहरा देखकर कोई संवेदनशील/एडमिन कार्य नहीं होता — PIN आवश्यक है।";

export function formatRecognizedPersonMessage(name: string, isOwner: boolean): string {
  if (isOwner) return FACE_MSG_OWNER_RECOGNIZED;
  return `अरे, मैं आपको पहचान गई! आपका नाम ${name} है।`;
}

export interface FaceQualityCheck {
  ok: boolean;
  reason?: "too_small" | "too_dark" | "overexposed";
  messageHi?: string;
  detailHi?: string;
  brightness: number;
}

/**
 * Basic on-device lighting and face-size check so ZOYA honestly asks the user
 * to move closer or into better light instead of guessing low-quality frames.
 */
export function evaluateFaceFrameQuality(
  videoOrCanvas: HTMLVideoElement | HTMLCanvasElement,
  box: FaceDetectionBox,
): FaceQualityCheck {
  const srcW =
    videoOrCanvas instanceof HTMLVideoElement
      ? videoOrCanvas.videoWidth
      : videoOrCanvas.width;
  const srcH =
    videoOrCanvas instanceof HTMLVideoElement
      ? videoOrCanvas.videoHeight
      : videoOrCanvas.height;

  if (!srcW || !srcH) {
    return {
      ok: false,
      reason: "too_small",
      messageHi: FACE_MSG_UNCLEAR_FACE,
      detailHi: "कैमरा फ्रेम तैयार नहीं है",
      brightness: 0,
    };
  }

  const widthRatio = box.width / srcW;
  const heightRatio = box.height / srcH;
  if (widthRatio < 0.14 || heightRatio < 0.18) {
    return {
      ok: false,
      reason: "too_small",
      messageHi: FACE_MSG_UNCLEAR_FACE,
      detailHi: "चेहरा बहुत दूर है",
      brightness: 128,
    };
  }

  let brightness = 128;
  try {
    const sampleSize = 24;
    const canvas = document.createElement("canvas");
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) {
      const sx = Math.max(0, Math.min(srcW - 1, box.x));
      const sy = Math.max(0, Math.min(srcH - 1, box.y));
      const sw = Math.max(1, Math.min(srcW - sx, box.width));
      const sh = Math.max(1, Math.min(srcH - sy, box.height));
      ctx.drawImage(videoOrCanvas, sx, sy, sw, sh, 0, 0, sampleSize, sampleSize);
      const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
      let total = 0;
      const pixels = sampleSize * sampleSize;
      for (let i = 0; i < data.length; i += 4) {
        total += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      brightness = Math.round(total / pixels);
    }
  } catch {
    brightness = 128;
  }

  if (brightness < 45) {
    return {
      ok: false,
      reason: "too_dark",
      messageHi: FACE_MSG_UNCLEAR_FACE,
      detailHi: "रोशनी बहुत कम है",
      brightness,
    };
  }

  if (brightness > 232) {
    return {
      ok: false,
      reason: "overexposed",
      messageHi: FACE_MSG_UNCLEAR_FACE,
      detailHi: "रोशनी बहुत तेज है",
      brightness,
    };
  }

  return { ok: true, brightness };
}

let modelsPromise: Promise<void> | null = null;
let modelsLoaded = false;

export function areFaceModelsLoaded(): boolean {
  return modelsLoaded;
}

/**
 * Loads lightweight on-device face recognition models strictly from local /models/.
 * No face images or embeddings are ever sent to any external server.
 */
export function loadFaceModels(): Promise<void> {
  if (modelsLoaded) return Promise.resolve();
  if (modelsPromise) return modelsPromise;

  modelsPromise = (async () => {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_URL),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODELS_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_URL),
    ]);
    modelsLoaded = true;
  })().catch((err) => {
    modelsPromise = null;
    throw err;
  });

  return modelsPromise;
}

export function euclideanDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/** Converts Euclidean distance into a transparent 0..100 visual similarity estimate */
export function distanceToConfidence(distance: number): number {
  // 0.00 -> 100%, 0.46 -> ~77%, 0.58 -> ~60%, >= 1.0 -> 0%
  const raw = Math.max(0, Math.min(1, 1 - distance / 1.15));
  return Math.round(raw * 100);
}

export function minDistanceToProfile(descriptor: ArrayLike<number>, profile: FaceProfile): number {
  let best = Number.POSITIVE_INFINITY;
  for (const sample of profile.descriptors) {
    if (sample.length !== 128) continue;
    const d = euclideanDistance(descriptor, sample);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Matches a single 128-d descriptor against consented profiles ONLY.
 * - Never guesses strangers (`unknown`)
 * - Flags borderline or close-tie matches as `uncertain` so ZOYA asks instead of guessing
 */
export function matchFaceDescriptor(
  descriptor: number[],
  profiles: FaceProfile[],
): {
  status: FaceMatchResult["status"];
  profile?: FaceProfile;
  distance?: number;
  confidence?: number;
} {
  const consented = profiles.filter((p) => p.consentGiven && p.descriptors.length > 0);
  if (consented.length === 0) {
    return { status: "unknown" };
  }

  const scored = consented
    .map((profile) => ({
      profile,
      distance: minDistanceToProfile(descriptor, profile),
    }))
    .filter((x) => Number.isFinite(x.distance))
    .sort((a, b) => a.distance - b.distance);

  if (scored.length === 0) return { status: "unknown" };

  const best = scored[0];
  const second = scored[1];
  const marginOk = !second || second.distance - best.distance >= FACE_MARGIN_THRESHOLD;

  if (best.distance <= FACE_MATCH_THRESHOLD && marginOk) {
    return {
      status: "matched",
      profile: best.profile,
      distance: Math.round(best.distance * 1000) / 1000,
      confidence: distanceToConfidence(best.distance),
    };
  }

  if (best.distance <= FACE_UNCERTAIN_THRESHOLD) {
    return {
      status: "uncertain",
      profile: best.profile,
      distance: Math.round(best.distance * 1000) / 1000,
      confidence: distanceToConfidence(best.distance),
    };
  }

  return {
    status: "unknown",
    distance: Math.round(best.distance * 1000) / 1000,
    confidence: distanceToConfidence(best.distance),
  };
}

/**
 * Prevents saving the same person again as a brand-new duplicate profile.
 */
export function findDuplicateFaceProfile(
  descriptor: number[],
  profiles: FaceProfile[],
): FaceProfile | null {
  let best: FaceProfile | null = null;
  let bestDist = FACE_DUPLICATE_THRESHOLD;
  for (const p of profiles) {
    if (!p.consentGiven) continue;
    const d = minDistanceToProfile(descriptor, p);
    if (d <= bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/**
 * Runs real on-device face detection + 68-point tiny landmark alignment + 128-d embedding.
 */
export async function detectAndRecognizeFaces(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
  profiles: FaceProfile[],
): Promise<FaceMatchResult[]> {
  await loadFaceModels();

  const detections = await faceapi
    .detectAllFaces(
      input,
      new faceapi.TinyFaceDetectorOptions({
        inputSize: 224,
        scoreThreshold: 0.5,
      }),
    )
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  return detections.map((det) => {
    const b = det.detection.box;
    const box: FaceDetectionBox = {
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
    };
    const descriptor = Array.from(det.descriptor);
    const match = matchFaceDescriptor(descriptor, profiles);
    return {
      ...match,
      box,
      descriptor,
    };
  });
}

/**
 * Crops a small thumbnail directly on-device around the detected face (only saved after explicit consent).
 */
export function cropFaceThumbnail(
  videoOrCanvas: HTMLVideoElement | HTMLCanvasElement,
  box: FaceDetectionBox,
  mirror = false,
): string {
  const srcW = videoOrCanvas instanceof HTMLVideoElement ? videoOrCanvas.videoWidth : videoOrCanvas.width;
  const srcH = videoOrCanvas instanceof HTMLVideoElement ? videoOrCanvas.videoHeight : videoOrCanvas.height;
  if (!srcW || !srcH) return "";

  const padX = box.width * 0.28;
  const padY = box.height * 0.34;
  const sx = Math.max(0, box.x - padX);
  const sy = Math.max(0, box.y - padY);
  const sw = Math.min(srcW - sx, box.width + padX * 2);
  const sh = Math.min(srcH - sy, box.height + padY * 2);

  const out = document.createElement("canvas");
  out.width = 128;
  out.height = 128;
  const ctx = out.getContext("2d");
  if (!ctx) return "";

  if (mirror) {
    ctx.translate(out.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(videoOrCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.78);
}

/**
 * Translates real browser / Android WebView camera permission failures into clear Hindi messages.
 */
export function formatCameraErrorMessage(err: unknown): string {
  const name = err && typeof err === "object" && "name" in err ? String((err as { name?: unknown }).name) : "";
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "कैमरा चलाने के लिए सुरक्षित HTTPS कनेक्शन ज़रूरी है।";
  }
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "कैमरा अनुमति अस्वीकार की गई। कृपया ब्राउज़र/Android सेटिंग्स में कैमरा अनुमति दें और फिर प्रयास करें।";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "इस डिवाइस पर यह कैमरा (फ्रंट/बैक) उपलब्ध नहीं है।";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "कैमरा किसी अन्य ऐप में उपयोग हो रहा है। कृपया उसे बंद करके दोबारा कोशिश करें।";
  }
  if (name === "OverconstrainedError") {
    return "चुना गया कैमरा मोड इस डिवाइस पर समर्थित नहीं है।";
  }
  return "कैमरा अनुमति नहीं मिली या कैमरा शुरू नहीं हो सका।";
}
