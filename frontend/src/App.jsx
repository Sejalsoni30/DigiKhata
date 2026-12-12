import { useCallback, useEffect, useState } from "react";
import {
  BookOpenCheck,
  Bot,
  Brain,
  LayoutDashboard,
  LogOut,
  MessageSquarePlus,
} from "lucide-react";
import { apiRequest } from "./api/client";
import LoginScreen from "./components/LoginScreen";
import ReminderModal from "./components/ReminderModal";
import StatusBanner from "./components/StatusBanner";
import AssistantPage from "./pages/AssistantPage";
import CustomerDetailPage from "./pages/CustomerDetailPage";
import DashboardPage from "./pages/DashboardPage";
import IntakePage from "./pages/IntakePage";
import MemoryPage from "./pages/MemoryPage";

const NAV_ITEMS = [
  { id: "dashboard", label: "Khata", icon: LayoutDashboard },
  { id: "intake", label: "Intake", icon: MessageSquarePlus },
  { id: "assistant", label: "Ask AI", icon: Bot },
  { id: "memory", label: "Memory", icon: Brain },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState("dashboard");
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [reminder, setReminder] = useState(null);
  const [warning, setWarning] = useState("");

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
    apiRequest("/api/auth/me")
      .then((u) => {
        setUser(u);
        return loadDashboard();
      })
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, [loadDashboard]);

  async function handleLoginSuccess(loggedInUser) {
    setUser(loggedInUser);
    setSelectedCustomerId(null);
    setTab("dashboard");
    setWarning("");
    await loadDashboard();
  }

  async function handleLogout() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setDashboard(null);
      setSelectedCustomerId(null);
    }
  }

  async function handleOpenReminder(customerId) {
    try {
      const res = await apiRequest(`/api/customers/${customerId}/reminder`);
      if (res.memory_warning) setWarning(res.memory_warning);
      setReminder(res);
    } catch (err) {
      setWarning(err.message);
    }
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 text-xs text-stone-500">
        Loading DigiKhata...
      </div>
    );
  }

  if (!user) {
    return <LoginScreen onSuccess={handleLoginSuccess} />;
  }

  const customers = dashboard?.customers || [];
  const pendingCount = dashboard?.summary?.pending_confirmations || 0;

  return (
    <div className="min-h-screen bg-stone-50 pb-20 md:flex md:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-stone-200 bg-white p-4 md:flex">
        <div className="flex items-center gap-2.5 px-2 py-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-stone-900">DigiKhata</div>
            <div className="truncate text-[11px] text-stone-500">{user.shop_name}</div>
          </div>
        </div>

        <nav className="mt-6 flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id && !selectedCustomerId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedCustomerId(null);
                  setTab(item.id);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-50 text-emerald-800"
                    : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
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

        <div className="border-t border-stone-100 pt-3">
          <div className="px-2 pb-2 text-[11px] text-stone-500">
            <div className="truncate font-semibold text-stone-800">{user.name}</div>
            <div className="truncate font-mono text-[10px]">space: user_{user.id}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
          >
            <LogOut className="h-4 w-4" />
            Switch / Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <BookOpenCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold leading-tight text-stone-900">{user.shop_name}</div>
              <div className="font-mono text-[10px] text-stone-400">space: user_{user.id}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-stone-200 p-2 text-stone-600 hover:bg-stone-100"
            title="Logout"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 p-4 sm:p-6">
          <StatusBanner message={warning} onDismiss={() => setWarning("")} />

          {selectedCustomerId ? (
            <CustomerDetailPage
              customerId={selectedCustomerId}
              onBack={() => setSelectedCustomerId(null)}
              onOpenReminder={handleOpenReminder}
              onChanged={loadDashboard}
              onWarning={setWarning}
            />
          ) : tab === "dashboard" ? (
            <DashboardPage
              dashboard={dashboard}
              onOpenCustomer={(id) => setSelectedCustomerId(id)}
              onOpenReminder={handleOpenReminder}
              onGoIntake={() => setTab("intake")}
              onRefresh={loadDashboard}
              onWarning={setWarning}
            />
          ) : tab === "intake" ? (
            <IntakePage
              customers={customers}
              onConfirmed={loadDashboard}
              onWarning={setWarning}
            />
          ) : tab === "assistant" ? (
            <AssistantPage onWarning={setWarning} />
          ) : (
            <MemoryPage onDataCleared={loadDashboard} onWarning={setWarning} />
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-stone-200 bg-white md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id && !selectedCustomerId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedCustomerId(null);
                setTab(item.id);
              }}
              className={`relative flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold ${
                active ? "text-emerald-700" : "text-stone-500"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="mt-0.5">{item.label}</span>
              {item.id === "intake" && pendingCount > 0 && (
                <span className="absolute right-4 top-1.5 rounded-full bg-amber-400 px-1.5 text-[9px] font-bold text-stone-950">
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <ReminderModal reminder={reminder} onClose={() => setReminder(null)} />
    </div>
  );
}
