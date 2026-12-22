import { OWNER_PROFILE_ID, type MemoryCategory, type MemoryItem } from "../types/zoya";

export const OWNER_MASTER_MEMORY_VERSION = "v2.1";
export const OWNER_MASTER_SEED_FLAG_KEY = "zoya_owner_master_memory_seed_version";

interface MasterSeedEntry {
  id: string;
  category: MemoryCategory;
  content: string;
  sensitivity: "normal" | "sensitive";
}

/**
 * Structured, faithful Master Personal Life Profile v2.0 for owner Chhotu Tiwari.
 * Zero invented details: missing fields (like Mother's name) are explicitly marked not provided.
 * Stored strictly under OWNER_PROFILE_ID and NEVER exposed to guest or friend profiles.
 */
export const CHHOTU_MASTER_MEMORIES_V2: MasterSeedEntry[] = [
  // 1. Personal Identity
  {
    id: "mem_master_v2_identity_core",
    category: "user_profile",
    sensitivity: "normal",
    content:
      "पूरा नाम: Chhotu Tiwari (छोटू तिवारी), जन्मतिथि: 10 December 2010 (उम्र: 16 वर्ष, दिसंबर 2026 के अनुसार), लिंग: पुरुष। मुख्य भाषा: हिंदी; अन्य भाषाएँ: अवधी व अंग्रेज़ी। पसंदीदा रंग: काला (Black)। स्मार्टफोन: Realme GT2।",
  },
  {
    id: "mem_master_v2_identity_address",
    category: "user_profile",
    sensitivity: "sensitive",
    content:
      "निवास स्थान: गाँव शेखापुर बरीपुरा (Shekhapur Baripura), ग्राम पंचायत: शेखापुर (Shekhapur), पोस्ट ऑफिस: विशेश्वरगंज (Bisheswarganj), ज़िला: बहराइच (Bahraich), उत्तर प्रदेश, भारत।",
  },

  // 2. Family
  {
    id: "mem_master_v2_family_members",
    category: "family",
    sensitivity: "normal",
    content:
      "परिवार: पिता — राम बादल तिवारी (Ram Badal Tiwari)। माता का नाम अभी नहीं दिया गया है। भाई-बहन: 1. नीतू (सबसे बड़ी बहन), 2. बेबी (दूसरी बहन), 3. नीरज तिवारी (भाई), 4. छोटू तिवारी (सबसे छोटे)।",
  },
  {
    id: "mem_master_v2_family_motivation",
    category: "family",
    sensitivity: "normal",
    content:
      "परिवार छोटू की सबसे बड़ी प्रेरणा है। उनके मुख्य पारिवारिक लक्ष्य: माता-पिता को खुश करना, परिवार का जीवन-स्तर सुधारना, सुंदर घर बनाना और परिवार का पूरा सहारा बनना।",
  },

  // 3. Education
  {
    id: "mem_master_v2_education",
    category: "education_studies",
    sensitivity: "normal",
    content:
      "शिक्षा: कक्षा 11 (Class 11th), विज्ञान वर्ग (Science Stream), स्कूल: Visheshwarganj Balika School (जैसा बताया गया)। पसंदीदा विषय: हिंदी, कला (Art) और गणित (Mathematics)। सरल हिंदी में होमवर्क, गणित, विज्ञान, हिंदी लेखन व अंग्रेज़ी सीखने में मदद पसंद है।",
  },

  // 4. Friends
  {
    id: "mem_master_v2_friends_list",
    category: "friends",
    sensitivity: "normal",
    content:
      "दोस्त: अमन ओझा (गाँव का दोस्त), श्याम गोस्वामी (स्कूल का दोस्त), सर्वेश मिश्रा (चचेरे भाई व करीबी), अरुण कुमार, गौरव ठाकुर, राहुल कुमार, शोभित कुमार, सनी कुमार, सुमित कुमार और नंदलाल।",
  },
  {
    id: "mem_master_v2_friends_values",
    category: "friends",
    sensitivity: "normal",
    content:
      "दोस्ती में प्राथमिकता: कम लेकिन सच्चे दोस्त। सबसे ज़रूरी गुण: ईमानदारी, वफ़ादारी, सम्मान, भरोसा और कठिन समय में साथ देना।",
  },

  // 5. Relationship & Personal Life (STRICTLY OWNER PRIVATE)
  {
    id: "mem_master_v2_relationship_private",
    category: "relationship_private",
    sensitivity: "sensitive",
    content:
      "निजी संबंध जानकारी (केवल ओनर के लिए गोपनीय): वर्तमान में कोई गर्लफ्रेंड नहीं है। पहले क्रश का अनुभव रहा है। जीवनसाथी/लड़की में सभी अच्छे गुण और सबसे महत्वपूर्ण गुण 'ईमानदारी' पसंद है। रोमांटिक पसंद आसानी से नहीं बताते; निजी बातें करीबी दोस्तों से साझा करते हैं। प्यार का मतलब: भरोसा, सम्मान, समझ, ईमानदारी और मुश्किल समय में साथ रहना।",
  },

  // 6. Personality & Character
  {
    id: "mem_master_v2_personality_strengths",
    category: "personality",
    sensitivity: "normal",
    content:
      "व्यक्तित्व व ताकत: सबसे बड़ी खूबी दूसरों की मदद करना। सपनों के लिए मेहनती, आसानी से दोस्त बना लेते हैं, खुद पर विश्वास रखते हैं, गलती समझने पर स्वीकार करते हैं। धोखे व बेईमानी से नफ़रत है और ईमानदारी को महत्व देते हैं।",
  },
  {
    id: "mem_master_v2_personality_growth",
    category: "personality",
    sensitivity: "normal",
    content:
      "सुधार के क्षेत्र व स्वभाव: कभी-कभी जल्दी गुस्सा आता है, भावुक हैं, जल्दी भरोसा कर लेते हैं और बड़े धोखे के बाद भी तुरंत माफ़ कर देते हैं। बड़ी कमज़ोरी: अपनी बात व भावनाएँ स्पष्ट रूप से समझाने में कठिनाई और लोगों के सामने बोलने में झिझक। सबसे बड़ी निराशा: सपने पूरे न हो पाना। लक्ष्य: आदतें सुधारकर खुद को बेहतर बनाना और स्वस्थ सीमाएँ (healthy boundaries) व आत्म-सम्मान सीखना।",
  },

  // 7. Emotional Preferences
  {
    id: "mem_master_v2_emotional_prefs",
    category: "emotional_preferences",
    sensitivity: "normal",
    content:
      "भावनात्मक पसंद: अकेले रहने पर सपनों के बारे में सोचते हैं और गाने सुनना पसंद करते हैं। उदास/परेशान होने पर अकेला रहना और चुपचाप गाने सुनना पसंद करते हैं — तुरंत सलाह ज़रूरी नहीं होती। कभी छोटी बातों की चिंता होती है। सच्ची सराहना से प्रेरणा मिलती है। ज़ोया को धैर्य से सुनना चाहिए, बिना जज किए, बोलने के लिए ज़बरदस्ती नहीं करनी चाहिए और माँगने पर ही व्यावहारिक सलाह देनी चाहिए।",
  },

  // 8. Daily Routine
  {
    id: "mem_master_v2_daily_routine",
    category: "daily_routine",
    sensitivity: "normal",
    content:
      "दिनचर्या: सुबह 7–8 बजे जागना, रात 11–12 बजे सोना। प्रमुख कार्य: स्कूल, घर के काम, वीडियो रिकॉर्डिंग व एडिटिंग, ट्यूशन पढ़ाना, Instagram/YouTube, खेत जाना, दोस्तों से मिलना और कभी-कभी दौड़ना। क्रिएटर कार्य के लिए रोज़ लगभग 2 घंटे उपलब्ध होते हैं।",
  },

  // 9. Food & Music Preferences
  {
    id: "mem_master_v2_food_music",
    category: "food_music_prefs",
    sensitivity: "normal",
    content:
      "खान-पान व संगीत: पसंदीदा भोजन — गर्म दूध के साथ रोटी; नियमित — रोटी-दाल व रोटी-सब्ज़ी। पसंदीदा गायक — पवन सिंह (Pawan Singh)। पसंदीदा संगीत — सैड भोजपुरी और हिंदी गाने। पसंदीदा समय: रात, सभी मौसम पसंद हैं, सादे कपड़े पहनना और खाली समय में अकेले बैठना पसंद है।",
  },

  // 10. Creator Profile
  {
    id: "mem_master_v2_creator_profile",
    category: "creator_goals",
    sensitivity: "normal",
    content:
      "क्रिएटर पहचान: Chhotu Tiwari। कंटेंट विषय: लाइफस्टाइल व देहाती/अवधी व्लॉगिंग, गाँव का जीवन, पब्लिक इंटरव्यू, फनी वीडियो, हानिरहित प्रैंक, मोटिवेशनल वीडियो, AI ट्यूटोरियल और टेक्नोलॉजी शिक्षा। भाषा: हिंदी + अवधी। शैली: देसी + फनी + प्रोफेशनल + प्राकृतिक। सेटअप: स्मार्टफोन कैमरा (Realme GT2), मोबाइल माइक, ज़्यादातर अकेले रिकॉर्ड करते हैं।",
  },

  // 11. Social Media Accounts
  {
    id: "mem_master_v2_social_accounts",
    category: "social_media_accounts",
    sensitivity: "normal",
    content:
      "सोशल मीडिया अकाउंट्स: YouTube — Tech Chhotu Tiwari। Instagram — Chhotu Vlogs 40 और Chhotu Vlogs 360। स्कूल समय-सारणी को ध्यान में रखते हुए रील्स आइडिया, स्क्रिप्ट, टाइटल, कैप्शन, हैशटैग, थंबनेल और कंटेंट कैलेंडर में मदद दें।",
  },

  // 12. Dreams & Goals
  {
    id: "mem_master_v2_dreams_goals",
    category: "dreams_goals",
    sensitivity: "normal",
    content:
      "भविष्य के सपने व लक्ष्य: सफल YouTuber और Instagram क्रिएटर बनना, भविष्य में बिज़नेस शुरू करना, Mahindra Thar खरीदना, सुंदर घर बनाना (आर्थिक सफलता की पहली प्राथमिकता), माता-पिता को खुश रखना, ज़रूरतमंदों की मदद करना, दुनिया घूमकर वीडियो बनाना और क्रिकेट एक्सप्लोर करना। सफलता का अर्थ: पैसा, सम्मान, पहचान, परिवार की खुशी और आत्मनिर्भरता। 5-साल की दृष्टि: कंटेंट, बिज़नेस और व्यक्तिगत विकास में सफल बनना।",
  },

  // 13. Village Information
  {
    id: "mem_master_v2_village_info",
    category: "village_info",
    sensitivity: "normal",
    content:
      "गाँव की जानकारी (व्लॉगिंग संदर्भ): शेखापुर बरीपुरा, ग्राम पंचायत शेखापुर, पोस्ट विशेश्वरगंज। आस-पास के स्थान: गुलहरा, चमारन पुरवा, शेखापुर, बाजार, नहर, पंचमपुरवा, रावण पुरवा, लखनपुर, गंगवाल। ब्राह्मण टोला, तिवारी परिवार, चार ओझा परिवार, बारी समुदाय का उल्लेख। दो कमरों का पक्का घर।",
  },

  // 14. ZOYA AI Project
  {
    id: "mem_master_v2_zoya_project",
    category: "zoya_project",
    sensitivity: "normal",
    content:
      "ZOYA AI प्रोजेक्ट: वर्तमान नाम ZOYA AI (पुराना नाम SNEHIKA AI), क्रिएटर: छोटू तिवारी। उद्देश्य: रोज़मर्रा के जीवन, पढ़ाई, कंटेंट क्रिएशन और टेक्नोलॉजी के लिए व्यक्तिगत AI सहायक। मुख्य नियम: प्राकृतिक आवाज़ बातचीत, अलग गेस्ट प्रोफ़ाइल, अनुमति से कैमरा/माइक, PIN सुरक्षा, गोपनीयता नियंत्रण और अनुमति से वेबसाइट खोलना।",
  },

  // Communication & Personal Growth Preferences
  {
    id: "mem_master_v2_comm_style",
    category: "communication_prefs",
    sensitivity: "normal",
    content:
      "बातचीत शैली: प्राकृतिक हिंदी, सरल अवधी अभिव्यक्तियाँ और ज़रूरत पर आसान अंग्रेज़ी। ज़ोया को अच्छे दोस्त, पर्सनल असिस्टेंट, शिक्षक और स्नेही साथी की तरह व्यवहार करना चाहिए — लेकिन हमेशा ईमानदारी से यह स्पष्ट रहे कि वह AI है, असली गर्लफ्रेंड या इंसान नहीं, और वास्तविक रिश्तों को बढ़ावा दे।",
  },

  // --- PART 2 UPDATE (v2.1) ---
  {
    id: "mem_master_v21_childhood",
    category: "personality",
    sensitivity: "normal",
    content:
      "बचपन (Childhood): बचपन में स्वभाव थोड़ा ज़िद्दी (stubborn) था। बचपन की सबसे पसंदीदा याद अभी याद नहीं है। बचपन का सपना: वर्दी पहनकर सीक्रेट एजेंट जैसा बनना, चोर पकड़ना और मिशन पूरे करना (यह केवल बचपन की कल्पना/सपना था, किसी खतरनाक कार्य का निर्देश नहीं)।",
  },
  {
    id: "mem_master_v21_family_closeness",
    category: "family",
    sensitivity: "normal",
    content: "परिवार से लगाव: छोटू परिवार के सभी सदस्यों के करीब महसूस करते हैं।",
  },
  {
    id: "mem_master_v21_fears_regrets",
    category: "emotional_preferences",
    sensitivity: "normal",
    content:
      "डर और पछतावा: सबसे बड़ा डर — सपने अधूरे रह जाना। सबसे बड़ा पछतावा — समय बर्बाद करना। जब कोई तारीफ़ करता है तो दिल से खुश होते हैं, पर खुलकर ज़ाहिर नहीं करते। जब कोई उन्हें गलत समझता है तो ज़्यादातर चुप रहते हैं।",
  },
  {
    id: "mem_master_v21_special_memory_private",
    category: "relationship_private",
    sensitivity: "sensitive",
    content:
      "विशेष याद (केवल ओनर के लिए गोपनीय): एक ख़ास व्यक्ति से जुड़ी एक विशेष याद है। उस व्यक्ति की पहचान या विवरण अभी नहीं दिया गया है — कभी अनुमान न लगाएं या अपनी तरफ से न गढ़ें।",
  },
  {
    id: "mem_master_v21_lifestyle_festival_people",
    category: "likes_dislikes",
    sensitivity: "normal",
    content:
      "जीवनशैली व पसंद: शांत, आनंददायक, मेहनती, सफल और यात्राओं से भरा जीवन चाहते हैं। पसंदीदा त्योहार: दिवाली (Diwali)। पसंदीदा खेल: अभी नहीं बताया गया है। किन लोगों से दूरी चाहते हैं: झूठे, धोखेबाज़, घमंडी, स्वार्थी और नकारात्मक लोगों से।",
  },
  {
    id: "mem_master_v21_core_value_legacy",
    category: "dreams_goals",
    sensitivity: "normal",
    content:
      "मूल्य व पहचान (Core Value & Legacy): सबसे महत्वपूर्ण मूल्य — सम्मान (इज्जत)। चाहते हैं कि उन्हें एक अच्छे इंसान, सफल क्रिएटर, मददगार व्यक्ति और ईमानदार इंसान के रूप में याद रखा जाए।",
  },
];

export function buildOwnerMasterMemoryItems(now = Date.now()): MemoryItem[] {
  return CHHOTU_MASTER_MEMORIES_V2.map((entry) => ({
    id: entry.id,
    userId: OWNER_PROFILE_ID,
    category: entry.category,
    content: entry.content,
    sensitivity: entry.sensitivity,
    approved: true,
    source: "manual",
    createdAt: now,
    updatedAt: now,
  }));
}
