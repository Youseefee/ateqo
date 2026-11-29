import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import type { DebtRecord, Transaction } from "@shared/types";
import { CounterpartyCard } from "@/components/debts/CounterpartyCard";
import { CounterpartyStatementSheet } from "@/components/debts/CounterpartyStatementSheet";
import { DebtSummaryStrip } from "@/components/debts/DebtSummaryStrip";
import { GameyatSection } from "@/components/debts/GameyatSection";
import { SettleDebtSheet } from "@/components/debts/SettleDebtSheet";
import { TransactionRow } from "@/components/transactions/TransactionRow";
import {
  AnimDebtIcon,
  AnimLedgerIcon,
  AnimPlusIcon,
} from "@/components/ui/AnimatedIcons";
import {
  toLocalDateISO,
  type CounterpartyDebtSummary,
  type SummaryPeriod,
} from "@/db/calculations";
import { db } from "@/db/dexie";
import { ateqoRepo } from "@/db/repository";
import { useAteqoData } from "@/hooks/useAteqoData";
import { formatCurrency, formatRelativeDate } from "@/utils/format";

export interface LedgerPageProps {
  onOpenManualEntry: (defaultTab?: "expense" | "income" | "transfer" | "debt") => void;
  onEditTransaction?: (tx: Transaction) => void;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
}

type LedgerTab = "transactions" | "debts";
type TxTypeFilter = "all" | "expense" | "income" | "transfer" | "debt";
type DebtFilter = "all" | "receivable" | "payable" | "settled";

const PERIOD_OPTIONS: Array<{ value: SummaryPeriod; label: string }> = [
  { value: "today", label: "اليوم" },
  { value: "week", label: "الأسبوع" },
  { value: "month", label: "الشهر" },
  { value: "all", label: "الكل" },
];

const TYPE_OPTIONS: Array<{ value: TxTypeFilter; label: string }> = [
  { value: "all", label: "كل الأنواع" },
  { value: "expense", label: "مصروف" },
  { value: "income", label: "إيراد" },
  { value: "transfer", label: "تحويل" },
  { value: "debt", label: "آجل وديون" },
];

const DEBT_FILTERS: Array<{ value: DebtFilter; label: string }> = [
  { value: "all", label: "الكل" },
  { value: "receivable", label: "ليك بره" },
  { value: "payable", label: "عليك لغيرك" },
  { value: "settled", label: "مسدّد" },
];

function matchesPeriodFilter(occurredAt: string, period: SummaryPeriod): boolean {
  if (period === "all") return true;
  const now = new Date();
  const todayISO = toLocalDateISO(now);
  const datePart = occurredAt.slice(0, 10);
  if (period === "today") return datePart === todayISO;
  if (period === "month") return occurredAt.startsWith(todayISO.slice(0, 7));
  if (period === "week") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 6);
    const ts = new Date(occurredAt).getTime();
    return Number.isFinite(ts) && ts >= start.getTime();
  }
  return true;
}

export function LedgerPage({ onOpenManualEntry, onEditTransaction, onNotify }: LedgerPageProps) {
  const [activeTab, setActiveTab] = useState<LedgerTab>("transactions");
  const [period, setPeriod] = useState<SummaryPeriod>("month");
  const [typeFilter, setTypeFilter] = useState<TxTypeFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [debtFilter, setDebtFilter] = useState<DebtFilter>("all");

  const [statementCounterpartyId, setStatementCounterpartyId] = useState<string | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    debts: DebtRecord[];
    initialDebtId?: string;
  } | null>(null);

  const {
    scopedTransactions,
    workspaces,
    wallets,
    categories,
    debtOverview,
    recurringStatuses,
    settings,
  } = useAteqoData({ period });

  const wsMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);
  const walMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTransactions.filter((tx) => {
      if (!matchesPeriodFilter(tx.occurredAt, period)) return false;

      if (typeFilter === "expense" && tx.type !== "expense") return false;
      if (typeFilter === "income" && tx.type !== "income") return false;
      if (typeFilter === "transfer" && tx.type !== "transfer") return false;
      if (
        typeFilter === "debt" &&
        tx.type !== "debt_receivable" &&
        tx.type !== "debt_payable" &&
        tx.type !== "debt_settlement_in" &&
        tx.type !== "debt_settlement_out"
      ) {
        return false;
      }

      if (q) {
        const wsName = wsMap.get(tx.workspaceId)?.name ?? "";
        const walName = walMap.get(tx.walletId)?.name ?? "";
        const haystack = [
          tx.note,
          tx.categoryName ?? "",
          tx.counterpartyName ?? "",
          wsName,
          walName,
          String(tx.amount),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [scopedTransactions, period, typeFilter, searchQuery, wsMap, walMap]);

  // Group transactions by local day YYYY-MM-DD
  const groupedTransactions = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filteredTransactions) {
      const dayKey = tx.occurredAt.slice(0, 10);
      const list = map.get(dayKey) ?? [];
      list.push(tx);
      map.set(dayKey, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a));
  }, [filteredTransactions]);

  const filteredCounterparties = useMemo(() => {
    return debtOverview.byCounterparty.filter((cp) => {
      if (debtFilter === "receivable") return cp.receivableRemaining > 0;
      if (debtFilter === "payable") return cp.payableRemaining > 0;
      if (debtFilter === "settled") {
        return cp.openDebtsCount === 0 && cp.receivableRemaining === 0 && cp.payableRemaining === 0;
      }
      return true;
    });
  }, [debtOverview.byCounterparty, debtFilter]);

  const activeStatementSummary = useMemo(
    () =>
      statementCounterpartyId
        ? debtOverview.byCounterparty.find((c) => c.counterparty.id === statementCounterpartyId) ??
          null
        : null,
    [debtOverview.byCounterparty, statementCounterpartyId]
  );

  const handleDeleteTransaction = async (tx: Transaction) => {
    const snapshot = { ...tx };
    try {
      await ateqoRepo.deleteTransaction(tx.id);
      onNotify("تم حذف المعاملة", async () => {
        await db.transactions.put(snapshot);
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "فشل حذف المعاملة");
    }
  };

  const handleOpenSettleForCounterparty = (cp: CounterpartyDebtSummary) => {
    const open = cp.debts.filter((d) => d.status !== "settled" && d.remainingAmount > 0);
    if (open.length === 0) return;
    setSettleTarget({ debts: open, initialDebtId: open[0].id });
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-6">
      {/* Page Header + Segmented Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">السجل</h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            كل معاملاتك وحسابات الآجل والديون في مكان واحد
          </p>
        </div>

        <div
          role="tablist"
          aria-label="أقسام السجل"
          className="grid grid-cols-2 rounded-xl bg-surface-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "transactions"}
            onClick={() => setActiveTab("transactions")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-semibold ateqo-transition ${
              activeTab === "transactions"
                ? "bg-surface text-ink shadow-[0_1px_4px_rgba(26,25,22,0.08)]"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <AnimLedgerIcon size={15} active={activeTab === "transactions"} />
            <span>المعاملات</span>
            <span className="text-ink-subtle tabular-nums">({filteredTransactions.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "debts"}
            onClick={() => setActiveTab("debts")}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-semibold ateqo-transition ${
              activeTab === "debts"
                ? "bg-surface text-ink shadow-[0_1px_4px_rgba(26,25,22,0.08)]"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <AnimDebtIcon size={15} active={activeTab === "debts"} />
            <span>الآجل والديون</span>
            <span className="text-ink-subtle tabular-nums">
              ({debtOverview.byCounterparty.length})
            </span>
          </button>
        </div>
      </div>

      {/* TAB 1: TRANSACTIONS */}
      {activeTab === "transactions" && (
        <div className="space-y-4">
          {/* Search + Primary Action */}
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="دوّر بالوصف، التصنيف، الشخص أو المبلغ..."
                className="w-full rounded-xl border border-border bg-surface py-2.5 pr-10 pl-4 text-[15px] text-ink placeholder:text-ink-subtle ateqo-transition focus:border-brand focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => onOpenManualEntry("expense")}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-[15px] font-semibold text-[#FAF9F5] ateqo-transition hover:bg-brand-hover active:scale-[0.98]"
            >
              <AnimPlusIcon size={17} />
              <span>إضافة</span>
            </button>
          </div>

          {/* Period Segmented Control + Type Select */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="radiogroup"
              aria-label="الفترة الزمنية"
              className="grid grid-cols-4 rounded-xl bg-surface-muted p-1 sm:inline-grid"
            >
              {PERIOD_OPTIONS.map((opt) => {
                const active = period === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPeriod(opt.value)}
                    className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-[13px] font-semibold ateqo-transition ${
                      active
                        ? "bg-surface text-ink shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="relative flex items-center sm:w-48">
              <SlidersHorizontal className="pointer-events-none absolute right-3 h-4 w-4 text-ink-subtle" />
              <select
                aria-label="تصفية حسب نوع المعاملة"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as TxTypeFilter)}
                className="w-full cursor-pointer appearance-none rounded-xl border border-border bg-surface py-2 pr-9 pl-3.5 text-[13px] font-semibold text-ink ateqo-transition focus:border-brand focus:outline-none"
              >
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Grouped Transactions List */}
          {groupedTransactions.length === 0 ? (
            <div className="ateqo-card flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <AnimLedgerIcon size={24} />
              </div>
              <h2 className="mt-3.5 text-lg font-bold text-ink">مفيش معاملات مطابقة</h2>
              <p className="mt-1 max-w-xs text-[13px] text-ink-muted">
                جرّب تغيّر الفترة أو البحث، أو سجّل أول معاملة بصوتك أو يدوي من هنا
              </p>
              <button
                type="button"
                onClick={() => onOpenManualEntry("expense")}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-[13px] font-semibold text-[#FAF9F5] ateqo-transition hover:bg-brand-hover active:scale-[0.98]"
              >
                <AnimPlusIcon size={16} />
                <span>سجّل معاملة جديدة</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {groupedTransactions.map(([dayKey, items]) => {
                const dayNet = items.reduce((sum, tx) => {
                  if (tx.type === "income" || tx.type === "debt_settlement_in") return sum + tx.amount;
                  if (tx.type === "expense" || tx.type === "debt_settlement_out") return sum - tx.amount;
                  return sum;
                }, 0);

                return (
                  <section key={dayKey} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-[13px] font-semibold text-ink-muted">
                        {formatRelativeDate(dayKey)}
                      </h2>
                      <span
                        className={`text-[13px] font-semibold tabular-nums ${
                          dayNet > 0
                            ? "text-income"
                            : dayNet < 0
                              ? "text-expense"
                              : "text-ink-subtle"
                        }`}
                      >
                        الصافي: {formatCurrency(dayNet, { showSign: true })}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {items.map((tx) => (
                        <TransactionRow
                          key={tx.id}
                          transaction={tx}
                          workspace={wsMap.get(tx.workspaceId)}
                          wallet={walMap.get(tx.walletId)}
                          toWallet={tx.toWalletId ? walMap.get(tx.toWalletId) : undefined}
                          category={tx.categoryId ? catMap.get(tx.categoryId) : undefined}
                          onEdit={onEditTransaction}
                          onDelete={handleDeleteTransaction}
                          showDate={false}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DEBTS & CREDIT */}
      {activeTab === "debts" && (
        <div className="space-y-5">
          <DebtSummaryStrip overview={debtOverview} />

          {/* الجمعيات + تذكير بكل ميعاد */}
          <GameyatSection
            recurringStatuses={recurringStatuses}
            wallets={wallets}
            workspaces={workspaces}
            defaultWalletId={settings.defaultWalletId}
            onNotify={onNotify}
          />

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="radiogroup"
              aria-label="تصفية حسابات الديون"
              className="grid grid-cols-4 rounded-xl bg-surface-muted p-1 sm:inline-grid"
            >
              {DEBT_FILTERS.map((opt) => {
                const active = debtFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDebtFilter(opt.value)}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-semibold ateqo-transition ${
                      active
                        ? "bg-surface text-ink shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onOpenManualEntry("debt")}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-[13px] font-semibold text-[#FAF9F5] ateqo-transition hover:bg-brand-hover active:scale-[0.98]"
            >
              <AnimPlusIcon size={16} />
              <span>تسجيل آجل جديد</span>
            </button>
          </div>

          {filteredCounterparties.length === 0 ? (
            <div className="ateqo-card flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-warning">
                <AnimDebtIcon size={24} />
              </div>
              <h2 className="mt-3.5 text-lg font-bold text-ink">مفيش حسابات آجل هنا</h2>
              <p className="mt-1 max-w-xs text-[13px] text-ink-muted">
                تقدر تسجّل أي فلوس ليك بره أو عليك لغيرك بالصوت أو من زرار تسجيل آجل جديد
              </p>
              <button
                type="button"
                onClick={() => onOpenManualEntry("debt")}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-[13px] font-semibold text-[#FAF9F5] ateqo-transition hover:bg-brand-hover active:scale-[0.98]"
              >
                <AnimPlusIcon size={16} />
                <span>إضافة حساب آجل</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredCounterparties.map((cp) => (
                <CounterpartyCard
                  key={cp.counterparty.id}
                  summary={cp}
                  onOpenStatement={(s) => setStatementCounterpartyId(s.counterparty.id)}
                  onSettle={handleOpenSettleForCounterparty}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Statement Modal */}
      {activeStatementSummary && (
        <CounterpartyStatementSheet
          summary={activeStatementSummary}
          workspaces={workspaces}
          wallets={wallets}
          onClose={() => setStatementCounterpartyId(null)}
          onSettleDebt={(debt) =>
            setSettleTarget({ debts: [debt], initialDebtId: debt.id })
          }
          onNotify={(msg) => onNotify(msg)}
        />
      )}

      {/* Settle Debt Modal */}
      {settleTarget && (
        <SettleDebtSheet
          debts={settleTarget.debts}
          initialDebtId={settleTarget.initialDebtId}
          wallets={wallets}
          defaultWalletId={settings.defaultWalletId}
          onClose={() => setSettleTarget(null)}
          onSuccess={(msg) => onNotify(msg)}
        />
      )}
    </div>
  );
}

export default LedgerPage;
