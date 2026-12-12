import { useState } from "react";
import { BookOpenCheck, Lock, Store } from "lucide-react";
import { apiRequest } from "../api/client";

const DEMO_ACCOUNTS = [
  {
    email: "ramesh@kirana-demo.in",
    label: "Ramesh Kirana Store",
    desc: "8 customers • Space user_1",
  },
  {
    email: "sunita@provision-demo.in",
    label: "Sunita Provision Store",
    desc: "8 customers • Space user_2",
  },
];

export default function LoginScreen({ onSuccess }) {
  const [email, setEmail] = useState("ramesh@kirana-demo.in");
  const [password, setPassword] = useState("demo1234");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submitLogin(targetEmail, targetPassword) {
    setError("");
    setLoading(true);
    try {
      const user = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      onSuccess(user);
    } catch (err) {
      setError(err.message || "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitLogin(email, password);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-emerald-50 via-stone-50 to-stone-100 px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-lg sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-sm">
            <BookOpenCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-stone-900">DigiKhata</h1>
            <p className="text-xs text-stone-500">
              Digital Khata &amp; AI Memory for Neighbourhood Retail
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700">Shopkeeper Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              placeholder="ramesh@kirana-demo.in"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700">Password</label>
            <div className="relative mt-1.5">
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 pr-10 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              />
              <Lock className="absolute right-3 top-3 h-4 w-4 text-stone-400" />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-700 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Open My Khata"}
          </button>
        </form>

        <div className="mt-6 border-t border-stone-100 pt-5">
          <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            Demo Shopkeepers (Isolated Spaces)
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("demo1234");
                  submitLogin(acc.email, "demo1234");
                }}
                className="flex flex-col items-start rounded-xl border border-stone-200 bg-stone-50 p-3 text-left transition hover:border-emerald-400 hover:bg-emerald-50/50"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
                  <Store className="h-3.5 w-3.5 text-emerald-700" />
                  {acc.label}
                </div>
                <div className="mt-0.5 text-[11px] text-stone-500">{acc.desc}</div>
              </button>
            ))}
          </div>
          <p className="mt-3 text-center text-[11px] text-stone-400">
            Synthetic demo data only. Password: <code className="font-mono">demo1234</code>
          </p>
        </div>
      </div>
    </div>
  );
}
