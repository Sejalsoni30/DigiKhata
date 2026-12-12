import { useState } from "react";
import { ArrowLeft, BookOpenCheck, Lock, Sparkles } from "lucide-react";
import { apiRequest } from "../api/client";

export default function LoginScreen({ onSuccess, onBackHome }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      await onSuccess(user);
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

  function handleDemoShortcut(demoEmail = "ramesh@kirana-demo.in") {
    setEmail(demoEmail);
    setPassword("demo1234");
    submitLogin(demoEmail, "demo1234");
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-md sm:p-8">
        {onBackHome && (
          <button
            type="button"
            onClick={onBackHome}
            className="mb-4 inline-flex items-center gap-1 text-xs font-semibold text-stone-500 hover:text-stone-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to home
          </button>
        )}

        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-sm">
            <BookOpenCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-stone-900">DigiKhata</h1>
          <p className="mt-1 text-xs text-stone-500">Sign in to manage your shop khata</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700">Email</label>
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
                placeholder="Enter your password"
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
            {loading ? "Signing in..." : "Login"}
          </button>
        </form>

        <div className="mt-5 border-t border-stone-100 pt-5 space-y-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleDemoShortcut("ramesh@kirana-demo.in")}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Use demo account
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => handleDemoShortcut("sunita@provision-demo.in")}
            className="w-full text-center text-[11px] font-medium text-stone-500 hover:text-stone-800"
          >
            Or switch to 2nd demo shopkeeper (Sunita Provision Store)
          </button>
        </div>
      </div>
    </div>
  );
}
