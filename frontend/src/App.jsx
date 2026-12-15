import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeftRight,
  BookOpenCheck,
  Bot,
  Brain,
  Cloud,
  LayoutDashboard,
  LogOut,
  MessageSquarePlus,
} from "lucide-react";
import { apiRequest } from "./api/client";
import { LanguageSwitcher, useLanguage } from "./i18n/LanguageContext";
import {
  signOutFirebase,
  subscribeToFirebaseAuth,
  syncDashboardToFirestore,
} from "./lib/firebase";
import LoginScreen from "./components/LoginScreen";
import ReminderModal from "./components/ReminderModal";
import StatusBanner from "./components/StatusBanner";
import AssistantPage from "./pages/AssistantPage";
import CustomerDetailPage from "./pages/CustomerDetailPage";
import DashboardPage from "./pages/DashboardPage";
import IntakePage from "./pages/IntakePage";
import LandingPage from "./pages/LandingPage";
import MemoryPage from "./pages/MemoryPage";

const NAV_ITEMS = [
  { id: "dashboard", path: "/dashboard", labelKey: "navDashboard", icon: LayoutDashboard },
  { id: "intake", path: "/intake", labelKey: "navIntake", icon: MessageSquarePlus },
  { id: "assistant", path: "/assistant", labelKey: "navAssistant", icon: Bot },
  { id: "memory", path: "/memory", labelKey: "navMemory", icon: Brain },
];

function parseRoute(pathname) {
  const clean = (pathname || "/").replace(/\/+$/, "") || "/";
  if (clean === "/") return { view: "landing" };
  if (clean === "/login") return { view: "login" };
  if (clean === "/dashboard") return { view: "dashboard" };
  if (clean === "/intake") return { view: "intake" };
  if (clean === "/assistant") return { view: "assistant" };
  if (clean === "/memory") return { view: "memory" };
  const custMatch = clean.match(/^\/customers\/(\d+)$/);
  if (custMatch) return { view: "customer", customerId: Number(custMatch[1]) };
  return { view: "unknown" };
}

export default function App() {
  const { lang, t } = useLanguage();
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [user, setUser] = useState(null);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [cloudSync, setCloudSync] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [reminder, setReminder] = useState(null);
  const [warning, setWarning] = useState("");
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState("");

  const navigate = useCallback((to, { replace = false } = {}) => {
    if (window.location.pathname !== to) {
      if (replace) {
        window.history.replaceState({}, "", to);
      } else {
        window.history.pushState({}, "", to);
      }
    }
    setPathname(to);
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    return subscribeToFirebaseAuth((fbUser) => {
      setFirebaseUser(fbUser);
    });
  }, []);

  useEffect(() => {
    if (!user || !firebaseUser?.uid || !dashboard) {
      setCloudSync(null);
      return;
    }
    let cancelled = false;
    syncDashboardToFirestore(firebaseUser.uid, user, dashboard).then((res) => {
      if (cancelled) return;
      if (res.synced) {
        setCloudSync({ status: "synced", label: "Firestore synced" });
      } else if (res.reason && res.reason !== "not_signed_in") {
        setCloudSync({ status: "notice", label: "Firestore setup pending" });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dashboard, user, firebaseUser?.uid]);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await apiRequest("/api/dashboard");
      setDashboard(data);
    } catch (err) {
      if (err.status === 401) {
        setUser(null);
      }
    }
  }, []);

  useEffect(() => {
    apiRequest("/api/auth/session")
      .then((res) => {
        if (res?.authenticated && res.user) {
          setUser(res.user);
          return loadDashboard();
        }
        setUser(null);
        return null;
      })
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, [loadDashboard]);

  const route = parseRoute(pathname);

  // Redirect guards based on auth state
  useEffect(() => {
    if (checkingAuth) return;
    if (!user) {
      if (route.view !== "landing" && route.view !== "login") {
        navigate(route.view === "unknown" ? "/" : "/login", { replace: true });
      }
    } else {
      if (route.view === "login" || route.view === "unknown") {
        navigate("/dashboard", { replace: true });
      }
    }
  }, [checkingAuth, user, route.view, navigate]);

  async function handleLoginSuccess(loggedInUser) {
    setUser(loggedInUser);
    setWarning("");
    await loadDashboard();
    navigate("/dashboard");
  }

  async function handleTryDemo() {
    setDemoError("");
    setDemoLoading(true);
    try {
      await signOutFirebase().catch(() => {});
      const demoUser = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "ramesh@kirana-demo.in",
          password: "demo1234",
        }),
      });
      await handleLoginSuccess(demoUser);
    } catch (err) {
      setDemoError(err.message || "Could not start demo.");
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleLogout() {
    try {
      await Promise.allSettled([
        apiRequest("/api/auth/logout", { method: "POST" }),
        signOutFirebase(),
      ]);
    } finally {
      setUser(null);
      setDashboard(null);
      setCloudSync(null);
      navigate("/login");
    }
  }

  async function handleSwitchDemoShop() {
    const targetEmail =
      user?.email === "ramesh@kirana-demo.in"
        ? "sunita@provision-demo.in"
        : "ramesh@kirana-demo.in";
    try {
      await signOutFirebase().catch(() => {});
      const nextUser = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail, password: "demo1234" }),
      });
      await handleLoginSuccess(nextUser);
    } catch (err) {
      setWarning(err.message);
    }
  }

  async function handleOpenReminder(customerId, targetLang = lang) {
    try {
      const q = encodeURIComponent(targetLang || "hi");
      const res = await apiRequest(`/api/customers/${customerId}/reminder?lang=${q}`);
      if (res.memory_warning) setWarning(res.memory_warning);
      setReminder(res);
    } catch (err) {
      setWarning(err.message);
    }
  }

  if (checkingAuth) {
    return (
      <div className="khata-ledger-bg flex min-h-screen items-center justify-center text-xs text-stone-500">
        {t("loadingApp")}
      </div>
    );
  }

  if (route.view === "landing") {
    return (
      <LandingPage
        onTryDemo={handleTryDemo}
        onGoLogin={() => navigate(user ? "/dashboard" : "/login")}
        demoLoading={demoLoading}
        demoError={demoError}
      />
    );
  }

  if (!user || route.view === "login") {
    return (
      <LoginScreen
        onSuccess={handleLoginSuccess}
        onBackHome={() => navigate("/")}
      />
    );
  }

  const customers = dashboard?.customers || [];
  const pendingCount = dashboard?.summary?.pending_confirmations || 0;
  const activeTab =
    route.view === "intake" || route.view === "assistant" || route.view === "memory"
      ? route.view
      : route.view === "dashboard"
      ? "dashboard"
      : null;

  return (
    <div className="khata-ledger-bg min-h-screen overflow-x-hidden pb-24 md:flex md:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-stone-200 bg-white p-4 md:flex">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="flex items-center gap-2.5 px-2 py-1 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-stone-900">DigiKhata</div>
            <div className="truncate text-[11px] text-stone-500">{user.shop_name}</div>
          </div>
        </button>

        <nav className="mt-6 flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-50 text-emerald-800"
                    : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {t(item.labelKey)}
                </span>
                {item.id === "intake" && pendingCount > 0 && (
                  <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-stone-950">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-stone-100 pt-3 space-y-2">
          <div className="px-1">
            <LanguageSwitcher />
          </div>
          <div className="px-2 pb-1 text-[11px] text-stone-500">
            <div className="truncate font-semibold text-stone-800">{user.name}</div>
            <div className="truncate font-mono text-[10px]">space: user_{user.id}</div>
            {cloudSync && (
              <div
                className={`mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                  cloudSync.status === "synced"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                <Cloud className="h-3 w-3" />
                {cloudSync.label}
              </div>
            )}
          </div>
          {(user.email === "ramesh@kirana-demo.in" || user.email === "sunita@provision-demo.in") && (
            <button
              type="button"
              onClick={handleSwitchDemoShop}
              className="flex w-full items-center gap-2 rounded-xl bg-stone-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Switch to {user.id === 1 ? "Sunita (user_2)" : "Ramesh (user_1)"}
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
          >
            <LogOut className="h-4 w-4" />
            {t("logout")}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-stone-200 bg-white/95 px-3 py-2.5 backdrop-blur md:hidden">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <BookOpenCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold leading-tight text-stone-900">
                {user.shop_name}
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[10px] text-stone-400">
                <span className="truncate">space: user_{user.id}</span>
                {cloudSync && (
                  <Cloud
                    className={`h-3 w-3 shrink-0 ${
                      cloudSync.status === "synced" ? "text-emerald-600" : "text-amber-500"
                    }`}
                  />
                )}
              </div>
            </div>
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            <LanguageSwitcher compact />
            {(user.email === "ramesh@kirana-demo.in" || user.email === "sunita@provision-demo.in") && (
              <button
                type="button"
                onClick={handleSwitchDemoShop}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800"
                title="Switch demo shopkeeper"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>{user.id === 1 ? "user_2" : "user_1"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-stone-200 p-2 text-stone-600 hover:bg-stone-100"
              title="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 p-3 sm:p-6">
          <StatusBanner message={warning} onDismiss={() => setWarning("")} />

          {route.view === "customer" ? (
            <CustomerDetailPage
              customerId={route.customerId}
              firebaseUid={firebaseUser?.uid || null}
              onBack={() => navigate("/dashboard")}
              onOpenReminder={handleOpenReminder}
              onChanged={loadDashboard}
              onWarning={setWarning}
            />
          ) : route.view === "intake" ? (
            <IntakePage
              customers={customers}
              onConfirmed={loadDashboard}
              onWarning={setWarning}
            />
          ) : route.view === "assistant" ? (
            <AssistantPage onWarning={setWarning} />
          ) : route.view === "memory" ? (
            <MemoryPage
              firebaseUid={firebaseUser?.uid || null}
              onDataCleared={loadDashboard}
              onWarning={setWarning}
            />
          ) : (
            <DashboardPage
              dashboard={dashboard}
              onOpenCustomer={(id) => navigate(`/customers/${id}`)}
              onOpenReminder={handleOpenReminder}
              onGoIntake={() => navigate("/intake")}
              onRefresh={loadDashboard}
              onWarning={setWarning}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              className={`flex min-w-0 flex-col items-center justify-center px-1 py-2 text-[11px] font-semibold ${
                active ? "text-emerald-700" : "text-stone-500"
              }`}
            >
              <span className="relative inline-flex">
                <Icon className="h-5 w-5" />
                {item.id === "intake" && pendingCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 rounded-full bg-amber-400 px-1.5 text-[9px] font-bold leading-4 text-stone-950">
                    {pendingCount}
                  </span>
                )}
              </span>
              <span className="mt-0.5 truncate max-w-full">{t(item.labelKey)}</span>
            </button>
          );
        })}
      </nav>

      <ReminderModal
        reminder={reminder}
        onChangeLanguage={(cid, nextLang) => handleOpenReminder(cid, nextLang)}
        onClose={() => setReminder(null)}
      />
    </div>
  );
}
