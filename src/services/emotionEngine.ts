import type { AvatarEmotion, AvatarGesture, AvatarMood, VoiceAssistantState } from "../types/zoya";

export interface EmotionAnalysis {
  emotion: AvatarEmotion;
  gesture: AvatarGesture;
  confidence: number; // 0..1 (conservative — never claims certainty about inner feelings)
  isLaughing: boolean;
  labelHi: string;
  labelEn: string;
  auraHex: string;
  secondaryHex: string;
  uncertain: boolean;
}

export const EMOTION_META: Record<
  AvatarEmotion,
  { labelHi: string; labelEn: string; auraHex: string; secondaryHex: string }
> = {
  happiness: {
    labelHi: "खुश",
    labelEn: "Happy",
    auraHex: "#f472b6",
    secondaryHex: "#fbbf24",
  },
  excitement: {
    labelHi: "उत्साहित",
    labelEn: "Excited",
    auraHex: "#fb7185",
    secondaryHex: "#fde047",
  },
  calmness: {
    labelHi: "शांत",
    labelEn: "Calm",
    auraHex: "#e879f9",
    secondaryHex: "#c084fc",
  },
  surprise: {
    labelHi: "हैरान",
    labelEn: "Surprised",
    auraHex: "#fbbf24",
    secondaryHex: "#f472b6",
  },
  confusion: {
    labelHi: "सोच में / जिज्ञासु",
    labelEn: "Curious",
    auraHex: "#a78bfa",
    secondaryHex: "#38bdf8",
  },
  sadness: {
    labelHi: "संवेदनशील",
    labelEn: "Empathetic",
    auraHex: "#60a5fa",
    secondaryHex: "#a78bfa",
  },
  serious: {
    labelHi: "गंभीर व ध्यानमग्न",
    labelEn: "Serious",
    auraHex: "#818cf8",
    secondaryHex: "#e879f9",
  },
};

const PATTERNS: Array<{ emotion: AvatarEmotion; regex: RegExp; weight: number }> = [
  {
    emotion: "excitement",
    regex:
      /\b(wow|amazing|awesome|yay|hurray|super|great news|excited|maza aa gaya|kamaal|jabardast|bahut badhiya|congrats|celebrate|party|jeete|jeet gaye)\b|वाह|कमाल|ज़बरदस्त|जबरदस्त|मज़ा आ गया|मजा आ गया|बधाई|बहुत बढ़िया|गज़ब|गजब|उत्साहित|जीत गए|खुशखबरी/i,
    weight: 1.05,
  },
  {
    emotion: "happiness",
    regex:
      /\b(happy|glad|smile|laugh|funny|joke|hilarious|haha|hehe|lol|love|radhe|cute|sweet|khush|hansi|hans|majak|mazaak|haso|accha laga|achha laga|shukriya|thanks|thank you|wonderful|nice)\b|खुश|हँस|हंस|मज़ाक|मजाक|चुटकुला|प्यार|राधे राधे|धन्यवाद|शुक्रिया|अच्छा लगा|बढ़िया|मुस्कुरा|प्रसन्न|आनंद|हा हा|ही ही|😄|😊|😂|🤣|❤️/i,
    weight: 0.95,
  },
  {
    emotion: "sadness",
    regex:
      /\b(sad|upset|cry|crying|hurt|lonely|miss you|sorry|depressed|worried|tension|stressed|dukhi|udaas|udas|rona|ro raha|pareshan|takleef|dard|bura laga|afsos)\b|दुखी|उदास|रो |रोना|परेशान|तकलीफ|तकलीफ़|दर्द|अफ़सोस|अफसोस|बुरा लगा|चिंता|टेंशन|अकेला|अकेली|माफ़|माफ|😢|😔|💔/i,
    weight: 1.0,
  },
  {
    emotion: "surprise",
    regex:
      /\b(omg|oh my god|really|seriously|unbelievable|shocked|surprise|no way|sach me|sachchi|kya baat|arey waah|hein|baap re|oh no|whoa)\b|सच में|सचमुच|अरे वाह|हैरान|चौंक|बाप रे|क्या बात है|ओह|यकीन नहीं|आश्चर्य|😲|😮|🤯/i,
    weight: 1.0,
  },
  {
    emotion: "confusion",
    regex:
      /\b(confused|understand|samajh nahi|samjh nahi|kaise|kyun|matlab|doubt|unclear|pata nahi|kya matlab|kaun|weird|strange)\b|समझ नहीं|कैसे करूँ|कैसे करूं|क्यों|मतलब|क्या मतलब|पता नहीं|असमंजस|कन्फ्यूज|कंफ्यूज|उलझन|शक|🤔|😕/i,
    weight: 0.85,
  },
  {
    emotion: "serious",
    regex:
      /\b(serious|important|urgent|focus|business|money|contract|legal|medical|doctor|exam|interview|decision|problem|issue|gambhir|zaroori|jaruri|mahatvapurn|sawal|kaam ki baat|dhyan se|dhyaan se)\b|गंभीर|ज़रूरी|जरूरी|महत्वपूर्ण|परीक्षा|इंटरव्यू|डॉक्टर|समस्या|फ़ैसला|फैसला|नियम|कानूनी|ध्यान से|जरुरी बात|सच्चाई|ज़िम्मेदारी|जिम्मेदारी/i,
    weight: 0.9,
  },
  {
    emotion: "calmness",
    regex:
      /\b(calm|peace|relax|bhajan|meditation|sleep|rest|good night|quiet|shant|shanti|aaram|aram|neend|sukoon|prarthana|dhanyawad|theek hai|thik hai|ok|okay)\b|शांत|शांति|आराम|सुकून|भजन|प्रार्थना|नींद|ध्यान|ठीक है|शुभ रात्रि|आरामदायक|🙏|🌸/i,
    weight: 0.7,
  },
];

const LAUGH_REGEX =
  /\b(haha|hahaha|hehe|lol|rofl|joke|funny|chutkula|haso|hansi|hans rahi|mazaak|majak)\b|हा\s*हा|ही\s*ही|हँस|हंस|चुटकुला|मज़ाक|मजाक|😂|🤣/i;

const GESTURE_RULES: Array<{ gesture: AvatarGesture; regex: RegExp }> = [
  {
    gesture: "bye",
    regex: /\b(bye|goodbye|good bye|see you|alvida|phir milenge|chalta hoon|chalti hoon|good night|shubh ratri)\b|अलविदा|बाय|फिर मिलेंगे|शुभ रात्रि|चलता हूँ|चलती हूँ|टाटा/i,
  },
  {
    gesture: "thanks",
    regex: /\b(thank you|thanks|thank u|shukriya|dhanyawad|dhanyavaad|thnx|ty)\b|धन्यवाद|शुक्रिया|आभार|थैंक यू|थैंक्स/i,
  },
  {
    gesture: "namaste",
    regex: /\b(namaste|namaskar|pranam|radhe radhe|radhe|jay shri krishna|jai shri krishna|hello|hey|hi zoya|hi)\b|नमस्ते|नमस्कार|प्रणाम|राधे राधे|जय श्री कृष्ण|हैलो|हेलो/i,
  },
  {
    gesture: "heart",
    regex: /\b(love you|pyar|pyaar|cute|sweet|dil|heart|happy|glad|smile|khush|khushi)\b|प्यार|दिल|प्यारी|खुश|खुशी|मुस्कुरा|❤️|💖|💕|😊/i,
  },
  {
    gesture: "cheer",
    regex: /\b(yay|hurray|congrats|congratulations|jeete|jeet gaye|shaabash|shabash|badhai|kamaal|super)\b|बधाई|शाबाश|जीत गए|कमाल|वाह|मज़ा आ गया|मजा आ गया/i,
  },
  {
    gesture: "wink",
    regex: /\b(wink|sharma|handsome|beautiful|khubsurat)\b|आँख मार|खूबसूरत|शर्मा|😉|😘/i,
  },
  {
    gesture: "thinking",
    regex: /\b(let me think|thinking|soch|sochne|kaise|kyun|what if|doubt|confused)\b|सोच रही|सोचने|कैसे|क्यों|उलझन|🤔/i,
  },
];

export function detectGestureFromText(
  userText?: string,
  zoyaText?: string,
  state?: VoiceAssistantState,
): AvatarGesture {
  const combined = `${zoyaText || ""} ${userText || ""}`.trim();
  if (combined) {
    for (const rule of GESTURE_RULES) {
      if (rule.regex.test(combined)) return rule.gesture;
    }
  }
  if (state === "THINKING" || state === "CONNECTING") return "thinking";
  return "none";
}

export function moodToEmotion(mood: AvatarMood): AvatarEmotion | null {
  if (mood === "auto") return null;
  if (mood === "happy") return "happiness";
  if (mood === "calm") return "calmness";
  if (mood === "concerned") return "sadness";
  return mood;
}

/**
 * Conservative, bilingual (Hindi, Awadhi, Hinglish, English) emotion detector
 * combining active assistant state, user caption, and ZOYA's reply transcript.
 * Never claims certainty over inner human feelings; defaults conservatively to calmness.
 */
export function detectConversationalEmotion(params: {
  userText?: string;
  zoyaText?: string;
  state: VoiceAssistantState;
  moodOverride?: AvatarMood;
}): EmotionAnalysis {
  const manual = params.moodOverride ? moodToEmotion(params.moodOverride) : null;
  const detectedGesture = detectGestureFromText(params.userText, params.zoyaText, params.state);
  if (manual) {
    const meta = EMOTION_META[manual];
    const manualGesture: AvatarGesture =
      detectedGesture !== "none"
        ? detectedGesture
        : manual === "happiness"
          ? "heart"
          : manual === "excitement"
            ? "cheer"
            : manual === "confusion"
              ? "thinking"
              : manual === "calmness"
                ? "namaste"
                : "none";
    return {
      emotion: manual,
      gesture: manualGesture,
      confidence: 1,
      isLaughing: manual === "happiness" || manual === "excitement" ? LAUGH_REGEX.test(`${params.userText || ""} ${params.zoyaText || ""}`) : false,
      labelHi: meta.labelHi,
      labelEn: meta.labelEn,
      auraHex: meta.auraHex,
      secondaryHex: meta.secondaryHex,
      uncertain: false,
    };
  }

  if (params.state === "ERROR") {
    const meta = EMOTION_META.sadness;
    return {
      emotion: "sadness",
      gesture: "thanks",
      confidence: 0.8,
      isLaughing: false,
      labelHi: "ध्यान रख रही हूँ",
      labelEn: "Error / Support",
      auraHex: "#fb7185",
      secondaryHex: meta.secondaryHex,
      uncertain: false,
    };
  }

  const userClean = (params.userText || "").trim();
  const zoyaClean = (params.zoyaText || "").trim();
  const combined = `${userClean} ${zoyaClean}`.trim();

  if (!combined) {
    const fallback: AvatarEmotion =
      params.state === "THINKING" || params.state === "CONNECTING"
        ? "confusion"
        : params.state === "SPEAKING"
          ? "happiness"
          : "calmness";
    const meta = EMOTION_META[fallback];
    return {
      emotion: fallback,
      gesture: detectedGesture !== "none" ? detectedGesture : fallback === "confusion" ? "thinking" : "namaste",
      confidence: 0.35,
      isLaughing: false,
      labelHi:
        params.state === "THINKING" || params.state === "CONNECTING"
          ? "सोच रही हूँ"
          : meta.labelHi,
      labelEn: meta.labelEn,
      auraHex: meta.auraHex,
      secondaryHex: meta.secondaryHex,
      uncertain: true,
    };
  }

  // Score user text slightly higher for empathy, ZOYA text slightly higher while speaking
  const userWeight = params.state === "SPEAKING" ? 0.9 : 1.15;
  const zoyaWeight = params.state === "SPEAKING" ? 1.15 : 0.75;

  const scores: Record<AvatarEmotion, number> = {
    happiness: 0,
    sadness: 0,
    surprise: 0,
    confusion: 0,
    excitement: 0,
    calmness: 0,
    serious: 0,
  };

  for (const rule of PATTERNS) {
    if (userClean && rule.regex.test(userClean)) {
      scores[rule.emotion] += rule.weight * userWeight;
    }
    if (zoyaClean && rule.regex.test(zoyaClean)) {
      scores[rule.emotion] += rule.weight * zoyaWeight;
    }
  }

  // Gentle curiosity cue when text ends with a question mark without stronger emotion
  if (/[?？]/.test(userClean) && scores.confusion < 0.5 && scores.sadness === 0) {
    scores.confusion += 0.4;
  }

  let best: AvatarEmotion = "calmness";
  let bestScore = 0;
  for (const key of Object.keys(scores) as AvatarEmotion[]) {
    if (scores[key] > bestScore) {
      bestScore = scores[key];
      best = key;
    }
  }

  const isLaughing =
    (best === "happiness" || best === "excitement" || bestScore === 0) &&
    LAUGH_REGEX.test(combined);
  if (isLaughing && bestScore < 0.8) {
    best = "happiness";
    bestScore = Math.max(bestScore, 0.9);
  }

  const uncertain = bestScore < 0.65;
  const meta = EMOTION_META[best];
  return {
    emotion: best,
    gesture:
      detectedGesture !== "none"
        ? detectedGesture
        : isLaughing
          ? "heart"
          : best === "excitement"
            ? "cheer"
            : best === "confusion"
              ? "thinking"
              : "none",
    confidence: Math.min(0.92, Math.max(0.25, bestScore / 1.8)),
    isLaughing,
    labelHi: meta.labelHi,
    labelEn: meta.labelEn,
    auraHex: meta.auraHex,
    secondaryHex: meta.secondaryHex,
    uncertain,
  };
}
