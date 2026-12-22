import type {
  CombinedIdentityResult,
  FaceMatchResult,
  FaceMatchStatus,
  SpeakerMatchResult,
  VoiceProfile,
} from "../types/zoya";

/**
 * On-Device Acoustic Speaker Recognition Engine (100% local, zero cloud biometric upload).
 *
 * Extracts a compact L2-normalized 20-d vocal fingerprint from voiced 16kHz PCM frames:
 * - 16 log-energy Mel/Bark-like spectral envelope bands (captures vocal tract timbre)
 * - Spectral centroid & rolloff
 * - Mean fundamental frequency (F0 via autocorrelation) & normalized pitch spread
 *
 * HONEST LIMITATION: Browser-level acoustic voiceprints support conversational personalization
 * only. They cannot guarantee 100% defense against audio playback/spoofing and must NEVER be
 * used alone as authentication or Admin/PIN bypass.
 */

export const SPEAKER_EMBEDDING_DIM = 20;
export const SPEAKER_MATCH_THRESHOLD = 0.87;
export const SPEAKER_UNCERTAIN_THRESHOLD = 0.78;
export const SPEAKER_MARGIN_THRESHOLD = 0.04;
export const SPEAKER_MAX_F0_DIFF_RATIO = 0.42; // Reject huge pitch mismatches (e.g. different voice register)
export const SPEAKER_MIN_VOICED_ENROLL_SEC = 1.2;
export const SPEAKER_MIN_VOICED_VERIFY_SEC = 0.9;

export const VOICE_MSG_OWNER_RECOGNIZED = "नमस्ते छोटू जी! मैं आपकी आवाज पहचान गई हूँ।";
export const VOICE_MSG_UNKNOWN =
  "मैं आपकी आवाज अभी पहचान नहीं पाई हूँ। आप चाहें तो अपना नाम बता सकते हैं।";
export const VOICE_MSG_OWNER_MISMATCH = "यह आवाज छोटू जी की रजिस्टर्ड आवाज से मैच नहीं हुई है।";
export const VOICE_MSG_UNCLEAR =
  "आवाज़ साफ नहीं सुनाई दी या शोर ज़्यादा है — मैं अनुमान नहीं लगाऊँगी। कृपया शांत जगह पर स्पष्ट बोलें।";
export const VOICE_MSG_PAUSED = "वॉइस पहचान अभी रुकी हुई है (Paused)।";
export const VOICE_SPOOF_LIMITATION_NOTE =
  "सुरक्षा सीमा: वॉइस रिकग्निशन केवल बातचीत में पहचान का संकेत है। यह रिकॉर्ड की गई आवाज़ से 100% सुरक्षा नहीं देता — Admin Access या निजी अकाउंट कार्य के लिए PIN अनिवार्य है।";

export function formatRecognizedSpeakerMessage(name: string, isOwner: boolean): string {
  if (isOwner) return VOICE_MSG_OWNER_RECOGNIZED;
  return `मैंने आपकी आवाज पहचान ली है। आपका नाम ${name} है।`;
}

export interface ExtractedVoiceFeatures {
  ok: boolean;
  embedding: number[];
  meanF0Hz: number;
  voicedSeconds: number;
  snrEstimate: number;
  reason?: "too_short" | "too_quiet" | "noisy";
  messageHi?: string;
}

const BAND_COUNT = 16;
const FFT_SIZE = 512; // 32ms @ 16kHz
const HOP_SIZE = 256; // 16ms hop

function resampleTo16k(samples: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000 || samples.length === 0) return samples;
  const ratio = sourceRate / 16000;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += samples[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : samples[Math.min(start, samples.length - 1)];
  }
  return out;
}

function estimateF0Hz(frame: Float32Array, sampleRate = 16000): number {
  // Autocorrelation over human speech range: 70Hz to 380Hz
  const minLag = Math.floor(sampleRate / 380);
  const maxLag = Math.min(frame.length - 2, Math.floor(sampleRate / 70));
  let energy = 0;
  for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
  if (energy < 1e-4) return 0;

  let bestLag = 0;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const len = frame.length - lag;
    for (let i = 0; i < len; i++) {
      corr += frame[i] * frame[i + lag];
    }
    const norm = corr / energy;
    if (norm > bestCorr) {
      bestCorr = norm;
      bestLag = lag;
    }
  }
  // Only accept strongly periodic (voiced) speech frames
  if (bestCorr < 0.34 || bestLag === 0) return 0;
  return sampleRate / bestLag;
}

function computeZeroCrossingRate(frame: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < frame.length; i++) {
    if ((frame[i] >= 0 && frame[i - 1] < 0) || (frame[i] < 0 && frame[i - 1] >= 0)) {
      crossings++;
    }
  }
  return crossings / Math.max(1, frame.length - 1);
}

/**
 * Lightweight deterministic DFT magnitude spectrum (first 128 bins -> 100Hz..4000Hz voiced focus)
 * computed over a Hanning-windowed 512-sample frame.
 */
function computeSpectrumMagnitudes(frame: Float32Array, bins: number): Float32Array {
  const N = frame.length;
  const mags = new Float32Array(bins);
  const twoPiOverN = (2 * Math.PI) / N;
  for (let k = 0; k < bins; k++) {
    let re = 0;
    let im = 0;
    const w = twoPiOverN * k;
    for (let n = 0; n < N; n += 2) {
      const hann = 0.5 * (1 - Math.cos(twoPiOverN * n));
      const x = frame[n] * hann;
      const angle = w * n;
      re += x * Math.cos(angle);
      im -= x * Math.sin(angle);
    }
    mags[k] = Math.sqrt(re * re + im * im);
  }
  return mags;
}

function hzToMel(hz: number): number {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel: number): number {
  return 700 * (Math.pow(10, mel / 2595) - 1);
}

const MEL_BAND_EDGES = (() => {
  const minMel = hzToMel(120);
  const maxMel = hzToMel(4200);
  const edges: number[] = [];
  for (let i = 0; i <= BAND_COUNT; i++) {
    edges.push(melToHz(minMel + ((maxMel - minMel) * i) / BAND_COUNT));
  }
  return edges;
})();

export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (const v of vec) normSq += v * v;
  const norm = Math.sqrt(normSq);
  if (!Number.isFinite(norm) || norm < 1e-8) return vec.map(() => 0);
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  if (denom < 1e-8) return 0;
  return dot / denom;
}

/**
 * Extracts a compact L2-normalized 20-d speaker embedding strictly from voiced speech frames.
 * Automatically ignores silence and hiss (basic VAD + noise rejection).
 */
export function extractVoiceEmbedding(
  rawSamples: Float32Array,
  sampleRate: number,
  minVoicedSeconds = SPEAKER_MIN_VOICED_VERIFY_SEC,
): ExtractedVoiceFeatures {
  const samples = resampleTo16k(rawSamples, sampleRate);
  if (samples.length < FFT_SIZE * 4) {
    return {
      ok: false,
      embedding: [],
      meanF0Hz: 0,
      voicedSeconds: 0,
      snrEstimate: 0,
      reason: "too_short",
      messageHi: VOICE_MSG_UNCLEAR,
    };
  }

  // First pass: frame RMS energies to estimate adaptive noise floor (VAD)
  const frameRms: number[] = [];
  for (let start = 0; start + FFT_SIZE <= samples.length; start += HOP_SIZE) {
    let sumSq = 0;
    for (let i = 0; i < FFT_SIZE; i++) {
      const s = samples[start + i];
      sumSq += s * s;
    }
    frameRms.push(Math.sqrt(sumSq / FFT_SIZE));
  }
  const sortedRms = [...frameRms].sort((a, b) => a - b);
  const rawFloor = sortedRms[Math.floor(sortedRms.length * 0.12)] || 0.004;
  const peakRms = sortedRms[Math.floor(sortedRms.length * 0.92)] || 0;
  // If a user speaks continuously across the clip without silent gaps, rawFloor rises toward speech RMS.
  // Cap the effective noise floor so real continuous speech is never self-cancelled by VAD.
  const noiseFloor = Math.max(0.004, Math.min(rawFloor, peakRms * 0.32, 0.045));
  const snrEstimate = peakRms / Math.max(0.004, rawFloor);

  if (peakRms < 0.014) {
    return {
      ok: false,
      embedding: [],
      meanF0Hz: 0,
      voicedSeconds: 0,
      snrEstimate: Math.round(snrEstimate * 10) / 10,
      reason: "too_quiet",
      messageHi: VOICE_MSG_UNCLEAR,
    };
  }

  const speechThresh = Math.max(0.016, Math.min(peakRms * 0.45, noiseFloor * 1.9));
  const bandsAccum = new Array(BAND_COUNT).fill(0);
  const f0Values: number[] = [];
  let centroidAccum = 0;
  let rolloffAccum = 0;
  let voicedCount = 0;

  const bins = 136; // covers 0..~4250 Hz at 16kHz / 512 FFT
  const binHz = 16000 / FFT_SIZE;

  for (let fi = 0, start = 0; start + FFT_SIZE <= samples.length; fi++, start += HOP_SIZE) {
    const rms = frameRms[fi];
    if (rms < speechThresh) continue;

    const frame = samples.subarray(start, start + FFT_SIZE);
    const zcr = computeZeroCrossingRate(frame);
    // Reject high-ZCR unvoiced hiss/static noise
    if (zcr > 0.28) continue;

    const f0 = estimateF0Hz(frame, 16000);
    if (f0 <= 0) continue; // Only voiced human speech frames contribute to speaker identity

    const mags = computeSpectrumMagnitudes(frame, bins);
    let totalMag = 0;
    let weightedHz = 0;
    for (let k = 1; k < bins; k++) {
      const m = mags[k];
      totalMag += m;
      weightedHz += m * (k * binHz);
    }
    if (totalMag < 1e-6) continue;

    const centroid = weightedHz / totalMag;
    let cumMag = 0;
    let rolloffHz = 4200;
    for (let k = 1; k < bins; k++) {
      cumMag += mags[k];
      if (cumMag >= totalMag * 0.85) {
        rolloffHz = k * binHz;
        break;
      }
    }

    // Integrate energy across 16 Mel-spaced frequency bands
    const frameBands = new Array(BAND_COUNT).fill(0);
    for (let b = 0; b < BAND_COUNT; b++) {
      const lo = MEL_BAND_EDGES[b];
      const hi = MEL_BAND_EDGES[b + 1];
      let bandEnergy = 0;
      let bandCount = 0;
      for (let k = 1; k < bins; k++) {
        const hz = k * binHz;
        if (hz >= lo && hz <= hi) {
          bandEnergy += mags[k];
          bandCount++;
        }
      }
      frameBands[b] = bandCount > 0 ? Math.log(1 + (bandEnergy / bandCount) * 8) : 0;
    }

    // Cepstral-like mean removal per frame reduces microphone volume/gain bias
    const meanBand = frameBands.reduce((a, b) => a + b, 0) / BAND_COUNT;
    for (let b = 0; b < BAND_COUNT; b++) {
      bandsAccum[b] += frameBands[b] - meanBand;
    }

    f0Values.push(f0);
    centroidAccum += centroid / 4000;
    rolloffAccum += rolloffHz / 4500;
    voicedCount++;
  }

  const voicedSeconds = Math.round(((voicedCount * HOP_SIZE) / 16000) * 100) / 100;
  if (voicedSeconds < minVoicedSeconds || voicedCount < 8) {
    return {
      ok: false,
      embedding: [],
      meanF0Hz: 0,
      voicedSeconds,
      snrEstimate: Math.round(snrEstimate * 10) / 10,
      reason: snrEstimate < 1.8 ? "noisy" : "too_short",
      messageHi: VOICE_MSG_UNCLEAR,
    };
  }

  const meanF0Hz = f0Values.reduce((a, b) => a + b, 0) / f0Values.length;
  const f0Var =
    f0Values.reduce((acc, v) => acc + (v - meanF0Hz) * (v - meanF0Hz), 0) / f0Values.length;
  const f0Std = Math.sqrt(f0Var);

  const rawVec: number[] = [
    ...bandsAccum.map((x) => x / voicedCount),
    (centroidAccum / voicedCount) * 1.4,
    (rolloffAccum / voicedCount) * 1.1,
    ((meanF0Hz - 165) / 120) * 1.3,
    Math.min(1.5, f0Std / 70) * 0.6,
  ];

  return {
    ok: true,
    embedding: normalizeVector(rawVec),
    meanF0Hz: Math.round(meanF0Hz * 10) / 10,
    voicedSeconds,
    snrEstimate: Math.round(snrEstimate * 10) / 10,
  };
}

/**
 * Matches a 20-d speaker embedding strictly against consented profiles ONLY.
 * - Rejects unconsented profiles
 * - Applies strict cosine similarity + margin gap + F0 register check
 * - Returns `owner_mismatch` when an Owner profile exists and the voice clearly doesn't match Owner
 * - Never guesses unknown speakers or low-confidence ties
 */
export function matchVoiceEmbedding(
  embedding: number[],
  meanF0Hz: number,
  profiles: VoiceProfile[],
  voicedSeconds?: number,
): SpeakerMatchResult {
  if (!Array.isArray(embedding) || embedding.length !== SPEAKER_EMBEDDING_DIM) {
    return { status: "unclear", voicedSeconds, messageHi: VOICE_MSG_UNCLEAR };
  }

  const consented = profiles.filter((p) => p.consentGiven && p.embeddings.length > 0);
  if (consented.length === 0) {
    return { status: "unknown", meanF0Hz, voicedSeconds, messageHi: VOICE_MSG_UNKNOWN };
  }

  const scored = consented
    .map((profile) => {
      let bestSim = -1;
      for (const sample of profile.embeddings) {
        if (sample.length !== SPEAKER_EMBEDDING_DIM) continue;
        const sim = cosineSimilarity(embedding, sample);
        if (sim > bestSim) bestSim = sim;
      }
      const f0DiffRatio =
        profile.meanF0Hz > 0 && meanF0Hz > 0
          ? Math.abs(meanF0Hz - profile.meanF0Hz) / Math.max(profile.meanF0Hz, meanF0Hz)
          : 0;
      // Penalize clear vocal register mismatch (e.g., high vs low voice)
      const adjusted = f0DiffRatio > SPEAKER_MAX_F0_DIFF_RATIO ? bestSim - 0.18 : bestSim;
      return { profile, similarity: adjusted, rawSim: bestSim, f0DiffRatio };
    })
    .filter((s) => Number.isFinite(s.similarity))
    .sort((a, b) => b.similarity - a.similarity);

  if (scored.length === 0) {
    return { status: "unknown", meanF0Hz, voicedSeconds, messageHi: VOICE_MSG_UNKNOWN };
  }

  const best = scored[0];
  const second = scored[1];
  const marginOk = !second || best.similarity - second.similarity >= SPEAKER_MARGIN_THRESHOLD;
  const pct = Math.max(0, Math.min(100, Math.round(best.rawSim * 100)));

  if (best.similarity >= SPEAKER_MATCH_THRESHOLD && marginOk) {
    return {
      status: "matched",
      profile: best.profile,
      similarity: pct,
      meanF0Hz,
      voicedSeconds,
      messageHi: formatRecognizedSpeakerMessage(
        best.profile.nickname || best.profile.personName,
        best.profile.isOwner,
      ),
    };
  }

  if (best.similarity >= SPEAKER_UNCERTAIN_THRESHOLD) {
    return {
      status: "uncertain",
      profile: best.profile,
      similarity: pct,
      meanF0Hz,
      voicedSeconds,
      messageHi: `आवाज़ में थोड़ा संदेह है — क्या आप ${best.profile.personName} हैं?`,
    };
  }

  const ownerProfile = consented.find((p) => p.isOwner);
  if (ownerProfile) {
    return {
      status: "owner_mismatch",
      similarity: pct,
      meanF0Hz,
      voicedSeconds,
      messageHi: VOICE_MSG_OWNER_MISMATCH,
    };
  }

  return {
    status: "unknown",
    similarity: pct,
    meanF0Hz,
    voicedSeconds,
    messageHi: VOICE_MSG_UNKNOWN,
  };
}

/**
 * Resolves Face and Voice identities STRICTLY SEPARATELY without silently assuming
 * they belong to the same person.
 */
export function resolveCombinedIdentity(params: {
  face?: FaceMatchResult | null;
  facePaused?: boolean;
  cameraActive?: boolean;
  voice?: SpeakerMatchResult | null;
  voicePaused?: boolean;
  voiceActive?: boolean;
}): CombinedIdentityResult {
  const checkedAt = Date.now();
  const faceStatus: FaceMatchStatus | "unavailable" | "paused" = params.facePaused
    ? "paused"
    : !params.cameraActive || !params.face
      ? "unavailable"
      : params.face.status;

  const voiceStatus: SpeakerMatchResult["status"] | "unavailable" | "paused" = params.voicePaused
    ? "paused"
    : !params.voiceActive || !params.voice
      ? "unavailable"
      : params.voice.status;

  const faceName = params.face?.profile?.personName;
  const voiceName = params.voice?.profile?.personName;
  const isOwnerFace = Boolean(params.face?.profile?.isOwner);
  const isOwnerVoice = Boolean(params.voice?.profile?.isOwner);

  const faceAvailable = faceStatus !== "unavailable" && faceStatus !== "paused";
  const voiceAvailable = voiceStatus !== "unavailable" && voiceStatus !== "paused";

  if (!faceAvailable && !voiceAvailable) {
    return {
      status: "none",
      faceStatus,
      voiceStatus,
      summaryHi: "अभी चेहरा या आवाज़ में से कोई पहचान उपलब्ध नहीं है।",
      checkedAt,
    };
  }

  if (faceAvailable && !voiceAvailable) {
    const label =
      faceStatus === "matched" && faceName
        ? `केवल चेहरा उपलब्ध: ${faceName} पहचाने गए (आवाज़ का मिलान अभी उपलब्ध नहीं)।`
        : faceStatus === "uncertain" && faceName
          ? `केवल चेहरा उपलब्ध: शायद ${faceName}, पुष्टि आवश्यक।`
          : "केवल चेहरा उपलब्ध: Unknown Person (आवाज़ उपलब्ध नहीं)।";
    return {
      status: faceStatus === "uncertain" ? "uncertain" : "face_only",
      faceStatus,
      voiceStatus,
      faceName,
      isOwnerFace,
      summaryHi: label,
      checkedAt,
    };
  }

  if (!faceAvailable && voiceAvailable) {
    const label =
      voiceStatus === "matched" && voiceName
        ? `केवल आवाज़ उपलब्ध: ${voiceName} पहचाने गए (चेहरे का मिलान अभी उपलब्ध नहीं)।`
        : voiceStatus === "uncertain" && voiceName
          ? `केवल आवाज़ उपलब्ध: शायद ${voiceName}, पुष्टि आवश्यक।`
          : voiceStatus === "owner_mismatch"
            ? VOICE_MSG_OWNER_MISMATCH
            : "केवल आवाज़ उपलब्ध: Unknown Speaker (चेहरा उपलब्ध नहीं)।";
    return {
      status: voiceStatus === "uncertain" || voiceStatus === "unclear" ? "uncertain" : "voice_only",
      faceStatus,
      voiceStatus,
      voiceName,
      isOwnerVoice,
      summaryHi: label,
      checkedAt,
    };
  }

  // Both modalities are available — compare strictly separately!
  if (faceStatus === "matched" && voiceStatus === "matched") {
    const samePerson =
      (isOwnerFace && isOwnerVoice) ||
      (faceName && voiceName && faceName.trim().toLowerCase() === voiceName.trim().toLowerCase());
    if (samePerson) {
      return {
        status: "both_match",
        faceStatus,
        voiceStatus,
        faceName,
        voiceName,
        isOwnerFace,
        isOwnerVoice,
        summaryHi: isOwnerFace
          ? "चेहरा और आवाज़ दोनों छोटू जी से मैच हुए।"
          : `चेहरा और आवाज़ दोनों ${faceName} से मैच हुए।`,
        checkedAt,
      };
    }
    return {
      status: "mismatch",
      faceStatus,
      voiceStatus,
      faceName,
      voiceName,
      isOwnerFace,
      isOwnerVoice,
      summaryHi: `पहचान में अंतर: चेहरा ${faceName} का दिख रहा है, लेकिन आवाज़ ${voiceName} की लग रही है। कृपया पुष्टि करें।`,
      checkedAt,
    };
  }

  if (
    faceStatus === "matched" &&
    (voiceStatus === "owner_mismatch" || voiceStatus === "unknown")
  ) {
    return {
      status: "mismatch",
      faceStatus,
      voiceStatus,
      faceName,
      isOwnerFace,
      summaryHi: isOwnerFace
        ? "पहचान में अंतर: चेहरा छोटू जी का दिख रहा है, लेकिन आवाज़ रजिस्टर्ड छोटू जी की आवाज़ से मैच नहीं हुई।"
        : `पहचान में अंतर: चेहरा ${faceName} का दिख रहा है, लेकिन आवाज़ अपरिचित (Unknown Speaker) है।`,
      checkedAt,
    };
  }

  if (voiceStatus === "matched" && faceStatus === "unknown") {
    return {
      status: "mismatch",
      faceStatus,
      voiceStatus,
      voiceName,
      isOwnerVoice,
      summaryHi: isOwnerVoice
        ? "पहचान में अंतर: आवाज़ छोटू जी की लग रही है, लेकिन सामने दिख रहा चेहरा रजिस्टर्ड नहीं है।"
        : `पहचान में अंतर: आवाज़ ${voiceName} की है, लेकिन चेहरा अनजान (Unknown Person) है।`,
      checkedAt,
    };
  }

  if (faceStatus === "uncertain" || voiceStatus === "uncertain" || voiceStatus === "unclear") {
    return {
      status: "uncertain",
      faceStatus,
      voiceStatus,
      faceName,
      voiceName,
      isOwnerFace,
      isOwnerVoice,
      summaryHi: "पहचान पूरी तरह निश्चित नहीं है — कृपया नाम की पुष्टि करें।",
      checkedAt,
    };
  }

  return {
    status: "unknown_both",
    faceStatus,
    voiceStatus,
    summaryHi: "Unknown Person / Unknown Speaker — चेहरा और आवाज़ दोनों अनजान हैं।",
    checkedAt,
  };
}
