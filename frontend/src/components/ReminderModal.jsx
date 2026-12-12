import { useState } from "react";
import { Check, Copy, MessageCircle, X } from "lucide-react";
import { formatINR } from "../api/client";

export default function ReminderModal({ reminder, onClose }) {
  const [draft, setDraft] = useState(reminder?.draft || "");
  const [copied, setCopied] = useState(false);

  if (!reminder) return null;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for non-HTTPS contexts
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
      <div className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900">
                Payment Reminder — {reminder.customer_name}
              </h3>
              <p className="text-xs text-stone-500 tabular-nums">
                Ledger balance: {formatINR(reminder.balance)}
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

        <div className="mt-4">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Editable WhatsApp / SMS Draft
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
            Close
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied!" : "Copy Draft"}
          </button>
        </div>
      </div>
    </div>
  );
}
