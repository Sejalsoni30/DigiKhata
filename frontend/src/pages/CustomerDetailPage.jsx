import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BellRing,
  IndianRupee,
  Scale,
  ShoppingBag,
  SlidersHorizontal,
} from "lucide-react";
import { apiRequest, formatDateTime, formatINR } from "../api/client";
import { useLanguage } from "../i18n/LanguageContext";
import { syncCustomerDetailToFirestore } from "../lib/firebase";

export default function CustomerDetailPage({
  customerId,
  firebaseUid,
  onBack,
  onOpenReminder,
  onChanged,
  onWarning,
}) {
  const { t } = useLanguage();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payNote, setPayNote] = useState("UPI / Cash received");
  const [adjDirection, setAdjDirection] = useState("credit");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [showAdjForm, setShowAdjForm] = useState(false);
  const [busy, setBusy] = useState(false);

  async function loadDetail() {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest(`/api/customers/${customerId}`);
      setDetail(data);
      if (firebaseUid) {
        syncCustomerDetailToFirestore(firebaseUid, data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDetail();
  }, [customerId]);

  const totals = useMemo(() => {
    const entries = detail?.ledger_entries || [];
    const debits = entries
      .filter((e) => e.direction === "debit")
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const credits = entries
      .filter((e) => e.direction === "credit")
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const paidRatio = debits > 0 ? Math.min(100, Math.round((credits / debits) * 100)) : 100;
    return { debits, credits, paidRatio };
  }, [detail]);

  async function handlePaymentSubmit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiRequest(`/api/customers/${customerId}/payment`, {
        method: "POST",
        body: JSON.stringify({ amount: Number(payAmount), note: payNote }),
      });
      if (res.memory_warning && onWarning) onWarning(res.memory_warning);
      setPayAmount("");
      await loadDetail();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAdjustmentSubmit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await apiRequest(`/api/customers/${customerId}/adjustment`, {
        method: "POST",
        body: JSON.stringify({
          direction: adjDirection,
          amount: Number(adjAmount),
          reason: adjReason,
        }),
      });
      setAdjAmount("");
      setAdjReason("");
      setShowAdjForm(false);
      await loadDetail();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-xs text-stone-500">Loading customer khata...</div>;
  }

  if (!detail) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600"
        >
          <ArrowLeft className="h-4 w-4" /> {t("backToKhata")}
        </button>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          {error || "Customer not found."}
        </div>
      </div>
    );
  }

  const cust = detail.customer;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t("backToKhata")}
        </button>

        <button
          type="button"
          onClick={() => onOpenReminder(cust.id)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
        >
          <BellRing className="h-3.5 w-3.5" />
          {t("remindBtn")}
        </button>
      </div>

      {/* Customer Summary Header */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-stone-900">{cust.name}</h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              {cust.phone_masked && <span className="font-mono">{cust.phone_masked}</span>}
              {cust.aliases && cust.aliases.length > 0 && (
                <span>Aliases: {cust.aliases.join(", ")}</span>
              )}
            </div>
            {cust.notes && <p className="mt-2 text-xs text-stone-600">{cust.notes}</p>}
          </div>

          <div className="rounded-2xl bg-stone-50 px-4 py-2.5 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-500">
              Computed Balance
            </div>
            <div
              className={`text-2xl font-bold tabular-nums ${
                cust.balance > 0 ? "text-amber-800" : "text-emerald-700"
              }`}
            >
              {formatINR(cust.balance)}
            </div>
            <div className="text-[10px] text-stone-400">From SQLite ledger entries</div>
          </div>
        </div>

        {/* Visual Paid vs Billed Progress */}
        <div className="mt-4 rounded-xl bg-stone-50 p-3">
          <div className="flex justify-between text-[11px] font-semibold text-stone-600 tabular-nums">
            <span>Total Billed: {formatINR(totals.debits)}</span>
            <span className="text-emerald-700">
              Paid: {formatINR(totals.credits)} ({totals.paidRatio}%)
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-amber-200">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${totals.paidRatio}%` }}
            />
          </div>
        </div>

        {/* Record Payment & Adjustment Actions */}
        <div className="mt-4 grid gap-3 border-t border-stone-100 pt-4 sm:grid-cols-2">
          <form onSubmit={handlePaymentSubmit} className="space-y-2 rounded-xl bg-emerald-50/70 p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
              <IndianRupee className="h-3.5 w-3.5 text-emerald-700" />
              Record Payment Received
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[100, 200, 500, ...(cust.balance > 0 ? [cust.balance] : [])].map((amt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPayAmount(String(amt))}
                  className="rounded-lg border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 tabular-nums"
                >
                  {i === 3 ? `Full ${formatINR(amt)}` : formatINR(amt)}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="number"
                step="any"
                min="1"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="₹ Amount"
                className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs tabular-nums outline-none focus:border-emerald-600 sm:w-28 sm:py-1.5"
              />
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Note (UPI / Cash)"
                className="min-w-0 flex-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600 sm:py-1.5"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-700 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              Save Payment Credit
            </button>
          </form>

          <div className="rounded-xl bg-stone-50 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
                <SlidersHorizontal className="h-3.5 w-3.5 text-stone-600" />
                Ledger Adjustment
              </div>
              <button
                type="button"
                onClick={() => setShowAdjForm((v) => !v)}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                {showAdjForm ? "Close" : "+ New Adjustment"}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-stone-500">
              Balances are immutable: corrections append a new debit/credit adjustment entry.
            </p>

            {showAdjForm && (
              <form onSubmit={handleAdjustmentSubmit} className="mt-2 space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={adjDirection}
                    onChange={(e) => setAdjDirection(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs outline-none sm:w-auto sm:py-1.5"
                  >
                    <option value="credit">Reduce Udhaar (Credit)</option>
                    <option value="debit">Increase Udhaar (Debit)</option>
                  </select>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    placeholder="₹ Amount"
                    className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs tabular-nums outline-none sm:w-28 sm:py-1.5"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Reason (e.g. wrong rate charged on 10 Dec)"
                  className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-stone-900 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  Append Adjustment Entry
                </button>
              </form>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
      </div>

      {/* Immutable Ledger Timeline */}
      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-stone-100 p-4">
          <Scale className="h-4 w-4 text-emerald-700" />
          <h3 className="text-sm font-bold text-stone-900">Ledger Timeline</h3>
        </div>
        {detail.ledger_entries.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">No ledger entries yet.</div>
        ) : (
          <div className="divide-y divide-stone-100">
            {detail.ledger_entries.map((le) => (
              <div key={le.id} className="flex items-center justify-between gap-3 p-3.5 sm:px-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        le.direction === "debit"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {le.entry_type.replace("_", " ")}
                    </span>
                    <span className="truncate text-xs font-medium text-stone-800">{le.note}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-stone-400">
                    {formatDateTime(le.created_at)}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div
                    className={`text-sm font-bold tabular-nums ${
                      le.direction === "debit" ? "text-amber-800" : "text-emerald-700"
                    }`}
                  >
                    {le.direction === "debit" ? "+" : "-"}
                    {formatINR(le.amount)}
                  </div>
                  <div className="text-[11px] tabular-nums text-stone-500">
                    Bal: {formatINR(le.running_balance)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Purchase History */}
      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-stone-100 p-4">
          <ShoppingBag className="h-4 w-4 text-emerald-700" />
          <h3 className="text-sm font-bold text-stone-900">Purchase &amp; Payment History</h3>
        </div>
        {detail.orders.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">No orders recorded yet.</div>
        ) : (
          <div className="divide-y divide-stone-100">
            {detail.orders.map((ord) => (
              <div key={ord.id} className="p-3.5 sm:px-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-stone-500">
                    {ord.order_type.replace("_", " ")} #{ord.id}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-stone-800">
                    {ord.order_type === "payment"
                      ? `Paid ${formatINR(ord.paid_amount)}`
                      : `Total ${formatINR(ord.total_amount)}`}
                  </span>
                </div>
                {ord.raw_message && (
                  <p className="mt-1 text-xs italic text-stone-600">&ldquo;{ord.raw_message}&rdquo;</p>
                )}
                {ord.items && ord.items.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ord.items.map((it, i) => (
                      <span key={i} className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] text-stone-700">
                        {it.qty} {it.unit} {it.item_name} — {formatINR(it.line_total)}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-1 text-[10px] text-stone-400">{formatDateTime(ord.created_at)}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
