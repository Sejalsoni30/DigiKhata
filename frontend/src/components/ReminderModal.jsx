import { useEffect, useState } from "react";
import { Check, Copy, Languages, MessageCircle, X } from "lucide-react";
import { formatINR } from "../api/client";
import { useLanguage } from "../i18n/LanguageContext";

const REMINDER_LANGS = [
  { code: "hi", label: "Hinglish / हिन्दी" },
  { code: "en", label: "English" },
  { code: "mr", label: "मराठी" },
  { code: "gu", label: "ગુજરાતી" },
];

export default function ReminderModal({ reminder, onChangeLanguage, onClose }) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(reminder?.draft || "");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setDraft(reminder?.draft || "");
  }, [reminder]);

  if (!reminder) return null;

  const activeDraftLang = reminder.language || "hi";

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const area = document.createElement("textarea");
      area.value = draft;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:pb-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900">
                {t("reminderTitle")} — {reminder.customer_name}
              </h3>
              <p className="text-xs text-stone-500 tabular-nums">
                {formatINR(reminder.balance)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {onChangeLanguage && (
          <div className="mt-3">
            <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              <Languages className="h-3.5 w-3.5 text-emerald-700" />
              {t("reminderLangLabel")}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REMINDER_LANGS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onChangeLanguage(reminder.customer_id, opt.code)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    activeDraftLang === opt.code
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            {t("reminderDraftLabel")}
          </label>
          <textarea
            rows={5}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="mt-1.5 w-full rounded-2xl border border-stone-300 p-3 text-sm leading-relaxed text-stone-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />
          {reminder.memory_hint && (
            <div className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-[11px] text-stone-600">
              <span className="font-semibold">Memory note:</span> {reminder.memory_hint}
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-50"
          >
            {t("close")}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? t("copied") : t("copyDraft")}
          </button>
        </div>
      </div>
    </div>
  );
}
