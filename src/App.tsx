import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { Transaction } from "@shared/types";
import { AteqoChatDrawer } from "@/components/chat/AteqoChatDrawer";
import { AppShell } from "@/components/layout/AppShell";
import type { AteqoTab } from "@/components/layout/BottomNav";
import type { ToastItem } from "@/components/layout/ToastHost";
import {
  ManualEntrySheet,
  type ManualEntryTab,
} from "@/components/transactions/ManualEntrySheet";
import { AteqoEmblemIcon } from "@/components/ui/AnimatedIcons";
import { TransferSheet } from "@/components/wallets/TransferSheet";
import { useAteqoData } from "@/hooks/useAteqoData";
import {
  attachReminderActionListener,
  isNativeApp,
  loadReminderConfig,
  syncHourlyReminders,
} from "@/services/hourlyReminders";
import {
  checkAndDownloadOtaUpdate,
  notifyOtaAppReady,
} from "@/services/otaUpdater";
import HomePage from "@/pages/HomePage";
import LedgerPage from "@/pages/LedgerPage";
import PlanningPage from "@/pages/PlanningPage";
import ReportsPage from "@/pages/ReportsPage";
import SettingsPage from "@/pages/SettingsPage";

export function App() {
  const {
    ready,
    error,
    workspaces,
    wallets,
    walletBalances,
    categories,
    counterparties,
    settings,
    activeWorkspaceId,
  } = useAteqoData();

  const [activeTab, setActiveTab] = useState<AteqoTab>("home");
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const [manualEntry, setManualEntry] = useState<{
    open: boolean;
    defaultTab: ManualEntryTab;
    editingTransaction?: Transaction | null;
  }>({ open: false, defaultTab: "expense", editingTransaction: null });

  const [transferSheet, setTransferSheet] = useState<{
    open: boolean;
    fromWalletId?: string;
  }>({ open: false });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, undoAction?: () => Promise<void>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, undoAction }]);
      const duration = undoAction ? 7500 : 4200;
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, duration);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const openAssistantTab = useCallback(() => {
    setActiveTab("assistant");
  }, []);

  const openManualEntry = useCallback((defaultTab: ManualEntryTab = "expense") => {
    setManualEntry({ open: true, defaultTab, editingTransaction: null });
  }, []);

  const openEditTransaction = useCallback((tx: Transaction) => {
    const defaultTab: ManualEntryTab =
      tx.type === "income" || tx.type === "debt_settlement_in"
        ? "income"
        : tx.type === "transfer"
          ? "transfer"
          : tx.type === "debt_receivable" || tx.type === "debt_payable"
            ? "debt"
            : "expense";
    setManualEntry({ open: true, defaultTab, editingTransaction: tx });
  }, []);

  const openTransfer = useCallback((fromWalletId?: string) => {
    setTransferSheet({ open: true, fromWalletId });
  }, []);

  useEffect(() => {
    void notifyOtaAppReady();
  }, []);

  useEffect(() => {
    if (!ready || !isNativeApp()) return;

    const cfg = loadReminderConfig();
    void syncHourlyReminders(cfg, { requestPermissionIfNeeded: true });

    const runOtaCheck = () => {
      void checkAndDownloadOtaUpdate({ applyImmediately: false }).then((res) => {
        if (res.status === "updated") {
          notify("تم تحميل تحديث جديد لعتيقو، وهيتم تطبيقه تلقائياً في الفتحة الجاية");
        }
      });
    };
    runOtaCheck();

    let detach = () => {};
    void attachReminderActionListener(() => {
      setActiveTab("home");
      setManualEntry({ open: true, defaultTab: "expense" });
    }).then((cleanup) => {
      detach = cleanup;
    });

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncHourlyReminders(loadReminderConfig(), {
          requestPermissionIfNeeded: false,
        });
        runOtaCheck();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      detach();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [ready, notify]);

  if (!ready) {
    return (
      <div
        dir="rtl"
        className="min-h-dvh bg-canvas text-ink flex flex-col items-center justify-center gap-4 p-6"
      >
        <div className="w-14 h-14 rounded-2xl bg-brand text-[#FAF9F5] flex items-center justify-center shadow-[0_12px_28px_rgba(22,66,60,0.2)]">
          <AteqoEmblemIcon size={30} animated className="w-7 h-7" />
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
          <Loader2 className="w-4 h-4 text-brand animate-spin" />
          <span>جاري تجهيز عتيقو...</span>
        </div>
        {error && (
          <p className="text-[13px] text-expense bg-expense-soft border border-expense/25 px-4 py-2.5 rounded-xl max-w-sm text-center">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <AppShell
      workspaces={workspaces}
      activeWorkspaceId={activeWorkspaceId}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onOpenManualEntry={() => openManualEntry("expense")}
      onOpenChat={openAssistantTab}
      toasts={toasts}
      onDismissToast={dismissToast}
      onKeyboardChange={setKeyboardOpen}
    >
      {activeTab === "home" && (
        <HomePage
          keyboardOpen={keyboardOpen}
          onOpenManualEntry={openManualEntry}
          onEditTransaction={openEditTransaction}
          onOpenTransfer={openTransfer}
          onOpenChat={openAssistantTab}
          onNavigateLedger={() => setActiveTab("ledger")}
          onNavigateReports={() => setActiveTab("reports")}
          onNotify={notify}
        />
      )}

      {activeTab === "ledger" && (
        <LedgerPage
          onOpenManualEntry={openManualEntry}
          onEditTransaction={openEditTransaction}
          onNotify={notify}
        />
      )}

      {activeTab === "assistant" && (
        <AteqoChatDrawer
          open
          embedded
          onClose={() => setActiveTab("home")}
          onNotify={notify}
        />
      )}

      {activeTab === "planning" && <PlanningPage onNotify={notify} />}

      {activeTab === "reports" && <ReportsPage onNotify={notify} />}

      {activeTab === "settings" && <SettingsPage onNotify={notify} />}

      <ManualEntrySheet
        open={manualEntry.open}
        defaultTab={manualEntry.defaultTab}
        editingTransaction={manualEntry.editingTransaction}
        onClose={() =>
          setManualEntry((prev) => ({ ...prev, open: false, editingTransaction: null }))
        }
        workspaces={workspaces}
        wallets={wallets}
        categories={categories}
        counterparties={counterparties}
        activeWorkspaceId={activeWorkspaceId}
        defaultWalletId={settings.defaultWalletId}
        onNotify={notify}
      />

      <TransferSheet
        open={transferSheet.open}
        onClose={() => setTransferSheet({ open: false })}
        wallets={wallets}
        walletBalances={walletBalances}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        initialFromWalletId={transferSheet.fromWalletId}
        onNotify={notify}
      />
    </AppShell>
  );
}

export default App;
