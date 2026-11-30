import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type {
  AIParseContextPayload,
  AIParseResponse,
  EntrySource,
  Transaction,
} from "@shared/types";
import { AppShell } from "@/components/layout/AppShell";
import type { AteqoTab } from "@/components/layout/BottomNav";
import type { ToastItem } from "@/components/layout/ToastHost";
import type { ManualEntryTab } from "@/components/transactions/ManualEntrySheet";
import { AteqoEmblemIcon } from "@/components/ui/AnimatedIcons";
import { ateqoRepo } from "@/db/repository";
import { useAteqoData } from "@/hooks/useAteqoData";
import {
  attachReminderActionListener,
  consumeCloudOverlayRecordLaunch,
  createMessengerReminderPayload,
  dismissDeliveredReminderNotifications,
  findDeliveredReminderNotification,
  isDueForForegroundCheckIn,
  isNativeApp,
  loadPendingReminder,
  loadReminderConfig,
  markReminderResolvedNow,
  savePendingReminder,
  syncHourlyReminders,
  type PendingMessengerReminder,
} from "@/services/hourlyReminders";
import {
  checkAndDownloadOtaUpdate,
  notifyOtaAppReady,
} from "@/services/otaUpdater";
import AteqoChatDrawer from "@/components/chat/AteqoChatDrawer";
import HomePage from "@/pages/HomePage";

const LedgerPage = lazy(() => import("@/pages/LedgerPage"));
const PlanningPage = lazy(() => import("@/pages/PlanningPage"));
const ReportsPage = lazy(() => import("@/pages/ReportsPage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const ManualEntrySheet = lazy(() =>
  import("@/components/transactions/ManualEntrySheet").then((m) => ({
    default: m.ManualEntrySheet,
  }))
);
const TransferSheet = lazy(() =>
  import("@/components/wallets/TransferSheet").then((m) => ({
    default: m.TransferSheet,
  }))
);
const DraftReviewDrawer = lazy(() =>
  import("@/components/voice/DraftReviewDrawer").then((m) => ({
    default: m.DraftReviewDrawer,
  }))
);
const MessengerReminderPopup = lazy(
  () => import("@/components/reminders/MessengerReminderPopup")
);

function TabFallback() {
  return (
    <div className="flex items-center justify-center py-16 text-ink-muted">
      <Loader2 className="w-5 h-5 text-brand animate-spin" />
    </div>
  );
}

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

  const [manualEntry, setManualEntry] = useState<{
    open: boolean;
    defaultTab: ManualEntryTab;
    editingTransaction?: Transaction | null;
  }>({ open: false, defaultTab: "expense", editingTransaction: null });

  const [transferSheet, setTransferSheet] = useState<{
    open: boolean;
    fromWalletId?: string;
  }>({ open: false });

  // Persistent Messenger-style check-in popup (cannot dismiss unless user records or clicks No)
  const [pendingReminder, setPendingReminder] = useState<PendingMessengerReminder | null>(() =>
    loadPendingReminder()
  );
  const [reminderMinimized, setReminderMinimized] = useState(false);
  const [reminderReview, setReminderReview] = useState<{
    open: boolean;
    response: AIParseResponse | null;
    source: EntrySource;
  }>({ open: false, response: null, source: "voice" });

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

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId),
    [workspaces, activeWorkspaceId]
  );

  const buildGlobalAIContext = useCallback((): AIParseContextPayload => {
    return {
      activeWorkspaceId,
      activeWorkspaceName: activeWorkspace?.name ?? "الكل",
      workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug })),
      wallets: wallets.map((w) => ({ id: w.id, name: w.name, type: w.type })),
      categories: categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
      clientNowISO: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  }, [activeWorkspaceId, activeWorkspace?.name, workspaces, wallets, categories]);

  const resolvePendingReminder = useCallback(() => {
    const notifId = pendingReminder?.notificationId;
    markReminderResolvedNow();
    setPendingReminder(null);
    setReminderMinimized(false);
    void dismissDeliveredReminderNotifications(notifId);
  }, [pendingReminder?.notificationId]);

  const triggerMessengerPopup = useCallback((custom?: Partial<PendingMessengerReminder>) => {
    const payload = createMessengerReminderPayload(custom);
    savePendingReminder(payload);
    setPendingReminder(payload);
    setReminderMinimized(false);
  }, []);

  const handleReminderParsed = useCallback(
    async (response: AIParseResponse, source: EntrySource) => {
      if (response.drafts.length === 0) {
        notify(response.assistantReply || "مفيش مبلغ واضح، جرب تاني.");
        return;
      }

      const canAutoSave =
        settings.autoSaveVoice &&
        response.drafts.every((d) => !d.needsClarification && d.amount > 0);

      if (canAutoSave) {
        const fallbackWs =
          activeWorkspaceId !== "all"
            ? activeWorkspaceId
            : workspaces[0]?.id || "ws-personal";
        const result = await ateqoRepo.addDraftTransactions(response.drafts, {
          fallbackWorkspaceId: fallbackWs,
          fallbackWalletId: settings.defaultWalletId || wallets[0]?.id || "wal-cash",
          source,
          transcript: response.transcript,
        });
        resolvePendingReminder();
        notify(
          `اتسجّلت ${result.transactions.length} ${
            result.transactions.length === 1 ? "معاملة" : "معاملات"
          }`,
          async () => {
            await ateqoRepo.deleteTransactionsBatch(result.createdIds);
          }
        );
        return;
      }

      // Collapse Messenger popup into floating Chat Head while reviewing draft
      setReminderMinimized(true);
      setReminderReview({ open: true, response, source });
    },
    [
      settings.autoSaveVoice,
      settings.defaultWalletId,
      activeWorkspaceId,
      workspaces,
      wallets,
      resolvePendingReminder,
      notify,
    ]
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

  // Native Android reminders + OTA updates + foreground interval check-in
  useEffect(() => {
    if (!ready) return;

    const checkInAppInterval = () => {
      if (loadPendingReminder()) return;
      const cfg = loadReminderConfig();
      if (isDueForForegroundCheckIn(cfg)) {
        triggerMessengerPopup();
      }
    };

    const intervalTimer = window.setInterval(checkInAppInterval, 60_000);

    if (!isNativeApp()) {
      return () => {
        window.clearInterval(intervalTimer);
      };
    }

    const cfg = loadReminderConfig();
    void syncHourlyReminders(cfg, { requestPermissionIfNeeded: true });

    const checkDeliveredNative = () => {
      void consumeCloudOverlayRecordLaunch().then((openRecord) => {
        if (openRecord) {
          triggerMessengerPopup({ autoExpandRecord: true });
        }
      });
      void findDeliveredReminderNotification().then((delivered) => {
        if (delivered) {
          savePendingReminder(delivered);
          setPendingReminder(delivered);
          setReminderMinimized(false);
        }
      });
    };
    checkDeliveredNative();

    const runOtaCheck = () => {
      void checkAndDownloadOtaUpdate({ applyImmediately: false }).then((res) => {
        if (res.status === "updated") {
          notify("تم تحميل تحديث جديد لعتيقو، وهيتم تطبيقه تلقائياً في الفتحة الجاية");
        }
      });
    };
    runOtaCheck();

    let detach = () => {};
    void attachReminderActionListener({
      onShowPopup: (reminder) => {
        setPendingReminder(reminder);
        setReminderMinimized(false);
      },
      onDeclined: () => {
        setPendingReminder(null);
        setReminderMinimized(false);
      },
    }).then((cleanup) => {
      detach = cleanup;
    });

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncHourlyReminders(loadReminderConfig(), {
          requestPermissionIfNeeded: false,
        });
        checkDeliveredNative();
        checkInAppInterval();
        runOtaCheck();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(intervalTimer);
      detach();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [ready, notify, triggerMessengerPopup]);

  if (!ready) {
    return (
      <div
        dir="rtl"
        className="min-h-dvh bg-canvas text-ink flex flex-col items-center justify-center gap-4 p-6"
      >
        <div className="w-14 h-14 rounded-2xl bg-brand text-brand-fg flex items-center justify-center shadow-[0_12px_28px_rgba(0,0,0,0.16)]">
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
    >
      {activeTab === "home" && (
        <HomePage
          onEditTransaction={openEditTransaction}
          onOpenTransfer={openTransfer}
          onOpenChat={openAssistantTab}
          onNavigateLedger={() => setActiveTab("ledger")}
          onNavigateReports={() => setActiveTab("reports")}
          onNotify={notify}
        />
      )}

      {activeTab !== "home" && (
        <Suspense fallback={<TabFallback />}>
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
              onEditTransaction={openEditTransaction}
              onClose={() => setActiveTab("home")}
              onNotify={notify}
            />
          )}

          {activeTab === "planning" && <PlanningPage onNotify={notify} />}

          {activeTab === "reports" && <ReportsPage onNotify={notify} />}

          {activeTab === "settings" && (
            <SettingsPage
              onNotify={notify}
              onPreviewMessengerReminder={() => triggerMessengerPopup()}
            />
          )}
        </Suspense>
      )}

      {manualEntry.open && (
        <Suspense fallback={null}>
          <ManualEntrySheet
            open={manualEntry.open}
            defaultTab={manualEntry.defaultTab}
            editingTransaction={manualEntry.editingTransaction}
            onSaved={() => {
              if (pendingReminder?.active) {
                resolvePendingReminder();
              }
            }}
            onClose={() => {
              setManualEntry((prev) => ({ ...prev, open: false, editingTransaction: null }));
              if (loadPendingReminder()?.active) {
                setReminderMinimized(false);
              }
            }}
            workspaces={workspaces}
            wallets={wallets}
            categories={categories}
            counterparties={counterparties}
            activeWorkspaceId={activeWorkspaceId}
            defaultWalletId={settings.defaultWalletId}
            onNotify={notify}
          />
        </Suspense>
      )}

      {transferSheet.open && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {pendingReminder?.active && (
        <Suspense fallback={null}>
          <MessengerReminderPopup
            reminder={pendingReminder}
            minimized={reminderMinimized}
            onToggleMinimize={setReminderMinimized}
            buildContext={buildGlobalAIContext}
            onParsedResult={handleReminderParsed}
            onOpenManualEntry={() => openManualEntry("expense")}
            onDecline={() => {
              resolvePendingReminder();
              notify("تمام، هفكّرك في المعاد الجاي.");
            }}
            onNotify={notify}
          />
        </Suspense>
      )}

      {reminderReview.open && (
        <Suspense fallback={null}>
          <DraftReviewDrawer
            open={reminderReview.open}
            response={reminderReview.response}
            source={reminderReview.source}
            workspaces={workspaces}
            wallets={wallets}
            categories={categories}
            activeWorkspaceId={activeWorkspaceId}
            defaultWalletId={settings.defaultWalletId}
            onClose={() => {
              setReminderReview((prev) => ({ ...prev, open: false }));
              if (loadPendingReminder()?.active) {
                setReminderMinimized(false);
              }
            }}
            onCommitted={(count, createdIds) => {
              resolvePendingReminder();
              notify(
                `اتحفظت ${count} ${count === 1 ? "معاملة" : "معاملات"}`,
                async () => {
                  await ateqoRepo.deleteTransactionsBatch(createdIds);
                }
              );
            }}
          />
        </Suspense>
      )}
    </AppShell>
  );
}

export default App;
