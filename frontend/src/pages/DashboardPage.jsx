import { useMemo, useState } from "react";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  IndianRupee,
  MessageSquarePlus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Users,
  Zap,
} from "lucide-react";
import { apiRequest, formatDateTime, formatINR } from "../api/client";
import ConfirmCard from "../components/ConfirmCard";
import StatCard from "../components/StatCard";
import { useLanguage } from "../i18n/LanguageContext";

const QUICK_CHIPS = [
  "Sharma ji: bhaiya 2 kg atta, 1 litre tel likha lena",
  "Rekha didi: 200 de diye",
  "मीना जी: दादा दोन किलो तांदूळ आणि अर्धा किलो साखर खात्यावर लिहा",
  "રેખા દીદી: ૨૦૦ રૂપિયા UPI થી જમા કર્યા છે",
];

export default function DashboardPage({
  dashboard,
  onOpenCustomer,
  onOpenReminder,
  onGoIntake,
  onRefresh,
  onWarning,
}) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState("all");
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [formError, setFormError] = useState("");

  // Quick interactive extract right on Dashboard
  const [quickMsg, setQuickMsg] = useState("");
  const [extractingQuick, setExtractingQuick] = useState(false);
  const [quickPending, setQuickPending] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [dashFeedback, setDashFeedback] = useState("");

  // Quick inline payment modal state
  const [payTarget, setPayTarget] = useState(null);
  const [quickPayAmount, setQuickPayAmount] = useState("");
  const [quickPayNote, setQuickPayNote] = useState("UPI / Cash");
  const [payingBusy, setPayingBusy] = useState(false);

  const summary = dashboard?.summary || {};
  const customers = dashboard?.customers || [];
  const todayOrders = dashboard?.today_orders || [];
  const maxBalance = useMemo(
    () => Math.max(1, ...customers.map((c) => c.balance || 0)),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (filterTab === "dues" && !(c.balance > 0)) return false;
      if (
        filterTab === "overdue" &&
        !(c.balance > 0 && c.days_since_last_payment != null && c.days_since_last_payment >= 14)
      ) {
        return false;
      }
      if (filterTab === "settled" && c.balance > 0) return false;
      if (!q) return true;
      const hay = [c.name, ...(c.aliases || []), c.phone_masked].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [customers, search, filterTab]);

  async function handleQuickExtract(textToRun = quickMsg) {
    const clean = textToRun.trim();
    if (!clean) return;
    setExtractingQuick(true);
    setDashFeedback("");
    try {
      const res = await apiRequest("/api/messages/extract", {
        method: "POST",
        body: JSON.stringify({ message: clean, channel: "whatsapp" }),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setQuickPending({ intake_id: res.intake_id, extraction: res.extraction });
      setQuickMsg("");
    } catch (err) {
      if (onWarning) onWarning(err.message);
    } finally {
      setExtractingQuick(false);
    }
  }

  async function handleQuickConfirm(payload) {
    setConfirmBusy(true);
    try {
      const res = await apiRequest("/api/messages/confirm", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setQuickPending(null);
      setDashFeedback(
        payload.type === "query"
          ? "Saved note to Geniffy memory."
          : `Confirmed for ${res.ledger?.customer_name || "customer"} — updated balance: ${formatINR(
              res.ledger?.balance || 0
            )}`
      );
      await onRefresh();
    } catch (err) {
      if (onWarning) onWarning(err.message);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleQuickDismiss(intakeId) {
    try {
      await apiRequest(`/api/messages/${intakeId}/dismiss`, { method: "POST" });
      setQuickPending(null);
      await onRefresh();
    } catch (err) {
      if (onWarning) onWarning(err.message);
    }
  }

  async function handleQuickPaySubmit(e) {
    e.preventDefault();
    if (!payTarget) return;
    setPayingBusy(true);
    try {
      const res = await apiRequest(`/api/customers/${payTarget.id}/payment`, {
        method: "POST",
        body: JSON.stringify({
          amount: Number(quickPayAmount),
          note: quickPayNote || "Payment received",
        }),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setDashFeedback(
        `Recorded ${formatINR(quickPayAmount)} payment from ${payTarget.name}. New balance: ${formatINR(
          res.payment?.balance || 0
        )}`
      );
      setPayTarget(null);
      setQuickPayAmount("");
      await onRefresh();
    } catch (err) {
      if (onWarning) onWarning(err.message);
    } finally {
      setPayingBusy(false);
    }
  }

  async function handleCreateCustomer(e) {
    e.preventDefault();
    setFormError("");
    setSavingCustomer(true);
    try {
      const res = await apiRequest("/api/customers", {
        method: "POST",
        body: JSON.stringify({
          name: newName,
          phone: newPhone,
          aliases: newAliases
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          notes: newNotes,
        }),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setNewName("");
      setNewPhone("");
      setNewAliases("");
      setNewNotes("");
      setShowAddCustomer(false);
      await onRefresh();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSavingCustomer(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label={t("totalOutstanding")}
          value={formatINR(summary.total_outstanding)}
          sublabel={`${summary.customers_with_dues || 0} ${t("customersWithDues").toLowerCase()}`}
          tone={summary.total_outstanding > 0 ? "amber" : "emerald"}
        />
        <StatCard
          label={t("filterOverdue")}
          value={String(summary.overdue_14d_count || 0)}
          sublabel={t("remindBtn")}
          tone={summary.overdue_14d_count > 0 ? "rose" : "neutral"}
        />
        <StatCard
          label={t("todaysOrders")}
          value={String(summary.today_orders_count || 0)}
          sublabel={formatINR(summary.today_orders_value)}
          tone="neutral"
        />
        <StatCard
          label={t("todaysCollections")}
          value={formatINR(summary.today_collections)}
          sublabel="Cash & UPI"
          tone="emerald"
        />
      </div>

      {/* Interactive Instant Message Intake right on Dashboard */}
      <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 to-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-emerald-950 sm:text-sm">
                {t("quickExtractTitle")}
              </h2>
              <p className="text-[11px] text-emerald-800">
                {t("intakeSubtitle")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoIntake}
            className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            {t("navIntake")}
            {summary.pending_confirmations > 0 && (
              <span className="ml-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-stone-950">
                {summary.pending_confirmations}
              </span>
            )}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleQuickExtract();
          }}
          className="mt-3 flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={quickMsg}
            onChange={(e) => setQuickMsg(e.target.value)}
            placeholder={t("quickExtractPlaceholder")}
            className="flex-1 rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
          />
          <button
            type="submit"
            disabled={extractingQuick || !quickMsg.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {extractingQuick ? t("extractingBtn") : t("extractBtn")}
          </button>
        </form>

        <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={extractingQuick}
              onClick={() => handleQuickExtract(chip)}
              className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-200/80 bg-white px-2.5 py-1.5 text-[11px] font-medium text-stone-700 transition hover:border-emerald-500 hover:bg-emerald-50 sm:py-1"
            >
              ⚡ {chip}
            </button>
          ))}
        </div>
      </section>

      {dashFeedback && (
        <div className="animate-fade-slide flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            {dashFeedback}
          </span>
          <button
            type="button"
            onClick={() => setDashFeedback("")}
            className="text-[11px] text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {quickPending && (
        <ConfirmCard
          intakeId={quickPending.intake_id}
          extraction={quickPending.extraction}
          customers={customers}
          onConfirm={handleQuickConfirm}
          onDismiss={handleQuickDismiss}
          busy={confirmBusy}
        />
      )}

      {/* Who Owes What */}
      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="space-y-3 border-b border-stone-100 p-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-stone-900">Who Owes What (Sorted)</h2>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <div className="relative min-w-0 flex-1 sm:flex-initial">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400 sm:top-2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("searchCustomers")}
                  className="w-full rounded-xl border border-stone-200 py-2 pl-8 pr-2.5 text-xs outline-none focus:border-emerald-600 sm:w-52 sm:py-1.5"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowAddCustomer((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:py-1.5"
              >
                <Plus className="h-3.5 w-3.5" /> {t("addCustomer")}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all", label: `${t("filterAll")} (${customers.length})` },
              { id: "dues", label: `${t("filterDues")} (${summary.customers_with_dues || 0})` },
              { id: "overdue", label: `${t("filterOverdue")} (${summary.overdue_14d_count || 0})` },
              { id: "settled", label: t("filterSettled") },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterTab(pill.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  filterTab === pill.id
                    ? "bg-stone-900 text-white"
                    : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {showAddCustomer && (
          <form onSubmit={handleCreateCustomer} className="space-y-2.5 border-b border-stone-100 bg-stone-50 p-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Customer full name *"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
              />
              <input
                type="text"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Phone (auto-masked)"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
              />
              <input
                type="text"
                value={newAliases}
                onChange={(e) => setNewAliases(e.target.value)}
                placeholder="Aliases (e.g. Sharma ji, Uncle)"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
              />
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Habit or preference note"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600"
              />
            </div>
            {formError && <p className="text-xs text-rose-600">{formError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                className="rounded-xl px-3 py-1.5 text-xs text-stone-600 hover:bg-stone-200/60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCustomer}
                className="rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {savingCustomer ? "Adding..." : "Save Customer"}
              </button>
            </div>
          </form>
        )}

        {filteredCustomers.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            No matching customers. Adjust filters, confirm a message, or restore demo data in Memory settings.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {filteredCustomers.map((c) => {
              const isOverdue =
                c.balance > 0 && c.days_since_last_payment != null && c.days_since_last_payment >= 14;
              const pct = c.balance > 0 ? Math.min(100, Math.round((c.balance / maxBalance) * 100)) : 0;
              return (
                <div
                  key={c.id}
                  className="p-3.5 transition hover:bg-stone-50/80 sm:px-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={() => onOpenCustomer(c.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-stone-900">{c.name}</span>
                        {isOverdue && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                            <Clock className="h-2.5 w-2.5" />
                            {c.days_since_last_payment}d overdue
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                        {c.phone_masked && <span className="font-mono">{c.phone_masked}</span>}
                        {c.aliases && c.aliases.length > 0 && (
                          <span className="truncate">aka {c.aliases.slice(0, 2).join(", ")}</span>
                        )}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end sm:gap-1.5">
                      {c.balance > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(c);
                              setQuickPayAmount(String(Math.min(200, c.balance)));
                            }}
                            className="inline-flex items-center gap-0.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            title="Quick payment"
                          >
                            <IndianRupee className="h-3 w-3" />
                            <span>{t("payBtn")}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenReminder(c.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 sm:px-2"
                            title="Draft polite payment reminder"
                          >
                            <BellRing className="h-3.5 w-3.5" />
                            <span>{t("remindBtn")}</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenCustomer(c.id)}
                        className="flex items-center gap-1 rounded-xl px-2 py-1 text-right hover:bg-stone-100"
                      >
                        <div>
                          <div
                            className={`text-sm font-bold tabular-nums ${
                              c.balance > 0
                                ? isOverdue
                                  ? "text-rose-700"
                                  : "text-amber-800"
                                : "text-emerald-700"
                            }`}
                          >
                            {c.balance > 0
                              ? formatINR(c.balance)
                              : c.balance < 0
                              ? `Adv ${formatINR(Math.abs(c.balance))}`
                              : "Clear"}
                          </div>
                          <div className="text-[10px] text-stone-400">
                            {c.balance > 0 ? "udhaar" : "settled"}
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-stone-400" />
                      </button>
                    </div>
                  </div>

                  {pct > 0 && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isOverdue ? "bg-rose-500" : "bg-amber-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Today's Orders */}
      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-stone-100 p-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-stone-900">{t("todaysOrders")}</h2>
          </div>
          <span className="text-xs font-medium text-stone-500">
            {todayOrders.length} {todayOrders.length === 1 ? "order" : "orders"}
          </span>
        </div>

        {todayOrders.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            No orders confirmed today yet. Paste a WhatsApp/SMS order above!
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {todayOrders.map((ord) => (
              <div key={ord.id} className="p-3.5 sm:px-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCustomer(ord.customer_id)}
                    className="text-sm font-semibold text-stone-900 hover:text-emerald-700"
                  >
                    {ord.customer_name}
                  </button>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        ord.order_type === "paid_order"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {ord.order_type === "paid_order" ? "Paid" : "Udhaar"}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-stone-900">
                      {formatINR(ord.total_amount)}
                    </span>
                  </div>
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-stone-600">
                  {ord.items.map((it, idx) => (
                    <span key={idx} className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px]">
                      {it.qty} {it.unit} {it.item_name} ({formatINR(it.line_total)})
                    </span>
                  ))}
                </div>
                <div className="mt-1 text-[10px] text-stone-400">{formatDateTime(ord.created_at)}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick Inline Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4">
          <form
            onSubmit={handleQuickPaySubmit}
            className="animate-fade-slide max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:pb-5"
          >
            <h3 className="text-base font-bold text-stone-900">
              Record Payment — {payTarget.name}
            </h3>
            <p className="mt-0.5 text-xs text-stone-500 tabular-nums">
              Current balance: {formatINR(payTarget.balance)}
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {[100, 200, 500, payTarget.balance].map((amt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setQuickPayAmount(String(amt))}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 tabular-nums"
                >
                  {i === 3 ? `Full ${formatINR(amt)}` : formatINR(amt)}
                </button>
              ))}
            </div>

            <div className="mt-3 space-y-2">
              <input
                type="number"
                step="any"
                min="1"
                required
                value={quickPayAmount}
                onChange={(e) => setQuickPayAmount(e.target.value)}
                placeholder="₹ Amount"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-600"
              />
              <input
                type="text"
                value={quickPayNote}
                onChange={(e) => setQuickPayNote(e.target.value)}
                placeholder="Note (UPI / Cash)"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs outline-none focus:border-emerald-600"
              />
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={payingBusy}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {payingBusy ? "Saving..." : "Save Payment"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
