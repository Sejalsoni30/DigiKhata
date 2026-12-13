import { createContext, useContext, useState } from "react";
import { Languages } from "lucide-react";

export const LANGUAGE_OPTIONS = [
  { code: "en", label: "English", short: "EN" },
  { code: "hi", label: "हिन्दी", short: "हिन्दी" },
  { code: "mr", label: "मराठी", short: "मराठी" },
  { code: "gu", label: "ગુજરાતી", short: "ગુજરાતી" },
];

const TRANSLATIONS = {
  en: {
    appName: "DigiKhata",
    tagline: "Turn WhatsApp messages into a digital khata",
    heroDesc:
      "Stop digging through old WhatsApp chats or paper registers. Paste messages in English, Hindi, Hinglish, Marathi, or Gujarati, confirm prices, track customer udhaar balances, and keep customer habits in memory.",
    tryDemo: "Try demo",
    openingDemo: "Opening demo...",
    login: "Login",
    openDashboard: "Open Dashboard",
    backHome: "Back to home",
    feature1Title: "Capture orders from messages",
    feature1Desc:
      "Paste WhatsApp or SMS messages in English, Hindi, Hinglish, Marathi, or Gujarati and confirm items before saving.",
    feature2Title: "Track udhaar and payments",
    feature2Desc:
      "See who owes what at a glance, record payments, and draft polite payment reminders in one tap.",
    feature3Title: "Remembers every customer",
    feature3Desc:
      "Keeps customer aliases, preferences, and shopping context isolated for your shop across sessions.",
    navDashboard: "Khata",
    navIntake: "Intake",
    navAssistant: "Ask AI",
    navMemory: "Memory",
    logout: "Logout",
    signInTitle: "Sign in to manage your shop khata",
    createTitle: "Create your digital khata shop account",
    loginGoogle: "Login with Google",
    orEmail: "or with email",
    signInTab: "Sign in",
    createAccountTab: "Create account",
    shopNameLabel: "Shop Name",
    emailLabel: "Email",
    passwordLabel: "Password",
    signingIn: "Signing in...",
    creatingAccount: "Creating shop account...",
    createAccountBtn: "Create Shop Account",
    useDemoAccount: "Use demo account",
    switchSecondDemo: "Or switch to 2nd demo shopkeeper (Sunita Provision Store)",
    loadingApp: "Loading DigiKhata...",
    totalOutstanding: "Total Outstanding",
    customersWithDues: "Customers with Dues",
    todaysOrders: "Today's Orders",
    todaysCollections: "Today's Collections",
    quickExtractTitle: "Quick WhatsApp / SMS to Khata",
    quickExtractPlaceholder: "Paste WhatsApp/SMS in Hindi, Hinglish, Marathi, Gujarati, or English...",
    extractBtn: "Extract",
    extractingBtn: "Extracting...",
    openFullIntake: "Open full Intake & 40+ regional samples",
    searchCustomers: "Search customer name, alias, or phone...",
    addCustomer: "Add Customer",
    filterAll: "All",
    filterDues: "With Dues",
    filterOverdue: "Overdue 14d+",
    filterSettled: "Settled",
    remindBtn: "Remind",
    payBtn: "Pay",
    viewLedger: "Ledger",
    intakeTitle: "Message Intake",
    intakeSubtitle: "Paste a WhatsApp or SMS order/payment in English, हिन्दी, मराठी, or ગુજરાતી.",
    loadSampleBatch: "Load Sample Batch",
    loadingSamples: "Loading...",
    sampleMessagesHeading: "Synthetic Regional Sample Messages",
    pendingConfirmations: "Pending Confirmations",
    assistantTitle: "Khata Assistant",
    assistantSubtitle: "Grounded in SQLite ledger numbers + Geniffy long-term memory across all supported languages.",
    assistantPlaceholder: "Ask in English, हिन्दी, Hinglish, मराठी, or ગુજરાતી...",
    sendBtn: "Send",
    reminderTitle: "Payment Reminder",
    reminderDraftLabel: "Editable WhatsApp / SMS Draft",
    reminderLangLabel: "Reminder Draft Language",
    copyDraft: "Copy Draft",
    copied: "Copied!",
    close: "Close",
    backToKhata: "Back to Khata",
    recordPayment: "Record Payment",
    addAdjustment: "Ledger Adjustment",
    memoryTitle: "What DigiKhata Remembers",
    forgetMe: "Forget Me",
  },
  hi: {
    appName: "DigiKhata",
    tagline: "व्हाट्सऐप संदेशों को डिजिटल खाता में बदलें",
    heroDesc:
      "पुराने व्हाट्सऐप चैट या कागज़ के रजिस्टर ढूँढने की ज़रूरत नहीं। अंग्रेज़ी, हिन्दी, हिंग्लिश, मराठी या गुजराती में संदेश पेस्ट करें, भाव कन्फर्म करें, उधार हिसाब देखें और ग्राहकों की पसंद याद रखें।",
    tryDemo: "डेमो देखें",
    openingDemo: "डेमो खुल रहा है...",
    login: "लॉगिन",
    openDashboard: "डैशबोर्ड खोलें",
    backHome: "होम पर वापस",
    feature1Title: "संदेशों से तुरंत ऑर्डर दर्ज करें",
    feature1Desc:
      "व्हाट्सऐप या SMS (हिन्दी, हिंग्लिश, मराठी, गुजराती, अंग्रेज़ी) पेस्ट करें और सेव करने से पहले जांच लें।",
    feature2Title: "उधार और भुगतान का पूरा हिसाब",
    feature2Desc:
      "किसका कितना बाकी है एक नज़र में देखें, पेमेंट लिखें और एक टैप में विनम्र रिमाइंडर भेजें।",
    feature3Title: "हर ग्राहक की पसंद याद रखे",
    feature3Desc:
      "ग्राहकों के उपनाम, ब्रांड पसंद और खरीदारी का संदर्भ आपकी दुकान के लिए सुरक्षित रखता है।",
    navDashboard: "खाता",
    navIntake: "संदेश",
    navAssistant: "AI से पूछें",
    navMemory: "मेमोरी",
    logout: "लॉगआउट",
    signInTitle: "अपनी दुकान का खाता देखने के लिए साइन इन करें",
    createTitle: "अपनी दुकान का नया डिजिटल खाता बनाएं",
    loginGoogle: "Google से लॉगिन करें",
    orEmail: "या ईमेल से",
    signInTab: "साइन इन",
    createAccountTab: "नया खाता",
    shopNameLabel: "दुकान का नाम",
    emailLabel: "ईमेल",
    passwordLabel: "पासवर्ड",
    signingIn: "लॉगिन हो रहा है...",
    creatingAccount: "खाता बन रहा है...",
    createAccountBtn: "दुकान खाता बनाएं",
    useDemoAccount: "डेमो अकाउंट उपयोग करें",
    switchSecondDemo: "या दूसरे डेमो स्टोर (सुनीता प्रोविज़न) पर जाएं",
    loadingApp: "DigiKhata लोड हो रहा है...",
    totalOutstanding: "कुल बाकी उधार",
    customersWithDues: "बाकी वाले ग्राहक",
    todaysOrders: "आज के ऑर्डर",
    todaysCollections: "आज की वसूली",
    quickExtractTitle: "व्हाट्सऐप / SMS से तुरंत खाता लिखें",
    quickExtractPlaceholder: "हिन्दी, हिंग्लिश, मराठी, गुजराती या अंग्रेज़ी में संदेश पेस्ट करें...",
    extractBtn: "निकालें",
    extractingBtn: "जांच रहा है...",
    openFullIntake: "पूरा इनटेक और सभी क्षेत्रीय उदाहरण खोलें",
    searchCustomers: "ग्राहक का नाम, उपनाम या फोन खोजें...",
    addCustomer: "ग्राहक जोड़ें",
    filterAll: "सभी",
    filterDues: "बाकी वाले",
    filterOverdue: "14+ दिन बाकी",
    filterSettled: "चुकता",
    remindBtn: "याद दिलाएं",
    payBtn: "जमा करें",
    viewLedger: "खाता देखें",
    intakeTitle: "संदेश इनटेक",
    intakeSubtitle: "अंग्रेज़ी, हिन्दी, मराठी या गुजराती में व्हाट्सऐप / SMS ऑर्डर पेस्ट करें।",
    loadSampleBatch: "सैंपल बैच लोड करें",
    loadingSamples: "लोड हो रहा है...",
    sampleMessagesHeading: "विभिन्न भाषाओं के उदाहरण संदेश",
    pendingConfirmations: "पुष्टि के लिए बाकी",
    assistantTitle: "खाता असिस्टेंट",
    assistantSubtitle: "SQLite हिसाब और Geniffy मेमोरी पर आधारित सभी भाषाओं में उत्तर।",
    assistantPlaceholder: "हिन्दी, हिंग्लिश, मराठी, गुजराती या अंग्रेज़ी में पूछें...",
    sendBtn: "भेजें",
    reminderTitle: "पेमेंट रिमाइंडर",
    reminderDraftLabel: "व्हाट्सऐप / SMS संदेश (संपादित करें)",
    reminderLangLabel: "रिमाइंडर की भाषा चुनें",
    copyDraft: "कॉपी करें",
    copied: "कॉपी हो गया!",
    close: "बंद करें",
    backToKhata: "खाता पर वापस",
    recordPayment: "भुगतान दर्ज करें",
    addAdjustment: "खाता समायोजन",
    memoryTitle: "DigiKhata क्या याद रखता है",
    forgetMe: "मेरा डेटा हटाएं",
  },
  mr: {
    appName: "DigiKhata",
    tagline: "व्हॉट्सअॅप मेसेजचे रूपांतर डिजिटल खात्यात करा",
    heroDesc:
      "जुने व्हॉट्सअॅप चॅट किंवा कागदी वही शोधायची गरज नाही. मराठी, हिन्दी, हिंग्लिश, गुजराती किंवा इंग्रजीत मेसेज पेस्ट करा, भाव तपासा, उधार बाकी पहा आणि ग्राहकांच्या आवडी लक्षात ठेवा.",
    tryDemo: "डेमो पहा",
    openingDemo: "डेमो सुरू होत आहे...",
    login: "लॉगिन",
    openDashboard: "डॅशबोर्ड उघडा",
    backHome: "मुख्यपृष्ठावर जा",
    feature1Title: "मेसेजमधून ऑर्डर नोंदवा",
    feature1Desc:
      "मराठी, हिन्दी, गुजराती किंवा इंग्रजी व्हॉट्सअॅप/SMS पेस्ट करा आणि सेव्ह करण्यापूर्वी खात्री करा.",
    feature2Title: "उधार आणि पेमेंटचा हिशोब",
    feature2Desc:
      "कोणाकडे किती बाकी आहे एका नजरेत पहा, पेमेंट नोंदवा आणि एका टॅपमध्ये नम्र आठवण पाठवा.",
    feature3Title: "प्रत्येक ग्राहक लक्षात राहतो",
    feature3Desc:
      "ग्राहकांची टोपणनावे, आवडीचे ब्रँड आणि खरेदीचा इतिहास तुमच्या दुकानासाठी सुरक्षित ठेवतो.",
    navDashboard: "खाते",
    navIntake: "मेसेज",
    navAssistant: "AI ला विचारा",
    navMemory: "मेमरी",
    logout: "बाहेर पडा",
    signInTitle: "तुमच्या दुकानाचे खाते पाहण्यासाठी साइन इन करा",
    createTitle: "तुमच्या दुकानाचे नवीन डिजिटल खाते तयार करा",
    loginGoogle: "Google ने लॉगिन करा",
    orEmail: "किंवा ईमेलने",
    signInTab: "साइन इन",
    createAccountTab: "नवीन खाते",
    shopNameLabel: "दुकानाचे नाव",
    emailLabel: "ईमेल",
    passwordLabel: "पासवर्ड",
    signingIn: "साइन इन होत आहे...",
    creatingAccount: "खाते तयार होत आहे...",
    createAccountBtn: "दुकान खाते तयार करा",
    useDemoAccount: "डेमो खाते वापरा",
    switchSecondDemo: "किंवा दुसऱ्या डेमो दुकानावर (सुनीता प्रोव्हिजन) जा",
    loadingApp: "DigiKhata लोड होत आहे...",
    totalOutstanding: "एकूण येणे बाकी",
    customersWithDues: "बाकी असलेले ग्राहक",
    todaysOrders: "आजच्या ऑर्डर्स",
    todaysCollections: "आजची वसुली",
    quickExtractTitle: "व्हॉट्सअॅप / SMS मधून त्वरित खात्यात लिहा",
    quickExtractPlaceholder: "मराठी, हिन्दी, हिंग्लिश, गुजराती किंवा इंग्रजीत मेसेज पेस्ट करा...",
    extractBtn: "तपासा",
    extractingBtn: "तपासत आहे...",
    openFullIntake: "संपूर्ण इनटेक व सर्व प्रादेशिक उदाहरणे पहा",
    searchCustomers: "ग्राहकाचे नाव, टोपणनाव किंवा फोन शोधा...",
    addCustomer: "ग्राहक जोडा",
    filterAll: "सर्व",
    filterDues: "बाकी असलेले",
    filterOverdue: "14+ दिवस बाकी",
    filterSettled: "जमा / पूर्ण",
    remindBtn: "आठवण द्या",
    payBtn: "जमा करा",
    viewLedger: "खाते पहा",
    intakeTitle: "मेसेज इनटेक",
    intakeSubtitle: "मराठी, हिन्दी, गुजराती किंवा इंग्रजीत व्हॉट्सअॅप/SMS ऑर्डर पेस्ट करा.",
    loadSampleBatch: "उदाहरण बॅच लोड करा",
    loadingSamples: "लोड होत आहे...",
    sampleMessagesHeading: "विविध भाषांमधील नमुना मेसेजेस",
    pendingConfirmations: "खात्रीसाठी प्रलंबित",
    assistantTitle: "खाते सहाय्यक",
    assistantSubtitle: "SQLite हिशोब आणि Geniffy मेमरीवर आधारित सर्व भाषांमधील उत्तरे.",
    assistantPlaceholder: "मराठी, हिन्दी, हिंग्लिश, गुजराती किंवा इंग्रजीत विचारा...",
    sendBtn: "पाठवा",
    reminderTitle: "पेमेंट आठवण",
    reminderDraftLabel: "व्हॉट्सअॅप / SMS मसुदा (बदल करता येईल)",
    reminderLangLabel: "संदेशाची भाषा निवडा",
    copyDraft: "कॉपी करा",
    copied: "कॉपी झाले!",
    close: "बंद करा",
    backToKhata: "खात्यावर परत",
    recordPayment: "जमा नोंदवा",
    addAdjustment: "खाते दुरुस्ती",
    memoryTitle: "DigiKhata काय लक्षात ठेवते",
    forgetMe: "माझा डेटा पुसा",
  },
  gu: {
    appName: "DigiKhata",
    tagline: "વોટ્સએપ મેસેજને ડિજિટલ ખાતામાં ફેરવો",
    heroDesc:
      "જૂના વોટ્સએપ ચેટ કે કાગળના ચોપડા શોધવાની જરૂર નથી. ગુજરાતી, હિન્દી, હિંગ્લિશ, મરાઠી કે અંગ્રેજીમાં મેસેજ પેસ્ટ કરો, ભાવ કન્ફર્મ કરો, ઉધાર બાકી જુઓ અને ગ્રાહકની પસંદ યાદ રાખો.",
    tryDemo: "ડેમો જુઓ",
    openingDemo: "ડેમો ખૂલી રહ્યો છે...",
    login: "લોગિન",
    openDashboard: "ડેશબોર્ડ ખોલો",
    backHome: "હોમ પર જાઓ",
    feature1Title: "મેસેજમાંથી ઓર્ડર નોંધો",
    feature1Desc:
      "ગુજરાતી, હિન્દી, મરાઠી કે અંગ્રેજી વોટ્સએપ/SMS પેસ્ટ કરો અને સેવ કરતા પહેલા ચકાસો.",
    feature2Title: "ઉધાર અને જમાનો પૂરો હિસાબ",
    feature2Desc:
      "કોના કેટલા બાકી છે તે તરત જુઓ, જમા રકમ નોંધો અને એક ટૅપમાં નમ્ર યાદગીરી મોકલો.",
    feature3Title: "દરેક ગ્રાહકને યાદ રાખે",
    feature3Desc:
      "ગ્રાહકોના ઉપનામ, બ્રાન્ડ પસંદગી અને ખરીદીનો સંદર્ભ તમારી દુકાન માટે સુરક્ષિત રાખે છે.",
    navDashboard: "ખાતું",
    navIntake: "મેસેજ",
    navAssistant: "AI ને પૂછો",
    navMemory: "મેમરી",
    logout: "લોગઆઉટ",
    signInTitle: "તમારી દુકાનનું ખાતું જોવા માટે સાઇન ઇન કરો",
    createTitle: "તમારી દુકાનનું નવું ડિજિટલ ખાતું બનાવો",
    loginGoogle: "Google થી લોગિન કરો",
    orEmail: "અથવા ઈમેલથી",
    signInTab: "સાઇન ઇન",
    createAccountTab: "નવું ખાતું",
    shopNameLabel: "દુકાનનું નામ",
    emailLabel: "ઈમેલ",
    passwordLabel: "પાસવર્ડ",
    signingIn: "સાઇન ઇન થઈ રહ્યું છે...",
    creatingAccount: "ખાતું બની રહ્યું છે...",
    createAccountBtn: "દુકાન ખાતું બનાવો",
    useDemoAccount: "ડેમો એકાઉન્ટ વાપરો",
    switchSecondDemo: "અથવા બીજા ડેમો સ્ટોર (સુનીતા પ્રોવિઝન) પર જાઓ",
    loadingApp: "DigiKhata લોડ થઈ રહ્યું છે...",
    totalOutstanding: "કુલ લેણા બાકી",
    customersWithDues: "બાકી વાળા ગ્રાહકો",
    todaysOrders: "આજના ઓર્ડર",
    todaysCollections: "આજની આવક",
    quickExtractTitle: "વોટ્સએપ / SMS માંથી તરત ખાતામાં લખો",
    quickExtractPlaceholder: "ગુજરાતી, હિન્દી, હિંગ્લિશ, મરાઠી કે અંગ્રેજીમાં મેસેજ પેસ્ટ કરો...",
    extractBtn: "તપાસો",
    extractingBtn: "તપાસી રહ્યું છે...",
    openFullIntake: "પૂરું ઇનટેક અને બધા પ્રાદેશિક ઉદાહરણો ખોલો",
    searchCustomers: "ગ્રાહકનું નામ, ઉપનામ કે ફોન શોધો...",
    addCustomer: "ગ્રાહક ઉમેરો",
    filterAll: "બધા",
    filterDues: "બાકી વાળા",
    filterOverdue: "14+ દિવસ બાકી",
    filterSettled: "ચૂકતે",
    remindBtn: "યાદ અપાવો",
    payBtn: "જમા કરો",
    viewLedger: "ખાતું જુઓ",
    intakeTitle: "મેસેજ ઇનટેક",
    intakeSubtitle: "ગુજરાતી, હિન્દી, મરાઠી કે અંગ્રેજીમાં વોટ્સએપ/SMS ઓર્ડર પેસ્ટ કરો.",
    loadSampleBatch: "સેમ્પલ બેચ લોડ કરો",
    loadingSamples: "લોડ થઈ રહ્યું છે...",
    sampleMessagesHeading: "વિવિધ ભાષાઓના નમૂના મેસેજ",
    pendingConfirmations: "મંજૂરી માટે બાકી",
    assistantTitle: "ખાતા સહાયક",
    assistantSubtitle: "SQLite હિસાબ અને Geniffy મેમરી આધારિત બધી ભાષાઓમાં જવાબો.",
    assistantPlaceholder: "ગુજરાતી, હિન્દી, હિંગ્લિશ, મરાઠી કે અંગ્રેજીમાં પૂછો...",
    sendBtn: "મોકલો",
    reminderTitle: "પેમેન્ટ યાદગીરી",
    reminderDraftLabel: "વોટ્સએપ / SMS મેસેજ (ફેરફાર કરી શકાય)",
    reminderLangLabel: "મેસેજની ભાષા પસંદ કરો",
    copyDraft: "કોપી કરો",
    copied: "કોપી થયું!",
    close: "બંધ કરો",
    backToKhata: "ખાતા પર પાછા",
    recordPayment: "જમા નોંધો",
    addAdjustment: "ખાતા સુધારો",
    memoryTitle: "DigiKhata શું યાદ રાખે છે",
    forgetMe: "મારો ડેટા ભૂંસો",
  },
};

const LanguageContext = createContext({
  lang: "en",
  setLang: () => {},
  t: (key) => TRANSLATIONS.en[key] || key,
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = window.localStorage.getItem("digikhata_lang");
      if (saved && TRANSLATIONS[saved]) return saved;
    } catch {
      // ignore storage errors
    }
    return "en";
  });

  function setLang(nextLang) {
    if (!TRANSLATIONS[nextLang]) return;
    setLangState(nextLang);
    try {
      window.localStorage.setItem("digikhata_lang", nextLang);
    } catch {
      // ignore storage errors
    }
  }

  function t(key) {
    return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
  }

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageSwitcher({ compact = false }) {
  const { lang, setLang } = useLanguage();

  if (compact) {
    return (
      <div className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2 py-1.5">
        <Languages className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
        <select
          aria-label="Select app language"
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          className="max-w-[74px] bg-transparent text-[11px] font-semibold text-stone-700 outline-none"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.short}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div
      className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-stone-200 bg-stone-100/80 p-1"
      role="group"
      aria-label="Language switcher"
    >
      {LANGUAGE_OPTIONS.map((opt) => (
        <button
          key={opt.code}
          type="button"
          onClick={() => setLang(opt.code)}
          className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
            lang === opt.code
              ? "bg-white text-emerald-800 shadow-xs"
              : "text-stone-600 hover:text-stone-900"
          }`}
        >
          {opt.short}
        </button>
      ))}
    </div>
  );
}
