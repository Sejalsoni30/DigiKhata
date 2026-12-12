import {
  ArrowRight,
  BookOpenCheck,
  Brain,
  IndianRupee,
  MessageSquareText,
} from "lucide-react";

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

export default function LandingPage({ onTryDemo, onGoLogin, demoLoading, demoError }) {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {/* Top Bar */}
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <span className="text-base font-bold tracking-tight text-stone-900">DigiKhata</span>
        </div>
        <button
          type="button"
          onClick={onGoLogin}
          className="rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
        >
          Login
        </button>
      </header>

      {/* Hero Section */}
      <main className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6 sm:pt-14">
        <section className="mx-auto max-w-2xl text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <BookOpenCheck className="h-3.5 w-3.5" />
            Digital Khata for Neighbourhood Retail
          </div>

          <h1 className="mt-5 text-3xl font-bold tracking-tight text-stone-900 sm:text-5xl">
            DigiKhata
          </h1>

          <p className="mt-3 text-lg font-medium text-stone-700 sm:text-2xl">
            Turn WhatsApp messages into a digital khata
          </p>

          <p className="mt-3 text-sm leading-relaxed text-stone-500 sm:text-base">
            Paste English, Hindi, or Hinglish messages to log orders, track udhaar balances, and recall customer history without losing a rupee.
          </p>

          {demoError && (
            <div className="mx-auto mt-4 max-w-md rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {demoError}
            </div>
          )}

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onTryDemo}
              disabled={demoLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60 sm:w-auto"
            >
              {demoLoading ? "Opening demo..." : "Try demo"}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onGoLogin}
              disabled={demoLoading}
              className="inline-flex w-full items-center justify-center rounded-xl border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-100 disabled:opacity-60 sm:w-auto"
            >
              Login
            </button>
          </div>
        </section>

        {/* Three Feature Cards */}
        <section className="mt-12 grid gap-4 sm:mt-16 sm:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-sm font-bold text-stone-900">{feat.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                  {feat.description}
                </p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
