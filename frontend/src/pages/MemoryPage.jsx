import { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  Brain,
  Check,
  Edit3,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest, formatDateTime } from "../api/client";
import { useLanguage } from "../i18n/LanguageContext";
import { clearShopFirestore } from "../lib/firebase";

const QUICK_RECALL_CHIPS = ["Sharma", "Rekha", "payment", "atta"];

export default function MemoryPage({ firebaseUid, onDataCleared, onWarning }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [memData, setMemData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [correctionText, setCorrectionText] = useState("");
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [showForgetModal, setShowForgetModal] = useState(false);
  const [forgetInput, setForgetInput] = useState("");
  const [forgetting, setForgetting] = useState(false);
  const [reseeding, setReseeding] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  async function loadMemory(q = query) {
    setLoading(true);
    setError("");
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const res = await apiRequest(`/api/memory${qs}`);
      setMemData(res);
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMemory("");
  }, []);

  async function handleCorrectSubmit(e) {
    e.preventDefault();
    if (!editingId || !correctionText.trim()) return;
    setSavingCorrection(true);
    setError("");
    setStatusMsg("");
    try {
      await apiRequest("/api/memory/correct", {
        method: "POST",
        body: JSON.stringify({
          memory_id: editingId,
          corrected_text: correctionText.trim(),
        }),
      });
      setStatusMsg(
        `Memory #${editingId} marked wrong and replaced with your correction. (Note: money balances are always edited via SQLite adjustments.)`
      );
      setEditingId(null);
      setCorrectionText("");
      await loadMemory(query);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingCorrection(false);
    }
  }

  async function handleForgetConfirm(e) {
    e.preventDefault();
    setForgetting(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await apiRequest("/api/memory/forget", {
        method: "POST",
        body: JSON.stringify({ confirmation: forgetInput }),
      });
      const fsResult = firebaseUid ? await clearShopFirestore(firebaseUid) : null;
      setShowForgetModal(false);
      setForgetInput("");
      const cloudNote = fsResult?.cleared ? " Cloud Firestore mirror cleared." : "";
      setStatusMsg(
        `Cleared local khata data (${res.sqlite_deleted?.customers ?? 0} customers removed) ${
          res.geniffy_cleared
            ? `and erased Geniffy space "${res.space}".`
            : `(Geniffy notice: ${res.memory_warning || "skipped"}).`
        }${cloudNote}`
      );
      await loadMemory("");
      if (onDataCleared) await onDataCleared();
    } catch (err) {
      setError(err.message);
    } finally {
      setForgetting(false);
    }
  }

  async function handleReseed() {
    setReseeding(true);
    setError("");
    try {
      const res = await apiRequest("/api/memory/reseed", { method: "POST" });
      if (res.reseeded) {
        setStatusMsg("Restored synthetic demo customers and khata entries.");
        if (onDataCleared) await onDataCleared();
      } else {
        setStatusMsg("Demo data is already present for this shopkeeper.");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setReseeding(false);
    }
  }

  const allMemories = memData?.memories || [];
  const memories = useMemo(() => {
    if (kindFilter === "all") return allMemories;
    return allMemories.filter((m) => (m.kind || "detail") === kindFilter);
  }, [allMemories, kindFilter]);

  return (
    <div className="space-y-5">
      {/* Header & Search */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-stone-900">{t("memoryTitle")}</h2>
              {memData?.space && (
                <span className="rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[10px] text-stone-600">
                  space: {memData.space}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              Powered by Geniffy <code className="font-mono">context()</code>,{" "}
              <code className="font-mono">search()</code>, and{" "}
              <code className="font-mono">memories.list()</code>. Isolated strictly to your shop.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadMemory(query);
          }}
          className="mt-3 flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask or search memory, e.g. Sharma uncle, Rekha habits..."
              className="w-full rounded-xl border border-stone-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-600"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            Search
          </button>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                loadMemory("");
              }}
              className="rounded-xl border border-stone-200 px-3 py-2 text-xs text-stone-600 hover:bg-stone-50"
            >
              Clear
            </button>
          )}
        </form>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-stone-400">Quick recall:</span>
          {QUICK_RECALL_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setQuery(chip);
                loadMemory(chip);
              }}
              className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-[11px] font-medium text-stone-700 hover:border-emerald-400 hover:bg-emerald-50"
            >
              {chip}
            </button>
          ))}
        </div>

        {memData?.context_summary && (
          <div className="animate-fade-slide mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
              Verified Context Summary
            </div>
            <div className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-emerald-950">
              {memData.context_summary}
            </div>
          </div>
        )}

        {!memData?.query && memData?.briefing && (
          <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-stone-500">
              Current Shopkeeper Briefing
            </div>
            <div className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-stone-700">
              {memData.briefing}
            </div>
          </div>
        )}
      </section>

      {statusMsg && (
        <div className="animate-fade-slide rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
          {statusMsg}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Individual Memories + Correct a Memory */}
      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="space-y-2.5 border-b border-stone-100 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900">
              Stored Memories ({memories.length})
            </h3>
            <span className="text-[11px] text-stone-500">
              Wrong name, item, or amount note? Click Correct
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {["all", "people", "plan", "pref", "detail"].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase transition ${
                  kindFilter === k
                    ? "bg-stone-900 text-white"
                    : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-stone-500">Reading Geniffy space...</div>
        ) : memories.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            {memData?.memory_available
              ? "No matching memories yet. Confirm a message in Intake or ask the AI Assistant to build memory."
              : "Geniffy memory is offline or GENIFFY_API_KEY is unset. Local SQLite khata remains active."}
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {memories.map((m) => (
              <div key={m.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] text-stone-600">
                        #{m.id}
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-800">
                        {m.kind}
                      </span>
                      {m.source?.title && (
                        <span className="text-[11px] text-stone-400">{m.source.title}</span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-stone-800">{m.text}</p>
                    {(m.said_at || m.date) && (
                      <div className="mt-1 text-[10px] text-stone-400">
                        {m.said_at ? `Said: ${formatDateTime(m.said_at)}` : ""}{" "}
                        {m.date ? `• About: ${m.date}` : ""}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(m.id);
                      setCorrectionText(m.text);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Correct
                  </button>
                </div>

                {editingId === m.id && (
                  <form onSubmit={handleCorrectSubmit} className="mt-3 rounded-xl bg-stone-50 p-3">
                    <label className="block text-[11px] font-semibold text-stone-600">
                      Corrected Fact (supersedes memory #{m.id})
                    </label>
                    <input
                      type="text"
                      required
                      value={correctionText}
                      onChange={(e) => setCorrectionText(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
                    />
                    <div className="mt-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg px-2.5 py-1 text-xs text-stone-600 hover:bg-stone-200/70"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingCorrection}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {savingCorrection ? "Saving..." : "Save Correction"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Privacy & Forget Me */}
      <section className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-rose-950">
              <AlertOctagon className="h-4 w-4 text-rose-600" />
              Erase Data (&ldquo;Forget Me&rdquo;)
            </div>
            <p className="mt-0.5 text-xs text-rose-800">
              Calls <code className="font-mono">client.forget_space()</code> on your Geniffy space and clears all local SQLite customers, orders, and ledger entries for this shopkeeper.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={reseeding}
              onClick={handleReseed}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {reseeding ? "Restoring..." : "Restore Demo Data"}
            </button>
            <button
              type="button"
              onClick={() => setShowForgetModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("forgetMe")}
            </button>
          </div>
        </div>
      </section>

      {showForgetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <form
            onSubmit={handleForgetConfirm}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-base font-bold text-rose-700">Confirm &ldquo;Forget Me&rdquo;</h3>
              <button
                type="button"
                onClick={() => setShowForgetModal(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-stone-600">
              This permanently erases Geniffy space <code className="font-mono font-bold">{memData?.space}</code> and deletes all local SQLite customers, orders, and ledger entries for your shop. Type{" "}
              <code className="rounded bg-rose-50 px-1.5 py-0.5 font-mono font-bold text-rose-700">
                FORGET
              </code>{" "}
              to confirm.
            </p>
            <input
              type="text"
              required
              value={forgetInput}
              onChange={(e) => setForgetInput(e.target.value)}
              placeholder="Type FORGET"
              className="mt-3 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-rose-500"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForgetModal(false)}
                className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={forgetting || forgetInput.trim().toUpperCase() !== "FORGET"}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {forgetting ? "Erasing..." : "Erase Everything"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
