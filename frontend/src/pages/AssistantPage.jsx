import { useEffect, useState } from "react";
import { Bot, Brain, ChevronDown, ChevronUp, Database, Send, User } from "lucide-react";
import { apiRequest } from "../api/client";

const QUICK_PROMPTS = [
  "Who hasn't paid in 2 weeks?",
  "How much does Sharma ji owe?",
  "What did Rekha buy last month?",
  "Total udhaar summary",
];

export default function AssistantPage({ onWarning }) {
  const [history, setHistory] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [lastRecallTrace, setLastRecallTrace] = useState(null);
  const [showTrace, setShowTrace] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest("/api/chat")
      .then((res) => setHistory(res.history || []))
      .catch((err) => setError(err.message));
  }, []);

  async function sendMessage(text) {
    const clean = text.trim();
    if (!clean || sending) return;
    setError("");
    setSending(true);
    setInput("");

    setHistory((prev) => [
      ...prev,
      { id: `tmp-${Date.now()}`, role: "user", content: clean, memory_used: false },
    ]);

    try {
      const res = await apiRequest("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: clean }),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setHistory(res.history || []);
      setLastRecallTrace({
        briefing: res.briefing_preview || "",
        context: res.context_preview || "",
        memoryUsed: res.memory_used,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-11rem)] flex-col rounded-2xl border border-stone-200 bg-white shadow-sm sm:h-[calc(100vh-8.5rem)]">
      <div className="border-b border-stone-100 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-stone-900">Khata Assistant</h2>
            <p className="text-xs text-stone-500">
              Grounded in SQLite ledger numbers + Geniffy long-term memory (Recall &rarr; Respond &rarr; Remember).
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-stone-700">
              <Database className="h-3 w-3" /> SQLite Truth
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
              <Brain className="h-3 w-3" /> Geniffy Memory
            </span>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(q)}
              className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:border-emerald-400 hover:bg-emerald-50"
            >
              {q}
            </button>
          ))}
        </div>

        {lastRecallTrace && (
          <div className="mt-2.5">
            <button
              type="button"
              onClick={() => setShowTrace((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
            >
              {showTrace ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showTrace ? "Hide live Geniffy recall trace" : "Inspect live Geniffy recall trace"}
            </button>
            {showTrace && (
              <div className="animate-fade-slide mt-2 space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-950">
                <div>
                  <span className="font-bold">briefing(cue):</span>{" "}
                  <span className="whitespace-pre-wrap">{lastRecallTrace.briefing}</span>
                </div>
                {lastRecallTrace.context && (
                  <div>
                    <span className="font-bold">context():</span>{" "}
                    <span className="whitespace-pre-wrap">{lastRecallTrace.context}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {history.length === 0 && (
          <div className="py-10 text-center text-xs text-stone-500">
            Ask anything about your customers, dues, overdue payments, or past habits.
          </div>
        )}

        {history.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div key={msg.id} className={`animate-fade-slide flex ${isUser ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? "bg-emerald-700 text-white"
                    : "border border-stone-200 bg-stone-50 text-stone-800"
                }`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold opacity-75">
                  {isUser ? <User className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
                  <span>{isUser ? "You" : "DigiKhata Assistant"}</span>
                  {!isUser && msg.memory_used && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] text-emerald-800">
                      +Memory
                    </span>
                  )}
                </div>
                {msg.content}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-500">
              Recalling memory &amp; checking SQLite ledger...
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mx-4 mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="flex items-center gap-2 border-t border-stone-100 p-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask e.g. Who hasn't paid in 2 weeks?"
          className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-600"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Ask
        </button>
      </form>
    </div>
  );
}
