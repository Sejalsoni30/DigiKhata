import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Code2, Plus, Trash2, UserPlus, XCircle } from "lucide-react";
import { formatINR } from "../api/client";

const REASON_LABELS = {
  ambiguous_customer: "Ambiguous customer — pick exact person",
  unknown_customer: "Customer not matched — select or create",
  missing_price: "Price not stated — enter ₹ amount",
  low_confidence: "Low confidence — please review fields",
};

export default function ConfirmCard({
  intakeId,
  extraction,
  customers,
  onConfirm,
  onDismiss,
  busy,
}) {
  const [customerMode, setCustomerMode] = useState(
    extraction.matched_customer_id ? "existing" : customers.length > 0 ? "existing" : "new"
  );
  const [customerId, setCustomerId] = useState(
    extraction.matched_customer_id ? String(extraction.matched_customer_id) : ""
  );
  const [newCustomerName, setNewCustomerName] = useState(
    !extraction.matched_customer_id && extraction.customer_name ? extraction.customer_name : ""
  );
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [txType, setTxType] = useState(extraction.type || "order");
  const [creditOrPaid, setCreditOrPaid] = useState(
    extraction.credit_or_paid && extraction.credit_or_paid !== "n/a"
      ? extraction.credit_or_paid
      : "credit"
  );
  const [items, setItems] = useState(
    (extraction.items || []).map((it) => ({
      name: it.name || "",
      qty: String(it.qty ?? 1),
      unit: it.unit || "pcs",
      line_total: it.line_total != null ? String(it.line_total) : "",
    }))
  );
  const [paymentAmount, setPaymentAmount] = useState(
    extraction.payment_amount != null ? String(extraction.payment_amount) : ""
  );
  const [note, setNote] = useState(extraction.notes || "");
  const [showJson, setShowJson] = useState(false);
  const [localError, setLocalError] = useState("");

  const orderTotal = useMemo(() => {
    return items.reduce((sum, it) => sum + (Number(it.line_total) || 0), 0);
  }, [items]);

  const reasons = extraction.confirmation_reasons || [];
  const confidencePct = Math.round((Number(extraction.confidence) || 0) * 100);

  function updateItem(idx, field, val) {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
  }

  function addBlankItem() {
    setItems((prev) => [...prev, { name: "", qty: "1", unit: "kg", line_total: "" }]);
  }

  function removeItem(idx) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleConfirmSubmit(e) {
    e.preventDefault();
    setLocalError("");

    if (txType !== "query") {
      if (customerMode === "existing" && !customerId) {
        setLocalError("Please select a customer or switch to '+ New customer'.");
        return;
      }
      if (customerMode === "new" && !newCustomerName.trim()) {
        setLocalError("Please enter the new customer's name.");
        return;
      }
    }

    let cleanedItems = [];
    if (txType === "order") {
      if (items.length === 0) {
        setLocalError("Add at least one item for an order.");
        return;
      }
      for (const it of items) {
        const qty = Number(it.qty);
        const total = it.line_total === "" ? NaN : Number(it.line_total);
        if (!it.name.trim() || !(qty > 0)) {
          setLocalError("Every item needs a name and quantity > 0.");
          return;
        }
        if (Number.isNaN(total) || total < 0) {
          setLocalError(`Enter the total price (₹) for "${it.name.trim()}" before saving.`);
          return;
        }
        cleanedItems.push({
          name: it.name.trim(),
          qty,
          unit: it.unit.trim() || "pcs",
          unit_price: Number((total / qty).toFixed(2)),
          line_total: Number(total.toFixed(2)),
        });
      }
    }

    let resolvedPayAmount = null;
    if (txType === "payment" || (txType === "order" && creditOrPaid === "partial")) {
      const p = Number(paymentAmount);
      if (!(p > 0)) {
        setLocalError("Enter a valid payment amount (> ₹0).");
        return;
      }
      resolvedPayAmount = Number(p.toFixed(2));
    } else if (txType === "order" && creditOrPaid === "paid") {
      resolvedPayAmount = Number(orderTotal.toFixed(2));
    }

    onConfirm({
      intake_id: intakeId,
      raw_text: extraction.raw_text,
      customer_id: customerMode === "existing" && customerId ? Number(customerId) : null,
      new_customer_name: customerMode === "new" ? newCustomerName.trim() : null,
      new_customer_phone: customerMode === "new" ? newCustomerPhone.trim() : null,
      type: txType,
      credit_or_paid: txType === "query" ? "n/a" : txType === "payment" ? "paid" : creditOrPaid,
      items: cleanedItems,
      payment_amount: resolvedPayAmount,
      note: note.trim(),
    });
  }

  return (
    <form
      onSubmit={handleConfirmSubmit}
      className="animate-fade-slide rounded-2xl border border-amber-200 bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
              <AlertCircle className="h-3 w-3" />
              Confirm Before Ledger
            </span>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 tabular-nums">
              Confidence {confidencePct}%
            </span>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-500">
              {extraction.extractor_mode || "parser"}
            </span>
          </div>
          <p className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-xs italic text-stone-700">
            &ldquo;{extraction.raw_text}&rdquo;
          </p>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={() => onDismiss(intakeId)}
            disabled={busy}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-600"
            title="Dismiss card"
          >
            <XCircle className="h-4 w-4" />
          </button>
        )}
      </div>

      {reasons.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {reasons.map((r) => (
            <span
              key={r}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900"
            >
              {REASON_LABELS[r] || r}
            </span>
          ))}
        </div>
      )}

      {extraction.candidate_customers && extraction.candidate_customers.length > 1 && (
        <div className="mt-3">
          <div className="text-[11px] font-semibold text-stone-600">Possible matches:</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {extraction.candidate_customers.map((cand) => (
              <button
                key={cand.id}
                type="button"
                onClick={() => {
                  setCustomerMode("existing");
                  setCustomerId(String(cand.id));
                }}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  customerMode === "existing" && customerId === String(cand.id)
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                }`}
              >
                {cand.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Entry Type
          </label>
          <select
            value={txType}
            onChange={(e) => setTxType(e.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
          >
            <option value="order">Order (Goods)</option>
            <option value="payment">Payment Received</option>
            <option value="query">Question / Note Only (No Ledger Write)</option>
          </select>
        </div>

        {txType === "order" && (
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Credit vs Paid
            </label>
            <select
              value={creditOrPaid}
              onChange={(e) => setCreditOrPaid(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
            >
              <option value="credit">Udhaar (Credit)</option>
              <option value="paid">Paid in Full</option>
              <option value="partial">Partial Payment + Udhaar</option>
            </select>
          </div>
        )}
      </div>

      {txType !== "query" && (
        <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Customer
            </span>
            <button
              type="button"
              onClick={() => setCustomerMode(customerMode === "existing" ? "new" : "existing")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {customerMode === "existing" ? "New customer" : "Pick existing"}
            </button>
          </div>

          {customerMode === "existing" ? (
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
            >
              <option value="">-- Select customer --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.balance > 0 ? `Owes ₹${c.balance}` : "Clear"})
                </option>
              ))}
            </select>
          ) : (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="Customer name"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
              />
              <input
                type="text"
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
                placeholder="Phone (auto-masked)"
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
              />
            </div>
          )}
        </div>
      )}

      {txType === "order" && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Items &amp; Total Price (₹)
            </span>
            <button
              type="button"
              onClick={addBlankItem}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add Item
            </button>
          </div>

          {items.map((it, idx) => (
            <div
              key={idx}
              className="grid grid-cols-12 items-center gap-1.5 rounded-xl border border-stone-100 bg-stone-50/60 p-2 sm:border-0 sm:bg-transparent sm:p-0"
            >
              <input
                type="text"
                value={it.name}
                onChange={(e) => updateItem(idx, "name", e.target.value)}
                placeholder="Item"
                className="col-span-10 rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-emerald-600 sm:col-span-5 sm:py-1.5"
              />
              <button
                type="button"
                onClick={() => removeItem(idx)}
                className="col-span-2 flex justify-center rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-rose-600 sm:order-last sm:col-span-1 sm:p-1.5"
                aria-label="Remove item"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <input
                type="number"
                step="any"
                min="0.01"
                value={it.qty}
                onChange={(e) => updateItem(idx, "qty", e.target.value)}
                placeholder="Qty"
                className="col-span-4 rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-sm tabular-nums outline-none focus:border-emerald-600 sm:col-span-2 sm:px-2 sm:py-1.5"
              />
              <input
                type="text"
                value={it.unit}
                onChange={(e) => updateItem(idx, "unit", e.target.value)}
                placeholder="Unit"
                className="col-span-4 rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-emerald-600 sm:col-span-2 sm:px-2 sm:py-1.5"
              />
              <input
                type="number"
                step="any"
                min="0"
                value={it.line_total}
                onChange={(e) => updateItem(idx, "line_total", e.target.value)}
                placeholder="₹ Total"
                className={`col-span-4 rounded-xl border px-2.5 py-2 text-sm tabular-nums outline-none focus:border-emerald-600 sm:col-span-2 sm:px-2 sm:py-1.5 ${
                  it.line_total === "" ? "border-amber-400 bg-amber-50/80" : "border-stone-300 bg-white"
                }`}
              />
            </div>
          ))}

          <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-700">
            <span>Calculated Order Total</span>
            <span className="text-sm tabular-nums text-stone-900">{formatINR(orderTotal)}</span>
          </div>
        </div>
      )}

      {(txType === "payment" || (txType === "order" && creditOrPaid === "partial")) && (
        <div className="mt-3">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Payment Received Now (₹)
          </label>
          <input
            type="number"
            step="any"
            min="0.01"
            value={paymentAmount}
            onChange={(e) => setPaymentAmount(e.target.value)}
            placeholder="e.g. 200"
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm tabular-nums outline-none focus:border-emerald-600"
          />
        </div>
      )}

      <div className="mt-3">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional khata note..."
          className="w-full rounded-xl border border-stone-200 px-3 py-1.5 text-xs text-stone-700 outline-none focus:border-emerald-600"
        />
      </div>

      {localError && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {localError}
        </div>
      )}

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setShowJson((v) => !v)}
          className="inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-stone-500 hover:bg-stone-100 hover:text-stone-800 sm:justify-start"
        >
          <Code2 className="h-3.5 w-3.5" />
          {showJson ? "Hide JSON" : "View Extracted JSON"}
        </button>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {onDismiss && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onDismiss(intakeId)}
              className="flex-1 rounded-xl border border-stone-200 px-3.5 py-2.5 text-xs font-semibold text-stone-600 hover:bg-stone-50 sm:flex-none sm:py-2"
            >
              Dismiss
            </button>
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60 sm:flex-none sm:py-2"
          >
            <CheckCircle2 className="h-4 w-4" />
            {busy
              ? "Saving..."
              : txType === "query"
              ? "Save Note to Memory"
              : "Confirm & Save to Khata"}
          </button>
        </div>
      </div>

      {showJson && (
        <pre className="mt-3 max-h-48 overflow-auto rounded-xl bg-stone-900 p-3 font-mono text-[11px] text-emerald-300">
          {JSON.stringify(extraction, null, 2)}
        </pre>
      )}
    </form>
  );
}
