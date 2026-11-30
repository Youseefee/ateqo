import { useCallback, useMemo, useRef, useState } from "react";
import { ChevronLeft, TrendingDown, TrendingUp } from "lucide-react";
import type { AIParseContextPayload, AIParseResponse, Transaction } from "@shared/types";
import { NasehAmeenCard } from "@/components/advisor/NasehAmeenCard";
import { AteqoChatDrawer } from "@/components/chat/AteqoChatDrawer";
import { ExpenseCategoryCards } from "@/components/reports/ExpenseCategoryCards";
import { TransactionRow } from "@/components/transactions/TransactionRow";
import {
  AnimDebtIcon,
  AnimExpenseIcon,
  AnimIncomeIcon,
  AnimMicIcon,
} from "@/components/ui/AnimatedIcons";
import { OfflineQueueBanner } from "@/components/voice/OfflineQueueBanner";
import { WalletStrip } from "@/components/wallets/WalletStrip";
import { computeWorkspaceSummary, toMonthKey } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { useAteqoData } from "@/hooks/useAteqoData";
import { formatCurrency } from "@/utils/format";

export interface HomePageProps {
  onEditTransaction?: (tx: Transaction) => void;
  onOpenTransfer: (fromWalletId?: string) => void;
  onOpenChat: () => void;
  onNavigateLedger: () => void;
  onNavigateReports?: () => void;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
}

export function HomePage({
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
    activeWorkspaceId,
    summary,
    debtOverview,
  } = data;

  const [inlineVoiceId, setInlineVoiceId] = useState(0);
  const [inlineTextTrigger, setInlineTextTrigger] = useState<{ id: number; text: string } | null>(
    null
  );
  const botSectionRef = useRef<HTMLDivElement | null>(null);

  const allTimeSummary = useMemo(
    () => computeWorkspaceSummary(transactions, activeWorkspaceId, "all"),
    [transactions, activeWorkspaceId]
  );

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

  const triggerHomeBotVoice = useCallback(() => {
    botSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setInlineVoiceId((v) => v + 1);
  }, []);

  const handleQueuedVoiceParsed = useCallback((res: AIParseResponse) => {
    if (res.transcript?.trim()) {
      botSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setInlineTextTrigger({ id: Date.now(), text: res.transcript.trim() });
    }
  }, []);

  const handleDeleteTransaction = useCallback(
    async (tx: Transaction) => {
      await ateqoRepo.deleteTransaction(tx.id);
      onNotify("تم الحذف");
    },
    [onNotify]
  );

  const currentMonthKey = toMonthKey();
  const monthScopedTransactions = useMemo(
    () => scopedTransactions.filter((tx) => tx.occurredAt.startsWith(currentMonthKey)),
    [scopedTransactions, currentMonthKey]
  );

  const recentTransactions = useMemo(
    () => scopedTransactions.slice(0, 5),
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
              صافي الشهر
            </h1>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] sm:text-[12px] font-bold shrink-0 ${
                isTrendUp
                  ? "bg-[#86EFAC]/20 text-[#86EFAC]"
                  : "bg-[#FCA5A5]/20 text-[#FCA5A5]"
              }`}
            >
              {isTrendUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              <span>{isTrendUp ? "فائض" : "عجز"}</span>
            </span>
          </div>

          <p
            className={`mt-1.5 text-3xl sm:text-5xl font-extrabold ateqo-num tracking-tight leading-tight break-words ${
              summary.net < 0
                ? "text-[#FF5A67]"
                : summary.net > 0
                  ? "text-[#4ADE80]"
                  : "text-[#FAF9F5]"
            }`}
          >
            {formatCurrency(summary.net, { showSign: summary.net !== 0 })}
          </p>

          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] sm:text-[12px] text-[#FAF9F5]/75 tabular-nums flex-wrap">
            <span>
              الكلي:{" "}
              <strong
                className={`font-extrabold ateqo-num ${
                  allTimeSummary.net < 0
                    ? "text-[#FF6B77]"
                    : allTimeSummary.net > 0
                      ? "text-[#4ADE80]"
                      : "text-[#FAF9F5]"
                }`}
              >
                {formatCurrency(allTimeSummary.net, { showSign: allTimeSummary.net !== 0 })}
              </strong>
            </span>
            <span>{summary.txCount} حركة</span>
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
                <span>ليك</span>
              </div>
              <p className="text-base sm:text-xl font-extrabold ateqo-num text-[#FAF9F5] truncate">
                {formatCurrency(debtOverview.totalReceivable)}
              </p>
            </div>

            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] sm:text-[13px] font-medium text-[#FAF9F5]/75">
                <AnimDebtIcon size={15} className="text-[#FDBA74] shrink-0" />
                <span>عليك</span>
              </div>
              <p className="text-base sm:text-xl font-extrabold ateqo-num text-[#FAF9F5] truncate">
                {formatCurrency(debtOverview.totalPayable)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Embedded Live "بوت عتيقو" right inside HomePage */}
      <div ref={botSectionRef}>
        <AteqoChatDrawer
          open
          inline
          autoStartVoiceId={inlineVoiceId}
          initialTextTrigger={inlineTextTrigger}
          onExpand={onOpenChat}
          onClose={() => {}}
          onNotify={onNotify}
        />
      </div>

      {/* Offline Queue Banner */}
      <OfflineQueueBanner
        queue={voiceQueue}
        buildContext={buildContext}
        onParsedResult={handleQueuedVoiceParsed}
        onNotify={onNotify}
      />

      {/* Smart Advisor Card */}
      <NasehAmeenCard
        data={data}
        onAction={(act) => {
          if (act === "add_expense") triggerHomeBotVoice();
          else if (act === "open_bot") onOpenChat();
          else if (act === "open_ledger") onNavigateLedger();
          else if (act === "open_reports") onNavigateReports?.();
        }}
      />

      {/* Wallets Strip */}
      <WalletStrip
        walletBalances={walletBalances}
        totalBalance={totalWalletsBalance}
        onOpenTransfer={onOpenTransfer}
      />

      {/* Top Expense Categories */}
      <ExpenseCategoryCards
        transactions={monthScopedTransactions}
        categories={categories}
        workspaces={workspaces}
        wallets={wallets}
        title="المصروفات"
        maxVisible={3}
        onEditTransaction={onEditTransaction}
        onDeleteTransaction={handleDeleteTransaction}
      />

      {/* Recent Transactions */}
      <section aria-label="أحدث المعاملات" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">أحدث المعاملات</h2>
          {scopedTransactions.length > 0 && (
            <button
              type="button"
              onClick={onNavigateLedger}
              className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-brand hover:text-brand-hover ateqo-transition cursor-pointer"
            >
              <span>عرض الكل</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {recentTransactions.length === 0 ? (
          <div className="ateqo-card p-6 text-center space-y-2">
            <div className="w-11 h-11 mx-auto rounded-2xl bg-brand-soft text-brand flex items-center justify-center">
              <AnimMicIcon size={20} />
            </div>
            <h3 className="text-[14px] font-bold text-ink">مفيش معاملات لسه</h3>
            <p className="text-[13px] text-ink-muted">
              دوس على المايك في بوت عتيقو فوق وسجّل بصوتك.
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
    </div>
  );
}

export default HomePage;
