import { useState } from "react";
import { ArrowLeft, BookOpenCheck, Lock, Sparkles, Store } from "lucide-react";
import { apiRequest } from "../api/client";
import { LanguageSwitcher, useLanguage } from "../i18n/LanguageContext";
import {
  getFirebaseFriendlyError,
  isFirebaseConfigured,
  registerWithFirebaseEmail,
  signInWithFirebaseEmail,
  signInWithGooglePopup,
  signOutFirebase,
} from "../lib/firebase";

const DEMO_EMAILS = new Set([
  "ramesh@kirana-demo.in",
  "sunita@provision-demo.in",
]);

function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.09.74-2.49 1.18-4.225 1.18-3.24 0-5.98-2.19-6.96-5.14H1.03v3.14C3.04 21.18 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.04 14.03a7.17 7.17 0 0 1 0-4.06V6.83H1.03a11.99 11.99 0 0 0 0 10.34l4.01-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.83c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.82 1.03 6.83l4.01 3.14c.98-2.95 3.72-5.14 6.96-5.14Z"
      />
    </svg>
  );
}

export default function LoginScreen({ onSuccess, onBackHome }) {
  const { t } = useLanguage();
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shopName, setShopName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function exchangeFirebaseToken(idToken, customShopName = "") {
    const user = await apiRequest("/api/auth/firebase", {
      method: "POST",
      body: JSON.stringify({
        id_token: idToken,
        shop_name: customShopName.trim() || null,
      }),
    });
    await onSuccess(user);
  }

  async function submitDemoLogin(targetEmail, targetPassword) {
    setError("");
    setLoading(true);
    try {
      await signOutFirebase().catch(() => {});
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

  async function handleGoogleLogin() {
    setError("");
    setLoading(true);
    try {
      const { idToken } = await signInWithGooglePopup();
      await exchangeFirebaseToken(idToken);
    } catch (err) {
      setError(getFirebaseFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();

    if (mode === "signin" && DEMO_EMAILS.has(normalizedEmail)) {
      await submitDemoLogin(normalizedEmail, password);
      return;
    }

    setError("");
    setLoading(true);
    try {
      if (isFirebaseConfigured) {
        if (mode === "signup") {
          const { idToken } = await registerWithFirebaseEmail(
            normalizedEmail,
            password,
            shopName
          );
          await exchangeFirebaseToken(idToken, shopName);
        } else {
          const { idToken } = await signInWithFirebaseEmail(
            normalizedEmail,
            password
          );
          await exchangeFirebaseToken(idToken);
        }
      } else {
        const user = await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: normalizedEmail, password }),
        });
        await onSuccess(user);
      }
    } catch (err) {
      setError(getFirebaseFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  function handleDemoShortcut(demoEmail = "ramesh@kirana-demo.in") {
    setMode("signin");
    setEmail(demoEmail);
    setPassword("demo1234");
    submitDemoLogin(demoEmail, "demo1234");
  }

  return (
    <div className="khata-ledger-bg flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-stone-200/90 bg-white/95 p-6 shadow-lg backdrop-blur-sm sm:p-8">
        <div className="mb-4 flex items-center justify-between gap-2">
          {onBackHome ? (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500 hover:text-stone-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("backHome")}
            </button>
          ) : (
            <span />
          )}
          <LanguageSwitcher compact />
        </div>

        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-sm">
            <BookOpenCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-stone-900">{t("appName")}</h1>
          <p className="mt-1 text-xs text-stone-500">
            {mode === "signup" ? t("createTitle") : t("signInTitle")}
          </p>
        </div>

        {isFirebaseConfigured && (
          <div className="mt-5">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-stone-300 bg-white py-2.5 text-sm font-semibold text-stone-800 shadow-xs transition hover:bg-stone-50 disabled:opacity-60"
            >
              <GoogleMark />
              {t("loginGoogle")}
            </button>

            <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-stone-400">
              <div className="h-px flex-1 bg-stone-200" />
              <span>{t("orEmail")}</span>
              <div className="h-px flex-1 bg-stone-200" />
            </div>
          </div>
        )}

        {isFirebaseConfigured && (
          <div className="grid grid-cols-2 rounded-xl bg-stone-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError("");
              }}
              className={`rounded-lg py-1.5 transition ${
                mode === "signin"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              {t("signInTab")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError("");
              }}
              className={`rounded-lg py-1.5 transition ${
                mode === "signup"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              {t("createAccountTab")}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === "signup" && (
            <div>
              <label className="block text-xs font-semibold text-stone-700">{t("shopNameLabel")}</label>
              <div className="relative mt-1.5">
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 pr-10 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  placeholder="e.g. Verma Kirana Store"
                />
                <Store className="absolute right-3 top-3 h-4 w-4 text-stone-400" />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-stone-700">{t("emailLabel")}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              placeholder={
                mode === "signup" ? "you@yourshop.in" : "ramesh@kirana-demo.in"
              }
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700">{t("passwordLabel")}</label>
            <div className="relative mt-1.5">
              <input
                type="password"
                required
                minLength={mode === "signup" ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 pr-10 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                placeholder={
                  mode === "signup"
                    ? "At least 6 characters"
                    : "Enter your password"
                }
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
            {loading
              ? mode === "signup"
                ? t("creatingAccount")
                : t("signingIn")
              : mode === "signup"
              ? t("createAccountBtn")
              : t("login")}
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
            {t("useDemoAccount")}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => handleDemoShortcut("sunita@provision-demo.in")}
            className="w-full text-center text-[11px] font-medium text-stone-500 hover:text-stone-800"
          >
            {t("switchSecondDemo")}
          </button>
        </div>
      </div>
    </div>
  );
}
