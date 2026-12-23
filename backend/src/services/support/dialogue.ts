export const languages = {
  en: 'English',
  hi: 'Hindi',
  mr: 'Marathi',
  te: 'Telugu',
  hinglish: 'Hinglish (conversational Hindi in Latin script mixed with English)',
};
export type Language = keyof typeof languages;

export function detect(message: string): Language {
  if (/\b(mala|sang|hot nahi|karaycha|ahe)\b/i.test(message)) return 'mr';
  if (/\p{Script=Telugu}/u.test(message)) return 'te';
  if (/आहे|नाही|मला|माझ|कसे|कशी|काय|किंमत|करा|मराठी|मदत|मिळ|हवे|झाले|सांगा/.test(message)) return 'mr';
  if (/\p{Script=Devanagari}/u.test(message)) return 'hi';
  return /\b(kaise|kya|nahi|nhi|hai|mujhe|mera|kitna|kitne|chahiye|karo|batao|aaya|raha|haan|shukriya|dhanyavaad|alvida)\b/i.test(message)
    ? 'hinglish'
    : 'en';
}

const alternatives: Record<string, string> = {
  gavoks: 'gavox', gavoxx: 'gavox', gvox: 'gavox', waivenexa: 'gavox', wavenexa: 'gavox',
  loggin: 'login', logn: 'login', loging: 'login', singin: 'login', loginn: 'login',
  recieve: 'receive', recieved: 'received', receved: 'received', recive: 'receive',
  verfication: 'verification', varification: 'verification',
  pricng: 'pricing', prizing: 'pricing', prcing: 'pricing', prce: 'price',
  subscrption: 'subscription', subcription: 'subscription', subscrib: 'subscribe',
  passwrd: 'password', pasword: 'password', pswd: 'password', pwd: 'password', pw: 'password',
  dashbord: 'dashboard', dashbrd: 'dashboard',
  agnt: 'agent', agnts: 'agents',
  voise: 'voice', voic: 'voice',
  otpcode: 'otp',
  suport: 'support', supprt: 'support', supp: 'support',
  contct: 'contact', cntact: 'contact',
  knwledge: 'knowledge', knowlege: 'knowledge',
  wrkflow: 'workflow', workflw: 'workflow',
  analytcs: 'analytics', analytic: 'analytics',
  whatsap: 'whatsapp', watsapp: 'whatsapp', wtsp: 'whatsapp',
  clonng: 'cloning', bilng: 'billing', invoce: 'invoice', refnd: 'refund',
  settngs: 'settings', fatures: 'features', featur: 'feature',
  tril: 'trial', treal: 'trial', trail: 'trial',
  tkt: 'ticket', tikcet: 'ticket', tickt: 'ticket',
  integraton: 'integration', integratons: 'integrations',
  pls: 'please', plz: 'please', thx: 'thanks', ty: 'thanks', tq: 'thanks',
  msg: 'message', info: 'information', acc: 'account', acct: 'account',
  u: 'you', r: 'are', ur: 'your', hv: 'have', abt: 'about',
  cant: 'cannot', dont: 'do not', doesnt: 'does not', didnt: 'did not', isnt: 'is not',
  whats: 'what is', wheres: 'where is', hows: 'how is', im: 'i am',
  wanna: 'want to', gonna: 'going to', asap: 'soon',
};

export function normalize(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\b[a-z]+\b/g, (w) => (Object.hasOwn(alternatives, w) ? alternatives[w]! : w))
    .replace(/\bsign[ -]?up\b/g, 'register')
    .replace(/\blog[ -]in\b/g, 'login')
    .replace(/\b(one time (password|code)|verification (pin|code))\b/g, 'otp')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?,।]+$/u, '');
}

/** Lightweight Levenshtein distance for tolerant keyword matching. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + cost);
      diag = temp;
    }
  }
  return prev[b.length]!;
}

// Only use prior retrieval for elliptical turns. A fresh question starts a new search.
export function followUp(text: string) {
  if (/^(yes|yeah|yep|yup|sure|ok|okay|haan|हाँ|हां|हो|అవును|no|nope|नहीं|नाही|లేదు|not yet|still (not working|nothing|waiting|missing|no luck)|it didn'?t work|same (issue|problem)|that didn'?t help|i tried that|i tried everything|not working)( please)?$/i.test(text)) {
    return 'answer';
  }
  if (/^(tell me more|more|more info|more details|details|go on|continue|please explain|explain further|what next|then what|how (does it work|do i do (that|it)|do i start)|can you elaborate|give me an example|aur batao|और बताओ|आणखी सांगा|ఇంకా చెప్పండి)( please)?$/i.test(text)) {
    return 'more';
  }
  return undefined;
}

const local = {
  en: {
    hello: 'Hi there! How can I assist you?',
    hi: 'Hello! Welcome to GAVOX AI. How can I help you today?',
    morning: 'Good morning! How can I help you today?',
    afternoon: 'Good afternoon! How can I help you today?',
    evening: 'Good evening! How can I help you today?',
    howAreYou: "I'm doing well, thank you! How can I assist you?",
    whoAreYou: "I'm the GAVOX AI Assistant, here to help you explore and use our platform.",
    thanks: "You're welcome! Let me know if you need any further assistance.",
    bye: 'Thank you for visiting GAVOX AI. Have a great day!',
    login: 'Are you seeing an incorrect password error, a missing OTP, or a problem signing in with Google or Microsoft?',
    otp: '1. Check your registered email address.\n2. Look in spam or junk.\n3. Wait for the resend timer.\n4. Request a new OTP and use only the latest one.\nAre you still unable to receive the OTP?',
    missing: 'If the OTP still hasn’t arrived, check whether your mailbox is full or filters are blocking verification emails. Use Create ticket if it persists. Never share the code.',
    resolved: 'Glad that helped! What else can I help with?',
  },
  hi: {
    hello: 'नमस्ते! आज मैं आपकी कैसे मदद कर सकता हूँ?',
    hi: 'नमस्ते! बताइए, मैं आपकी क्या सहायता कर सकता हूँ?',
    morning: 'सुप्रभात! आज मैं आपकी कैसे मदद कर सकता हूँ?',
    afternoon: 'नमस्कार! मैं आपकी क्या सहायता कर सकता हूँ?',
    evening: 'शुभ संध्या! मैं आपकी क्या मदद कर सकता हूँ?',
    howAreYou: 'मैं बिल्कुल ठीक हूँ! बताइए मैं आपकी कैसे मदद कर सकता हूँ?',
    whoAreYou: 'मैं GAVOX AI Assistant हूँ। मैं आपको AI Voice Agents, Voice Studio, प्राइसिंग, फ्री ट्रायल, लॉगिन और सपोर्ट टिकट में मदद कर सकता हूँ।',
    thanks: 'आपका स्वागत है! अगर और कुछ चाहिए तो बताइए।',
    bye: 'अलविदा! आपका दिन शुभ हो।',
    login: 'गलत पासवर्ड, OTP या Google/Microsoft लॉगिन में से किसमें समस्या है?',
    otp: '1. ईमेल पता जाँचें।\n2. स्पैम फ़ोल्डर देखें।\n3. टाइमर के बाद नया OTP माँगें।\nक्या OTP अभी भी नहीं मिला?',
    missing: 'ईमेल फ़िल्टर और इनबॉक्स की जगह जाँचें। OTP अब भी नहीं मिला तो सहायता टिकट खोलें।',
    resolved: 'खुशी है कि मदद मिली! और क्या सहायता चाहिए?',
  },
  mr: {
    hello: 'नमस्कार! आज मी तुमची कशी मदत करू?',
    hi: 'नमस्कार! सांगा, मी कशी मदत करू शकतो?',
    morning: 'शुभ सकाळ! मी तुमची कशी मदत करू?',
    afternoon: 'नमस्कार! मी तुमची कशी मदत करू?',
    evening: 'शुभ संध्याकाळ! मी तुमची कशी मदत करू?',
    howAreYou: 'मी मजेत आहे! तुम्हाला कशात मदत करू?',
    whoAreYou: 'मी GAVOX AI Assistant आहे. मी AI Voice Agents, किंमती, मोफत ट्रायल, लॉगिन आणि मदत तिकीटांबाबत मदत करू शकतो.',
    thanks: 'स्वागत आहे! आणखी काही लागल्यास सांगा.',
    bye: 'निरोप! तुमचा दिवस शुभ जावो.',
    login: 'पासवर्ड, OTP की Google/Microsoft लॉगिनमध्ये अडचण येतेय?',
    otp: '1. ईमेल पत्ता तपासा.\n2. स्पॅम फोल्डर पहा.\n3. टाइमर संपल्यावर नवीन OTP मागवा.\nअजूनही OTP आला नाही का?',
    missing: 'ईमेल फिल्टर आणि इनबॉक्समधील जागा तपासा. OTP न मिळाल्यास मदत तिकीट उघडा.',
    resolved: 'मदत झाली याचा आनंद आहे! आणखी काही हवे आहे का?',
  },
  te: {
    hello: 'నమస్కారం! ఈ రోజు నేను మీకు ఎలా సహాయం చేయగలను?',
    hi: 'హాయ్! నేను మీకు ఎలా సహాయపడగలను?',
    morning: 'శుభోదయం! నేను మీకు ఎలా సహాయం చేయగలను?',
    afternoon: 'నమస్కారం! నేను మీకు ఎలా సహాయపడగలను?',
    evening: 'శుభ సాయంత్రం! నేను మీకు ఎలా సహాయపడగలను?',
    howAreYou: 'నేను బాగున్నాను! మీకు ఎలా సహాయపడగలను?',
    whoAreYou: 'నేను GAVOX AI Assistant. AI Voice Agents, ధరలు, ఉచిత ట్రయల్, లాగిన్ మరియు సహాయ టికెట్లపై నేను సహాయం చేస్తాను.',
    thanks: 'స్వాగతం! ఇంకేదైనా సహాయం కావాలంటే చెప్పండి.',
    bye: 'వీడ్కోలు! మీ రోజు శుభంగా ఉండాలి.',
    login: 'పాస్‌వర్డ్, OTP లేదా Google/Microsoft లాగిన్‌లో సమస్య ఉందా?',
    otp: '1. ఈమెయిల్ చిరునామా చూడండి.\n2. స్పామ్ ఫోల్డర్ చూడండి.\n3. టైమర్ తర్వాత కొత్త OTP అడగండి.\nఇంకా OTP రాలేదా?',
    missing: 'ఈమెయిల్ ఫిల్టర్లు, ఇన్‌బాక్స్ స్థలం తనిఖీ చేయండి. OTP రాకపోతే సహాయ టికెట్ తెరవండి.',
    resolved: 'సహాయం చేయగలిగినందుకు సంతోషం! ఇంకేదైనా కావాలా?',
  },
  hinglish: {
    hello: 'Hello! Aaj main aapki kaise help kar sakta hoon?',
    hi: 'Hi there! Main aapki kya assist kar sakta hoon?',
    morning: 'Good morning! Aaj main aapki kaise help kar sakta hoon?',
    afternoon: 'Good afternoon! Main aapki kya help kar sakta hoon?',
    evening: 'Good evening! Main aapki kaise help kar sakta hoon?',
    howAreYou: 'Main bilkul theek hoon! Batayein main aapki kya help karoon?',
    whoAreYou: 'Main GAVOX AI Assistant hoon. Main Voice Agents, Voice Studio, pricing plans, free trial, login aur support tickets mein help kar sakta hoon.',
    thanks: "You're welcome! Kuch aur help chahiye toh batayein.",
    bye: 'Goodbye! Aapka din accha rahe.',
    login: 'Password error hai, OTP nahi mila ya Google/Microsoft login mein problem hai?',
    otp: '1. Registered email check karein.\n2. Spam folder dekhein.\n3. Timer ke baad naya OTP request karein.\nKya abhi bhi OTP nahi aaya?',
    missing: 'Inbox storage aur email filters check karein. OTP abhi bhi nahi aaya toh support ticket kholein.',
    resolved: 'Khushi hui ki madad mili! Aur kya help chahiye?',
  },
} as const;

export function responses(lang: Language, text: string) {
  const t = local[lang];
  let social: string | undefined;
  let socialKind: 'greeting' | 'thanks' | 'bye' | 'identity' | undefined;

  if (/^(good morning|gm|सुप्रभात|शुभ सकाळ|శుభోదయం)( gavox| assistant| team)?$/i.test(text)) {
    social = t.morning; socialKind = 'greeting';
  } else if (/^(good afternoon|ga)( gavox| assistant| team)?$/i.test(text)) {
    social = t.afternoon; socialKind = 'greeting';
  } else if (/^(good evening|ge)( gavox| assistant| team)?$/i.test(text)) {
    social = t.evening; socialKind = 'greeting';
  } else if (/^(hello+|helo+|hllo|namaste|नमस्ते|नमस्कार|నమస్కారం)( there| gavox| assistant| team)?$/i.test(text)) {
    social = t.hello; socialKind = 'greeting';
  } else if (/^(hi+|hey+|hii+|hola|yo)( there| gavox| assistant| team)?$/i.test(text)) {
    social = t.hi; socialKind = 'greeting';
  } else if (/^(how are you( doing)?|how is it going|how do you do|whats up|kaise ho|kya haal hai)$/i.test(text)) {
    social = t.howAreYou; socialKind = 'greeting';
  } else if (/^(what is your name|who are you|what are you|what can you do|about you)$/i.test(text)) {
    social = t.whoAreYou; socialKind = 'identity';
  } else if (/^(thanks|thank you|thank you so much|thanks a lot|thankyou|dhanyavaad|shukriya|धन्यवाद|ధన్యవాదాలు)( gavox| assistant| team)?$/i.test(text)) {
    social = t.thanks; socialKind = 'thanks';
  } else if (/^(bye|goodbye|good bye|see you|see ya|cya|take care|good night|gn|alvida|अलविदा|వీడ్కోలు)( gavox| assistant| team)?$/i.test(text)) {
    social = t.bye; socialKind = 'bye';
  }

  return { social, socialKind, login: t.login, otp: t.otp, missing: t.missing, resolved: t.resolved };
}
