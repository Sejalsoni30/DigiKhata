import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Inbox, Send, Sparkles, Zap } from "lucide-react";
import { apiRequest, formatINR } from "../api/client";
import ConfirmCard from "../components/ConfirmCard";
import { useLanguage } from "../i18n/LanguageContext";

const SAMPLE_LANG_TABS = [
  { id: "all", label: "All" },
  { id: "hinglish", label: "Hinglish" },
  { id: "hi", label: "हिन्दी" },
  { id: "mr", label: "मराठी" },
  { id: "gu", label: "ગુજરાતી" },
  { id: "en", label: "English" },
];

export default function IntakePage({ customers, onConfirmed, onWarning }) {
  const { t } = useLanguage();
  const [message, setMessage] = useState("");
  const [channel, setChannel] = useState("whatsapp");
  const [samples, setSamples] = useState([]);
  const [sampleLangFilter, setSampleLangFilter] = useState("all");
  const [pending, setPending] = useState([]);
  const [showSamples, setShowSamples] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [confirmBusyId, setConfirmBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState("");

  async function loadSamplesAndPending() {
    try {
      const data = await apiRequest("/api/messages/samples");
      setSamples(data.samples || []);
      setPending(data.pending || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadSamplesAndPending();
  }, []);

  async function handleExtract(textToExtract = message, ch = channel) {
    const clean = textToExtract.trim();
    if (!clean) return;
    setError("");
    setFeedback(null);
    setExtracting(true);
    try {
      const res = await apiRequest("/api/messages/extract", {
        method: "POST",
        body: JSON.stringify({ message: clean, channel: ch }),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setPending((prev) => [
        {
          intake_id: res.intake_id,
          raw_text: clean,
          channel: ch,
          extraction: res.extraction,
        },
        ...prev,
      ]);
      if (textToExtract === message) setMessage("");
    } catch (err) {
      setError(err.message);
    } finally {
      setExtracting(false);
    }
  }

  async function handleBatchDemo() {
    if (samples.length === 0) return;
    setError("");
    setFeedback(null);
    setExtracting(true);
    try {
      // Extract 3 diverse samples (missing price, payment, ambiguous customer)
      const indices = [0, 1, 4].filter((i) => i < samples.length);
      for (const idx of indices) {
        const s = samples[idx];
        const res = await apiRequest("/api/messages/extract", {
          method: "POST",
          body: JSON.stringify({ message: s.text, channel: s.channel || "whatsapp" }),
        });
        if (res.memory_warning && onWarning) onWarning(res.memory_warning);
        setPending((prev) => [
          {
            intake_id: res.intake_id,
            raw_text: s.text,
            channel: s.channel || "whatsapp",
            extraction: res.extraction,
          },
          ...prev,
        ]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setExtracting(false);
    }
  }

  async function handleConfirm(payload) {
    setError("");
    setFeedback(null);
    setConfirmBusyId(payload.intake_id);
    try {
      const res = await apiRequest("/api/messages/confirm", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setPending((prev) => prev.filter((p) => p.intake_id !== payload.intake_id));
      const custName = res.ledger?.customer_name || "Customer";
      setFeedback(
        payload.type === "query"
          ? `Saved note to Geniffy memory (${res.memory_saved ? "learned" : "SQLite only"}).`
          : `Confirmed for ${custName}! Updated khata balance: ${formatINR(res.ledger?.balance || 0)}.`
      );
      if (onConfirmed) await onConfirmed();
    } catch (err) {
      setError(err.message);
    } finally {
      setConfirmBusyId(null);
    }
  }

  async function handleDismiss(intakeId) {
    setError("");
    try {
      await apiRequest(`/api/messages/${intakeId}/dismiss`, { method: "POST" });
      setPending((prev) => prev.filter((p) => p.intake_id !== intakeId));
    } catch (err) {
      setError(err.message);
    }
  }

  const filteredSamples = useMemo(() => {
    if (sampleLangFilter === "all") return samples;
    return samples.filter((s) => (s.lang || "hinglish") === sampleLangFilter);
  }, [samples, sampleLangFilter]);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-stone-900">{t("intakeTitle")}</h2>
            <p className="text-xs text-stone-500">
              {t("intakeSubtitle")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={extracting || samples.length === 0}
              onClick={handleBatchDemo}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              Auto-Demo 3 Messages
            </button>
            <button
              type="button"
              onClick={() => setShowSamples((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {showSamples ? "Hide Samples" : `Samples (${samples.length})`}
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleExtract();
          }}
          className="mt-3 space-y-3"
        >
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t("quickExtractPlaceholder")}
            className="w-full rounded-2xl border border-stone-300 p-3 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-stone-500">Source:</span>
              {["whatsapp", "sms"].map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`rounded-lg px-2.5 py-1 font-semibold uppercase ${
                    channel === ch
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={extracting || !message.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 sm:w-auto sm:py-2"
            >
              <Send className="h-3.5 w-3.5" />
              {extracting ? t("extractingBtn") : t("extractBtn")}
            </button>
          </div>
        </form>

        {showSamples && (
          <div className="mt-4 border-t border-stone-100 pt-3">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                {t("sampleMessagesHeading")}
              </div>
              <div className="no-scrollbar flex gap-1 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {SAMPLE_LANG_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSampleLangFilter(tab.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition sm:px-2 sm:py-0.5 ${
                      sampleLangFilter === tab.id
                        ? "bg-emerald-700 text-white"
                        : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredSamples.map((s, idx) => (
                <div
                  key={idx}
                  className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50 p-2.5 transition hover:border-emerald-400"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMessage(s.text);
                      setChannel(s.channel || "whatsapp");
                    }}
                    className="text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                        {s.label}
                      </span>
                      <span className="rounded bg-stone-200/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-stone-600">
                        {s.channel}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-stone-800">{s.text}</div>
                  </button>
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={() => handleExtract(s.text, s.channel || "whatsapp")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <Zap className="h-3 w-3" /> Extract
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="animate-fade-slide flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Confirmation Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-bold text-stone-900">
              Confirmation Queue ({pending.length})
            </h3>
          </div>
          <span className="text-[11px] text-stone-500">
            Only confirmed entries update the SQLite khata
          </span>
        </div>

        {pending.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-xs text-stone-500">
            No pending messages. Click &ldquo;Extract ⚡&rdquo; on any sample above or paste your own message.
          </div>
        ) : (
          <div className="space-y-3">
            {pending.map((item) => (
              <ConfirmCard
                key={item.intake_id}
                intakeId={item.intake_id}
                extraction={item.extraction}
                customers={customers}
                onConfirm={handleConfirm}
                onDismiss={handleDismiss}
                busy={confirmBusyId === item.intake_id}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
