import { useCallback, useMemo, useState } from "react";
import { ChevronLeft, ReceiptText, TrendingDown, TrendingUp } from "lucide-react";
import type {
  AIParseContextPayload,
  AIParseResponse,
  EntrySource,
  Transaction,
} from "@shared/types";
import { NasehAmeenCard } from "@/components/advisor/NasehAmeenCard";
import { CapitalProjectsStrip } from "@/components/capital/CapitalProjectsStrip";
import { ExpenseCategoryCards } from "@/components/reports/ExpenseCategoryCards";
import { TransactionRow } from "@/components/transactions/TransactionRow";
import {
  AnimDebtIcon,
  AnimExpenseIcon,
  AnimIncomeIcon,
  AnimMicIcon,
} from "@/components/ui/AnimatedIcons";
import { DraftReviewDrawer } from "@/components/voice/DraftReviewDrawer";
import { OfflineQueueBanner } from "@/components/voice/OfflineQueueBanner";
import { VoiceHeroComposer } from "@/components/voice/VoiceHeroComposer";
import { WalletStrip } from "@/components/wallets/WalletStrip";
import { computeWorkspaceSummary, toMonthKey } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { useAteqoData } from "@/hooks/useAteqoData";
import { formatCurrency, formatTime } from "@/utils/format";

export interface HomePageProps {
  keyboardOpen: boolean;
  voiceTriggerId?: number;
  onOpenManualEntry: (defaultTab?: "expense" | "income" | "transfer" | "debt") => void;
  onEditTransaction?: (tx: Transaction) => void;
  onOpenTransfer: (fromWalletId?: string) => void;
  onOpenChat: () => void;
  onNavigateLedger: () => void;
  onNavigateReports?: () => void;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
}

interface ChatTurn {
  id: string;
  transcript: string;
  reply: string;
  mode: "gemini" | "fallback";
  source: EntrySource;
  draftsCount: number;
  autoSaved: boolean;
  createdAt: string;
}

export function HomePage({
  keyboardOpen,
  voiceTriggerId,
  onOpenManualEntry,
  onEditTransaction,
  onOpenTransfer,
  onOpenChat,
  onNavigateLedger,
  onNavigateReports,
  onNotify,
}: HomePageProps) {
  const data = useAteqoData({ period: "month" });
  const {
    workspaces,
    wallets,
    walletBalances,
    totalWalletsBalance,
    categories,
    transactions,
    scopedTransactions,
    voiceQueue,
    settings,
    activeWorkspaceId,
    summary,
    debtOverview,
  } = data;

  const allTimeSummary = useMemo(
    () => computeWorkspaceSummary(transactions, activeWorkspaceId, "all"),
    [transactions, activeWorkspaceId]
  );

  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [reviewState, setReviewState] = useState<{
    open: boolean;
    response: AIParseResponse | null;
    source: EntrySource;
  }>({ open: false, response: null, source: "voice" });

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId),
    [workspaces, activeWorkspaceId]
  );

  const workspaceMap = useMemo(
    () => new Map(workspaces.map((w) => [w.id, w])),
    [workspaces]
  );
  const walletMap = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const buildContext = useCallback((): AIParseContextPayload => {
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

  const handleParseComplete = useCallback(
    async (response: AIParseResponse, source: EntrySource) => {
      const canAutoSave =
        settings.autoSaveVoice &&
        response.drafts.length > 0 &&
        response.drafts.every((d) => !d.needsClarification && d.amount > 0);

      const turn: ChatTurn = {
        id: `turn-${Date.now()}`,
        transcript: response.transcript,
        reply: response.assistantReply,
        mode: response.mode,
        source,
        draftsCount: response.drafts.length,
        autoSaved: canAutoSave,
        createdAt: new Date().toISOString(),
      };
      setChatTurns((prev) => [turn, ...prev].slice(0, 6));

      if (response.drafts.length === 0) {
        onNotify(
          response.assistantReply ||
            "مقدرتش أطلع معاملات واضحة من الكلام، جرب توضّح المبلغ."
        );
        return;
      }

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

        onNotify(
          `تم الحفظ التلقائي لـ ${result.transactions.length} ${
            result.transactions.length === 1 ? "معاملة" : "معاملات"
          }`,
          async () => {
            await ateqoRepo.deleteTransactionsBatch(result.createdIds);
          }
        );
        return;
      }

      setReviewState({ open: true, response, source });
    },
    [
      settings.autoSaveVoice,
      settings.defaultWalletId,
      activeWorkspaceId,
      workspaces,
      wallets,
      onNotify,
    ]
  );

  const handleDeleteTransaction = async (tx: Transaction) => {
    await ateqoRepo.deleteTransaction(tx.id);
    onNotify(`تم حذف "${tx.note || tx.categoryName || "المعاملة"}"`);
  };

  const currentMonthKey = toMonthKey();
  const monthScopedTransactions = useMemo(
    () => scopedTransactions.filter((tx) => tx.occurredAt.startsWith(currentMonthKey)),
    [scopedTransactions, currentMonthKey]
  );

  const recentTransactions = useMemo(
    () => scopedTransactions.slice(0, 8),
    [scopedTransactions]
  );

  const isTrendUp = summary.net >= 0;

  return (
    <div className="space-y-5">
      {/* Hero Balance Card */}
      <section
        aria-label="ملخص الشهر"
        className="ateqo-shimmer-card relative overflow-hidden ateqo-hero-card p-4 sm:p-6 animate-ateqo-card"
      >
        {/* Subtle organic radial & arc geometry */}
        <svg
          aria-hidden="true"
          viewBox="0 0 480 220"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.06]"
        >
          <circle cx="64" cy="24" r="138" stroke="#FAF9F5" strokeWidth="1.5" />
          <circle cx="64" cy="24" r="204" stroke="#FAF9F5" strokeWidth="1" />
          <path
            d="M270 230C270 120 356 32 466 32"
            stroke="#FAF9F5"
            strokeWidth="1.5"
          />
          <circle cx="430" cy="195" r="96" fill="#FAF9F5" fillOpacity="0.45" />
        </svg>

        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[13px] sm:text-sm font-semibold text-[#FAF9F5]/90 truncate">
              صافي الشهر · {activeWorkspace ? activeWorkspace.name : "كل المساحات"}
            </h1>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] sm:text-[12px] font-bold shrink-0 ${
                isTrendUp
                  ? "bg-[#86EFAC]/20 text-[#86EFAC]"
                  : "bg-[#FCA5A5]/20 text-[#FCA5A5]"
              }`}
            >
              {isTrendUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              <span>{isTrendUp ? "طالع ↑" : "نازل ↓"}</span>
            </span>
          </div>

          <p
            className={`mt-1.5 text-3xl sm:text-5xl font-extrabold ateqo-num tracking-tight leading-tight break-words ${
              summary.net < 0 ? "text-[#FCA5A5]" : "text-[#FAF9F5]"
            }`}
          >
            {formatCurrency(summary.net, { showSign: summary.net !== 0 })}
          </p>

          {/* All-time archive cumulative badge */}
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-[12px] text-[#FAF9F5]/75 tabular-nums flex-wrap">
            <span>
              الأرشيف الكلي:{" "}
              <strong className="text-[#FAF9F5] font-extrabold ateqo-num">
                {formatCurrency(allTimeSummary.net, { showSign: allTimeSummary.net !== 0 })}
              </strong>
            </span>
            <span>{summary.txCount} حركة الشهر ده</span>
          </div>

          {/* Flat 4-column metric strip */}
          <div className="mt-4 pt-3.5 border-t border-white/12 grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] sm:text-[13px] font-medium text-[#FAF9F5]/75">
                <AnimIncomeIcon size={15} className="text-[#86EFAC] shrink-0" />
                <span>إيرادات</span>
              </div>
              <p className="text-base sm:text-xl font-extrabold ateqo-num text-[#FAF9F5] truncate">
                {formatCurrency(summary.totalIncome)}
              </p>
            </div>

            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] sm:text-[13px] font-medium text-[#FAF9F5]/75">
                <AnimExpenseIcon size={15} className="text-[#FCA5A5] shrink-0" />
                <span>مصروفات</span>
              </div>
              <p className="text-base sm:text-xl font-extrabold ateqo-num text-[#FAF9F5] truncate">
                {formatCurrency(summary.totalExpense)}
              </p>
            </div>

            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] sm:text-[13px] font-medium text-[#FAF9F5]/75">
                <AnimDebtIcon size={15} className="text-[#FCD34D] shrink-0" />
                <span>ليك بره</span>
              </div>
              <p className="text-base sm:text-xl font-extrabold ateqo-num text-[#FAF9F5] truncate">
                {formatCurrency(debtOverview.totalReceivable)}
              </p>
            </div>

            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] sm:text-[13px] font-medium text-[#FAF9F5]/75">
                <AnimDebtIcon size={15} className="text-[#FDBA74] shrink-0" />
                <span>عليك لغيرك</span>
              </div>
              <p className="text-base sm:text-xl font-extrabold ateqo-num text-[#FAF9F5] truncate">
                {formatCurrency(debtOverview.totalPayable)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Inline Quick Voice & Text Composer */}
      <section aria-label="التسجيل السريع بالصوت والكتابة" className="space-y-2.5">
        <VoiceHeroComposer
          keyboardOpen={keyboardOpen}
          activeWorkspaceId={activeWorkspaceId}
          buildContext={buildContext}
          onOpenManualEntry={() => onOpenManualEntry("expense")}
          onParseComplete={handleParseComplete}
          onNotify={onNotify}
          externalVoiceTriggerId={voiceTriggerId}
        />

        {/* Recent Voice/Text Activity Turns */}
        {chatTurns.length > 0 && (
          <div className="ateqo-card divide-y divide-border/70 overflow-hidden">
            {chatTurns.map((turn) => (
              <div key={turn.id} className="px-4 py-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    {turn.source === "receipt" ? (
                      <ReceiptText className="w-4 h-4 text-accent shrink-0" />
                    ) : (
                      <AnimMicIcon size={15} className="text-brand shrink-0" />
                    )}
                    <p className="text-sm font-semibold text-ink truncate">
                      {turn.transcript}
                    </p>
                  </div>
                  <span className="text-[13px] text-ink-subtle tabular-nums shrink-0">
                    {formatTime(turn.createdAt)}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[13px] text-ink-muted leading-relaxed">
                    {turn.reply}
                  </p>
                  <span
                    className={`text-[13px] font-semibold shrink-0 tabular-nums ${
                      turn.autoSaved ? "text-income" : "text-accent"
                    }`}
                  >
                    {turn.autoSaved
                      ? `تم الحفظ (${turn.draftsCount})`
                      : `${turn.draftsCount} للمراجعة`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Offline Queue Banner */}
      <OfflineQueueBanner
        queue={voiceQueue}
        buildContext={buildContext}
        onParsedResult={(res) => handleParseComplete(res, "voice")}
        onNotify={onNotify}
      />

      {/* Proactive Smart Advisor: ناصح أمين */}
      <NasehAmeenCard
        data={data}
        onNotify={onNotify}
        onAction={(act) => {
          if (act === "add_expense") onOpenManualEntry("expense");
          else if (act === "open_bot") onOpenChat();
          else if (act === "open_ledger") onNavigateLedger();
          else if (act === "open_reports") onNavigateReports?.();
        }}
      />

      {/* Capital Sources & Projects (محل، عربية شغالة، + مشروع جديد) */}
      <CapitalProjectsStrip
        workspaces={workspaces}
        transactions={transactions}
        onSelectWorkspace={(wsId) => {
          ateqoRepo.setActiveWorkspace(wsId).catch(() => {});
        }}
        onNotify={onNotify}
      />

      {/* Wallets Strip */}
      <WalletStrip
        walletBalances={walletBalances}
        totalBalance={totalWalletsBalance}
        onOpenTransfer={onOpenTransfer}
      />

      {/* Color-Coded Expense Categories */}
      <ExpenseCategoryCards
        transactions={monthScopedTransactions}
        categories={categories}
        workspaces={workspaces}
        wallets={wallets}
        title="المصروفات حسب القسم"
        subtitle="الشهر ده"
        maxVisible={5}
        onEditTransaction={onEditTransaction}
        onDeleteTransaction={handleDeleteTransaction}
      />

      {/* Recent Transactions */}
      <section aria-label="أحدث المعاملات" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-ink">أحدث المعاملات</h2>
          {scopedTransactions.length > 0 && (
            <button
              type="button"
              onClick={onNavigateLedger}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:text-brand-hover ateqo-transition cursor-pointer"
            >
              <span>عرض السجل</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {recentTransactions.length === 0 ? (
          <div className="ateqo-card p-8 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-brand-soft text-brand flex items-center justify-center">
              <AnimMicIcon size={22} />
            </div>
            <h3 className="text-[15px] font-bold text-ink">
              ابدأ بأول معاملة في عتيقو
            </h3>
            <p className="text-sm text-ink-muted max-w-xs mx-auto leading-relaxed">
              دوس على زرار المايك وقول مصاريفك أو مبيعاتك أو الآجل بالمصري عادي، أو جرّب مثال من فوق.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentTransactions.map((tx) => (
              <TransactionRow
                key={tx.id}
                transaction={tx}
                workspace={workspaceMap.get(tx.workspaceId)}
                wallet={walletMap.get(tx.walletId)}
                toWallet={tx.toWalletId ? walletMap.get(tx.toWalletId) : undefined}
                category={tx.categoryId ? categoryMap.get(tx.categoryId) : undefined}
                onEdit={onEditTransaction}
                onDelete={handleDeleteTransaction}
                showDate
              />
            ))}
          </div>
        )}
      </section>

      {/* Draft Review Drawer */}
      <DraftReviewDrawer
        open={reviewState.open}
        response={reviewState.response}
        source={reviewState.source}
        workspaces={workspaces}
        wallets={wallets}
        categories={categories}
        activeWorkspaceId={activeWorkspaceId}
        defaultWalletId={settings.defaultWalletId}
        onClose={() => setReviewState((prev) => ({ ...prev, open: false }))}
        onCommitted={(count, createdIds) => {
          onNotify(
            `تم حفظ ${count} ${count === 1 ? "معاملة" : "معاملات"} بنجاح`,
            async () => {
              await ateqoRepo.deleteTransactionsBatch(createdIds);
            }
          );
        }}
      />
    </div>
  );
}

export default HomePage;
