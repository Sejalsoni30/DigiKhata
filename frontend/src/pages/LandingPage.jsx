import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  Brain,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  IndianRupee,
  MessageCircle,
  MessageSquareText,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { formatINR } from "../api/client";
import { LanguageSwitcher, useLanguage } from "../i18n/LanguageContext";

const FEATURES = [
  {
    title: "Capture orders from messages",
    description:
      "Paste WhatsApp or SMS messages in English, Hindi, or Hinglish and confirm items before saving.",
    icon: MessageSquareText,
  },
  {
    title: "Track udhaar and payments",
    description:
      "See who owes what at a glance, record payments, and draft polite payment reminders in one tap.",
    icon: IndianRupee,
  },
  {
    title: "Remembers every customer",
    description:
      "Keeps customer aliases, preferences, and shopping context isolated for your shop across sessions.",
    icon: Brain,
  },
];

const DEMO_SCENARIOS = [
  {
    id: "hinglish_credit",
    badge: "Hinglish Credit + Missing Price",
    sender: "Sharma ji",
    time: "10:14 AM",
    text: "bhaiya 2 kg atta, 1 litre tel likha lena",
    customer: "R.K. Sharma",
    aliases: "aka Sharma uncle",
    type: "order",
    mode: "credit",
    confidence: 0.72,
    reason: "Price not stated — confirm ₹ before ledger write",
    items: [
      { name: "Atta", qty: 2, unit: "kg", defaultPrice: 96 },
      { name: "Tel (Mustard Oil)", qty: 1, unit: "litre", defaultPrice: 170 },
    ],
    memoryNote: "Sharma uncle buys Ashirvaad 5kg pack & settles around the 5th.",
  },
  {
    id: "payment",
    badge: "Instant Payment",
    sender: "Rekha didi",
    time: "11:02 AM",
    text: "200 de diye UPI se",
    customer: "Rekha Gupta",
    aliases: "aka Rekha ji",
    type: "payment",
    mode: "paid",
    confidence: 0.94,
    reason: null,
    paymentAmount: 200,
    items: [],
    memoryNote: "Rekha didi prefers UPI payments and organic dal.",
  },
  {
    id: "hindi_devanagari",
    badge: "Hindi (हिन्दी) + Numbers",
    sender: "मनोज जी",
    time: "12:25 PM",
    text: "भैया दो किलो चीनी और एक पैकेट चाय पत्ती उधार लिख लेना",
    customer: "Manoj Tiwari",
    aliases: "aka Tiwari bhai",
    type: "order",
    mode: "credit",
    confidence: 0.74,
    reason: "Hindi numbers ('दो'=2, 'एक'=1) parsed — confirm ₹",
    items: [
      { name: "Sugar (चीनी)", qty: 2, unit: "kg", defaultPrice: 92 },
      { name: "Tea Leaves (चाय पत्ती)", qty: 1, unit: "pcs", defaultPrice: 140 },
    ],
    memoryNote: "Manoj Tiwari shops in the morning and clears dues every Saturday.",
  },
  {
    id: "marathi_credit",
    badge: "Marathi (मराठी)",
    sender: "मीना ताई",
    time: "12:55 PM",
    text: "दादा दोन किलो तांदूळ आणि अर्धा किलो साखर खात्यावर लिहा",
    customer: "Meena Nair",
    aliases: "aka Meena didi",
    type: "order",
    mode: "credit",
    confidence: 0.75,
    reason: "Marathi qty ('दोन'=2, 'अर्धा'=0.5) parsed — confirm ₹",
    items: [
      { name: "Rice (तांदूळ)", qty: 2, unit: "kg", defaultPrice: 150 },
      { name: "Sugar (साखर)", qty: 0.5, unit: "kg", defaultPrice: 24 },
    ],
    memoryNote: "Meena Nair regularly buys kolam rice and organic pulses.",
  },
  {
    id: "gujarati_payment",
    badge: "Gujarati (ગુજરાતી)",
    sender: "રેખા દીદી",
    time: "01:15 PM",
    text: "૨૦૦ રૂપિયા UPI થી જમા કર્યા છે",
    customer: "Rekha Gupta",
    aliases: "aka Rekha didi",
    type: "payment",
    mode: "paid",
    confidence: 0.94,
    reason: null,
    paymentAmount: 200,
    items: [],
    memoryNote: "Gujarati digits (૨૦૦ -> 200) & UPI settlement recognized automatically.",
  },
  {
    id: "ambiguous",
    badge: "Ambiguous Customer Guard",
    sender: "Unknown Chat",
    time: "01:40 PM",
    text: "Sharma ko 2 packet bread aur 1 litre doodh bhej dena",
    customer: "R.K. Sharma",
    candidates: ["R.K. Sharma", "Deepak Sharma"],
    aliases: "2 matches found",
    type: "order",
    mode: "credit",
    confidence: 0.62,
    reason: "Ambiguous 'Sharma' — choose R.K. Sharma or Deepak Sharma",
    items: [
      { name: "Bread", qty: 2, unit: "pcs", defaultPrice: 90 },
      { name: "Milk", qty: 1, unit: "litre", defaultPrice: 64 },
    ],
    memoryNote: "Never auto-guesses when multiple Sharmas exist in your khata.",
  },
];

const INITIAL_LEDGER = {
  "R.K. Sharma": 900,
  "Deepak Sharma": 50,
  "Rekha Gupta": 790,
  "Manoj Tiwari": 122,
  "Meena Nair": 420,
};

export default function LandingPage({ onTryDemo, onGoLogin, demoLoading, demoError }) {
  const { t } = useLanguage();
  const [selectedId, setSelectedId] = useState(DEMO_SCENARIOS[0].id);
  const [balances, setBalances] = useState(INITIAL_LEDGER);
  const [pickedCustomer, setPickedCustomer] = useState("R.K. Sharma");
  const [itemPrices, setItemPrices] = useState({ 0: "96", 1: "170" });
  const [confirmedLog, setConfirmedLog] = useState([]);
  const [memoryFeed, setMemoryFeed] = useState([
    "R.K. Sharma is also called 'Sharma uncle' and settles monthly.",
    "Rekha Gupta prefers UPI and buys Desi Ghee + Toor Dal.",
  ]);
  const [activeAiQuestion, setActiveAiQuestion] = useState(null);
  const [copiedReminder, setCopiedReminder] = useState(false);

  const scenario = useMemo(
    () => DEMO_SCENARIOS.find((s) => s.id === selectedId) || DEMO_SCENARIOS[0],
    [selectedId]
  );

  function selectScenario(sc) {
    setSelectedId(sc.id);
    setPickedCustomer(sc.customer);
    const nextPrices = {};
    (sc.items || []).forEach((it, idx) => {
      nextPrices[idx] = String(it.defaultPrice);
    });
    setItemPrices(nextPrices);
  }

  const orderTotal = useMemo(() => {
    if (scenario.type === "payment") return scenario.paymentAmount || 0;
    return (scenario.items || []).reduce(
      (sum, _, idx) => sum + (Number(itemPrices[idx]) || 0),
      0
    );
  }, [scenario, itemPrices]);

  function handleConfirmSim() {
    const cust = scenario.candidates ? pickedCustomer : scenario.customer;
    const delta = scenario.type === "payment" ? -orderTotal : orderTotal;
    setBalances((prev) => ({
      ...prev,
      [cust]: Math.max(0, (prev[cust] || 0) + delta),
    }));
    setConfirmedLog((prev) => [
      {
        id: Date.now(),
        customer: cust,
        type: scenario.type,
        amount: orderTotal,
        summary:
          scenario.type === "payment"
            ? "Payment credited"
            : scenario.items.map((it) => `${it.qty} ${it.unit} ${it.name}`).join(", "),
      },
      ...prev.slice(0, 3),
    ]);
    setMemoryFeed((prev) => {
      if (prev.includes(scenario.memoryNote)) return prev;
      return [scenario.memoryNote, ...prev.slice(0, 3)];
    });
  }

  function handleResetSim() {
    setBalances(INITIAL_LEDGER);
    setConfirmedLog([]);
    setActiveAiQuestion(null);
  }

  const totalUdhaar = useMemo(
    () => Object.values(balances).reduce((a, b) => a + b, 0),
    [balances]
  );

  const reminderDraft = `Namaste ${pickedCustomer} ji, Ramesh Kirana Store se vinamra yaad-dilaani hai ki aapke khate mein ${formatINR(
    balances[pickedCustomer] || 0
  )} baaki hain. Jab suvidha ho UPI ya cash se jama kar dijiyega. Dhanyawad!`;

  function handleCopyReminder() {
    navigator.clipboard?.writeText(reminderDraft).catch(() => {});
    setCopiedReminder(true);
    setTimeout(() => setCopiedReminder(false), 1800);
  }

  return (
    <div className="khata-ledger-bg min-h-screen overflow-x-hidden text-stone-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm sm:h-9 sm:w-9">
              <BookOpenCheck className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <span className="truncate text-sm font-bold tracking-tight text-stone-900 sm:text-base">
                DigiKhata
              </span>
              <span className="ml-2 hidden rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 sm:inline-block">
                SQLite + Geniffy Memory
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={onGoLogin}
              className="whitespace-nowrap rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 sm:px-3.5 sm:py-2"
            >
              {t("login")}
            </button>
            <button
              type="button"
              onClick={onTryDemo}
              disabled={demoLoading}
              className="whitespace-nowrap rounded-xl bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60 sm:px-3.5 sm:py-2"
            >
              {demoLoading ? t("openingDemo") : t("tryDemo")}
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl overflow-x-hidden px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        {/* Decorative light Khata & WhatsApp floating cards (desktop framing, zero text overlap) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-2 top-8 hidden w-44 -rotate-3 rounded-2xl border border-emerald-200/80 bg-white/85 p-3 shadow-sm backdrop-blur-sm lg:block xl:left-4 xl:w-52"
        >
          <div className="flex items-center justify-between text-[10px] font-semibold text-emerald-700">
            <span>WhatsApp Order</span>
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px]">Hinglish</span>
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-stone-700">
            &ldquo;bhaiya 2 kg atta, 1 litre tel likh lena&rdquo;
          </p>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-amber-800">
            <span>Udhaar Pending</span>
            <span className="font-bold">? ₹ Price</span>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-10 hidden w-44 rotate-3 rounded-2xl border border-amber-200/80 bg-white/85 p-3 shadow-sm backdrop-blur-sm lg:block xl:right-4 xl:w-52"
        >
          <div className="flex items-center justify-between text-[10px] font-semibold text-amber-800">
            <span>SQLite Khata</span>
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] text-emerald-800">
              Verified
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-xs font-bold text-stone-800">R.K. Sharma</span>
            <span className="text-xs font-bold tabular-nums text-emerald-700">₹900</span>
          </div>
          <p className="mt-1 text-[10px] text-stone-500">
            Memory: aka Sharma uncle · settles 5th
          </p>
        </div>

        {/* Hero Section */}
        <section className="relative z-10 mx-auto max-w-3xl text-center">
          <div className="mx-auto inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Sparkles className="h-3.5 w-3.5" />
            English · हिन्दी · Hinglish · मराठी · ગુજરાતી
          </div>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-stone-900 sm:text-5xl">
            {t("appName")}
          </h1>

          <p className="mt-2.5 text-lg font-semibold text-emerald-800 sm:text-2xl">
            {t("tagline")}
          </p>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-stone-600 sm:text-base">
            {t("heroDesc")}
          </p>

          {demoError && (
            <div className="mx-auto mt-4 max-w-md rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {demoError}
            </div>
          )}

          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onTryDemo}
              disabled={demoLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-emerald-800 disabled:opacity-60 sm:w-auto"
            >
              {demoLoading ? t("openingDemo") : t("tryDemo")}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onGoLogin}
              disabled={demoLoading}
              className="inline-flex w-full items-center justify-center rounded-xl border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-100 disabled:opacity-60 sm:w-auto"
            >
              {t("login")}
            </button>
          </div>
        </section>

        {/* Three Feature Cards */}
        <section className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { title: t("feature1Title"), description: t("feature1Desc"), icon: MessageSquareText },
            { title: t("feature2Title"), description: t("feature2Desc"), icon: IndianRupee },
            { title: t("feature3Title"), description: t("feature3Desc"), icon: Brain },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-3.5 text-sm font-bold text-stone-900">{feat.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                  {feat.description}
                </p>
              </div>
            );
          })}
        </section>

        {/* Interactive Live Playground on "/" */}
        <section className="mt-12 overflow-hidden rounded-3xl border border-stone-200 bg-white p-4 shadow-lg sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
                <h2 className="text-base font-bold text-stone-900">
                  See Whole Flow Live — Click Any Message Below
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-stone-500">
                Try editing ₹ prices, resolving &ldquo;Sharma&rdquo;, confirming to ledger, and copying a Hinglish reminder right here.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetSim}
              className="rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-50"
            >
              Reset Playground
            </button>
          </div>

          {/* Scenario Selector Pills */}
          <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {DEMO_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => selectScenario(sc)}
                className={`shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  selectedId === sc.id
                    ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                    : "border-stone-200 bg-stone-50 text-stone-700 hover:border-emerald-400 hover:bg-emerald-50/60"
                }`}
              >
                {sc.badge}
              </button>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Simulated WhatsApp Phone + Confirm Card */}
            <div className="min-w-0 space-y-4 lg:col-span-7">
              {/* WhatsApp Chat Mockup */}
              <div className="overflow-hidden rounded-2xl border border-stone-200 bg-[#efeae2] shadow-inner">
                <div className="flex items-center justify-between bg-[#075e54] px-4 py-2.5 text-white">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/30 text-xs font-bold">
                      {scenario.sender.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-bold">{scenario.sender}</div>
                      <div className="text-[10px] text-emerald-100">WhatsApp Customer Chat</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px]">
                    {scenario.time}
                  </span>
                </div>

                <div className="p-4">
                  <div
                    key={scenario.id}
                    className="animate-fade-slide inline-block max-w-[92%] rounded-2xl rounded-tl-none bg-white px-3.5 py-2.5 shadow-sm"
                  >
                    <p className="text-sm font-medium text-stone-900">{scenario.text}</p>
                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-stone-400">
                      <span>{scenario.time}</span>
                      <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Confirm Card */}
              <div
                key={`card-${scenario.id}`}
                className="animate-fade-slide rounded-2xl border border-amber-200 bg-amber-50/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {scenario.reason ? "Confirm Before Ledger" : "Ready to Confirm"}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-600 tabular-nums">
                      Confidence {Math.round(scenario.confidence * 100)}%
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-800">
                    {scenario.type === "payment" ? "Payment Credit" : "Udhaar Order"}
                  </span>
                </div>

                {scenario.reason && (
                  <p className="mt-2 text-xs font-medium text-amber-900">{scenario.reason}</p>
                )}

                {scenario.candidates ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-stone-700">Customer:</span>
                    {scenario.candidates.map((cand) => (
                      <button
                        key={cand}
                        type="button"
                        onClick={() => setPickedCustomer(cand)}
                        className={`rounded-xl border px-3 py-1 text-xs font-semibold transition ${
                          pickedCustomer === cand
                            ? "border-emerald-700 bg-emerald-700 text-white"
                            : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                        }`}
                      >
                        {cand}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-2 text-xs text-stone-700">
                    <UserCheck className="h-4 w-4 text-emerald-700" />
                    <span>
                      Matched: <strong>{scenario.customer}</strong>{" "}
                      <span className="text-stone-400">({scenario.aliases})</span>
                    </span>
                  </div>
                )}

                {scenario.items.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    {scenario.items.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
                      >
                        <span className="min-w-0 flex-1 font-semibold text-stone-800">
                          {it.qty} {it.unit} {it.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-stone-400">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={itemPrices[idx] ?? ""}
                            onChange={(e) =>
                              setItemPrices((prev) => ({ ...prev, [idx]: e.target.value }))
                            }
                            className="w-20 rounded-lg border border-stone-300 px-2 py-1 text-right font-semibold tabular-nums outline-none focus:border-emerald-600"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 tabular-nums">
                    Payment received: {formatINR(scenario.paymentAmount)}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-stone-800 tabular-nums">
                    {scenario.type === "payment" ? "Credit: -" : "Udhaar: +"}
                    {formatINR(orderTotal)}
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmSim}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Confirm &amp; Update Khata
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Live Digital Khata + Geniffy Memory + Reminder */}
            <div className="min-w-0 space-y-4 lg:col-span-5">
              {/* Computed Ledger Card */}
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                      Live SQLite Khata (Simulated)
                    </div>
                    <div className="mt-0.5 text-xl font-bold tabular-nums text-stone-900">
                      {formatINR(totalUdhaar)}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold text-emerald-900">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Balances Computed
                  </span>
                </div>

                <div className="mt-3 space-y-1.5">
                  {Object.entries(balances)
                    .sort((a, b) => b[1] - a[1])
                    .map(([name, bal]) => (
                      <div
                        key={name}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                          name === pickedCustomer
                            ? "border-emerald-300 bg-white shadow-sm"
                            : "border-stone-200/70 bg-white/70"
                        }`}
                      >
                        <span className="font-semibold text-stone-800">{name}</span>
                        <span className="font-bold tabular-nums text-amber-800">
                          {formatINR(bal)}
                        </span>
                      </div>
                    ))}
                </div>

                {confirmedLog.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-stone-200 pt-2.5">
                    <div className="text-[10px] font-bold uppercase text-emerald-700">
                      Just Confirmed
                    </div>
                    {confirmedLog.map((entry) => (
                      <div
                        key={entry.id}
                        className="animate-fade-slide flex items-center justify-between text-[11px] text-stone-700"
                      >
                        <span className="truncate">
                          {entry.customer}: {entry.summary}
                        </span>
                        <span
                          className={`font-bold tabular-nums ${
                            entry.type === "payment" ? "text-emerald-700" : "text-amber-800"
                          }`}
                        >
                          {entry.type === "payment" ? "-" : "+"}
                          {formatINR(entry.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Geniffy Memory & Assistant Quick Peek */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                    <Brain className="h-4 w-4 text-emerald-700" />
                    Geniffy Memory (space: user_1)
                  </div>
                  <span className="text-[10px] font-medium text-emerald-700">
                    Recall &rarr; Respond &rarr; Remember
                  </span>
                </div>

                <ul className="mt-2.5 space-y-1.5">
                  {memoryFeed.map((note, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl bg-white/90 px-2.5 py-1.5 text-[11px] text-stone-700 shadow-sm"
                    >
                      &ldquo;{note}&rdquo;
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveAiQuestion("owe")}
                    className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Ask: Who hasn&apos;t paid?
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAiQuestion("remind")}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <MessageCircle className="h-3 w-3" />
                    Draft Reminder
                  </button>
                </div>

                {activeAiQuestion === "owe" && (
                  <div className="animate-fade-slide mt-2.5 rounded-xl border border-emerald-200 bg-white p-2.5 text-[11px] text-stone-700">
                    <div className="font-bold text-emerald-800">Assistant (SQLite + Memory):</div>
                    R.K. Sharma ({formatINR(balances["R.K. Sharma"])}) has not paid in 16 days. Memory notes he usually settles around the 5th.
                  </div>
                )}

                {activeAiQuestion === "remind" && (
                  <div className="animate-fade-slide mt-2.5 rounded-xl border border-amber-200 bg-white p-2.5 text-[11px] text-stone-700">
                    <div className="flex items-center justify-between font-bold text-amber-900">
                      <span>Hinglish WhatsApp Draft</span>
                      <button
                        type="button"
                        onClick={handleCopyReminder}
                        className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                      >
                        {copiedReminder ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedReminder ? "Copied!" : "Copy"}
                      </button>
                    </div>
                    <p className="mt-1 italic">{reminderDraft}</p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onTryDemo}
                disabled={demoLoading}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-stone-800"
              >
                <Send className="h-3.5 w-3.5" />
                {demoLoading
                  ? "Signing into full app..."
                  : "Open Real Full-Stack Khata (Try Demo)"}
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
