import { useMemo, useState } from "react";
import {
  ArrowRight,
  BellRing,
  Clock,
  MessageSquarePlus,
  Plus,
  Search,
  ShoppingBag,
  Users,
} from "lucide-react";
import { apiRequest, formatDateTime, formatINR } from "../api/client";
import StatCard from "../components/StatCard";

export default function DashboardPage({
  dashboard,
  onOpenCustomer,
  onOpenReminder,
  onGoIntake,
  onRefresh,
  onWarning,
}) {
  const [search, setSearch] = useState("");
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [formError, setFormError] = useState("");

  const summary = dashboard?.summary || {};
  const customers = dashboard?.customers || [];
  const todayOrders = dashboard?.today_orders || [];

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const hay = [c.name, ...(c.aliases || []), c.phone_masked].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [customers, search]);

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
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="Total Udhaar"
          value={formatINR(summary.total_outstanding)}
          sublabel={`${summary.customers_with_dues || 0} customers owe`}
          tone={summary.total_outstanding > 0 ? "amber" : "emerald"}
        />
        <StatCard
          label="Overdue 14d+"
          value={String(summary.overdue_14d_count || 0)}
          sublabel="Need polite reminder"
          tone={summary.overdue_14d_count > 0 ? "rose" : "neutral"}
        />
        <StatCard
          label="Today's Orders"
          value={String(summary.today_orders_count || 0)}
          sublabel={formatINR(summary.today_orders_value)}
          tone="neutral"
        />
        <StatCard
          label="Today Collected"
          value={formatINR(summary.today_collections)}
          sublabel="Cash & UPI entries"
          tone="emerald"
        />
      </div>

      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
        <div>
          <div className="text-xs font-bold text-emerald-950">New WhatsApp / SMS order?</div>
          <div className="text-[11px] text-emerald-800">
            Paste customer messages to extract items, udhaar, or payments automatically.
          </div>
        </div>
        <button
          type="button"
          onClick={onGoIntake}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800"
        >
          <MessageSquarePlus className="h-4 w-4" />
          Paste Message
          {summary.pending_confirmations > 0 && (
            <span className="ml-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-stone-950">
              {summary.pending_confirmations}
            </span>
          )}
        </button>
      </div>

      {/* Who Owes What */}
      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 p-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-stone-900">Who Owes What (Sorted)</h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer..."
                className="w-40 rounded-xl border border-stone-200 py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-emerald-600 sm:w-52"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowAddCustomer((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </div>

        {showAddCustomer && (
          <form onSubmit={handleCreateCustomer} className="border-b border-stone-100 bg-stone-50 p-4 space-y-2.5">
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
            No customers found. Add a customer, confirm a message, or restore demo data in Memory settings.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {filteredCustomers.map((c) => {
              const isOverdue =
                c.balance > 0 && c.days_since_last_payment != null && c.days_since_last_payment >= 14;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 p-3.5 transition hover:bg-stone-50/80 sm:px-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenCustomer(c.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-stone-900">{c.name}</span>
                      {isOverdue && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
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

                  <div className="flex items-center gap-2">
                    {c.balance > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenReminder(c.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                        title="Draft polite payment reminder"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Remind</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenCustomer(c.id)}
                      className="flex items-center gap-1.5 rounded-xl px-2 py-1 text-right hover:bg-stone-100"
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
                          {c.balance > 0 ? formatINR(c.balance) : c.balance < 0 ? `Adv ${formatINR(Math.abs(c.balance))}` : "Clear"}
                        </div>
                        <div className="text-[10px] text-stone-400">
                          {c.balance > 0 ? "udhaar" : "settled"}
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-stone-400" />
                    </button>
                  </div>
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
            <h2 className="text-sm font-bold text-stone-900">Today&apos;s Orders</h2>
          </div>
          <span className="text-xs font-medium text-stone-500">
            {todayOrders.length} {todayOrders.length === 1 ? "order" : "orders"}
          </span>
        </div>

        {todayOrders.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            No orders confirmed today yet. Paste a WhatsApp/SMS order in Intake!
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
    </div>
  );
}
