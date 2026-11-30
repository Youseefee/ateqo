import { useMemo, useState } from "react";
import {
  Activity,
  ChevronLeft,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { DebtRecord } from "@shared/types";
import { CounterpartyStatementSheet } from "@/components/debts/CounterpartyStatementSheet";
import { SettleDebtSheet } from "@/components/debts/SettleDebtSheet";
import { CashflowAreaChart } from "@/components/reports/CashflowAreaChart";
import { CategoryPieChart } from "@/components/reports/CategoryPieChart";
import { ExpenseCategoryCards } from "@/components/reports/ExpenseCategoryCards";
import { WorkspaceBarChart } from "@/components/reports/WorkspaceBarChart";
import {
  AnimExpenseIcon,
  AnimIncomeIcon,
  AnimReportsIcon,
} from "@/components/ui/AnimatedIcons";
import { toLocalDateISO, type SummaryPeriod } from "@/db/calculations";
import { useAteqoData } from "@/hooks/useAteqoData";
import { downloadFinancialReportExcel } from "@/utils/exportFiles";
import {
  downloadFinancialReportPdf,
  exportFinancialReportToPdf,
  type PdfReportPayload,
} from "@/utils/exportPdf";
import { formatCurrency } from "@/utils/format";

export interface ReportsPageProps {
  onNotify: (msg: string) => void;
}

const PERIODS: Array<{ value: SummaryPeriod; label: string }> = [
  { value: "today", label: "اليوم" },
  { value: "week", label: "الأسبوع" },
  { value: "month", label: "الشهر" },
  { value: "all", label: "الكل" },
];

export function ReportsPage({ onNotify }: ReportsPageProps) {
  const [period, setPeriod] = useState<SummaryPeriod>("month");
  const [exportingType, setExportingType] = useState<"pdf" | "excel" | null>(null);
  const [statementCounterpartyId, setStatementCounterpartyId] = useState<string | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    debts: DebtRecord[];
    initialDebtId?: string;
  } | null>(null);

  const {
    summary,
    charts,
    debtOverview,
    workspaces,
    wallets,
    walletBalances,
    totalWalletsBalance,
    categories,
    scopedTransactions,
    recurringStatuses,
    activeWorkspaceId,
    settings,
  } = useAteqoData({
    period,
    includeCharts: true,
  });

  const periodScopedTransactions = useMemo(() => {
    if (period === "all") return scopedTransactions;
    const now = new Date();
    const todayISO = toLocalDateISO(now);
    return scopedTransactions.filter((tx) => {
      if (period === "today") return tx.occurredAt.slice(0, 10) === todayISO;
      if (period === "month") return tx.occurredAt.startsWith(todayISO.slice(0, 7));
      if (period === "week") {
        const start = new Date(now);
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - 6);
        const ts = new Date(tx.occurredAt).getTime();
        return Number.isFinite(ts) && ts >= start.getTime();
      }
      return true;
    });
  }, [scopedTransactions, period]);

  const activeStatementSummary = useMemo(
    () =>
      statementCounterpartyId
        ? debtOverview.byCounterparty.find((c) => c.counterparty.id === statementCounterpartyId) ??
          null
        : null,
    [debtOverview.byCounterparty, statementCounterpartyId]
  );

  const activePeriodLabel = PERIODS.find((p) => p.value === period)?.label ?? "الشهر";
  const activeWorkspaceLabel =
    activeWorkspaceId === "all"
      ? "كل المساحات"
      : workspaces.find((w) => w.id === activeWorkspaceId)?.name ?? "الكل";
  const isTrendUp = summary.net >= 0;

  const buildReportPayload = (): PdfReportPayload => ({
    periodLabel: activePeriodLabel,
    workspaceLabel: activeWorkspaceLabel,
    summary,
    totalWalletsBalance,
    walletBalances,
    workspaces,
    charts,
    debtOverview,
    recurringStatuses,
    transactions: periodScopedTransactions,
    wallets,
  });

  const handleDownloadPdf = async () => {
    if (exportingType) return;
    setExportingType("pdf");
    try {
      const outcome = await downloadFinancialReportPdf(buildReportPayload());
      if (outcome === "downloaded") {
        onNotify("تم تحميل ملف PDF على جهازك بنجاح.");
      } else if (outcome === "shared") {
        onNotify("تم تجهيز ملف PDF للحفظ أو المشاركة.");
      }
    } catch {
      exportFinancialReportToPdf(buildReportPayload());
      onNotify("تم فتح نافذة الطباعة لحفظ ملف PDF.");
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadExcel = async () => {
    if (exportingType) return;
    setExportingType("excel");
    try {
      const outcome = await downloadFinancialReportExcel(buildReportPayload());
      if (outcome === "downloaded") {
        onNotify("تم تحميل شيت الإكسل (.xlsx) على جهازك بنجاح.");
      } else if (outcome === "shared") {
        onNotify("تم تجهيز شيت الإكسل (.xlsx) للحفظ أو المشاركة.");
      }
    } catch {
      onNotify("تعذر تجهيز ملف الإكسل، جرب تاني.");
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-6">
      {/* Header + Period Switcher + Direct Download PDF & Excel */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">التقارير</h1>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
              isTrendUp
                ? "bg-income-soft text-income"
                : "bg-expense-soft text-expense"
            }`}
          >
            {isTrendUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
            <span>{isTrendUp ? "فائض" : "عجز"}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand hover:bg-brand-hover disabled:opacity-60 px-3.5 py-2.5 text-[12px] sm:text-[13px] font-bold text-brand-fg shadow-xs ateqo-transition active:scale-95 cursor-pointer shrink-0"
          >
            {exportingType === "pdf" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            <span>تحميل PDF</span>
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-surface hover:bg-surface-muted border border-border-strong disabled:opacity-60 px-3.5 py-2.5 text-[12px] sm:text-[13px] font-bold text-ink shadow-xs ateqo-transition active:scale-95 cursor-pointer shrink-0"
          >
            {exportingType === "excel" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            <span>تحميل Excel</span>
          </button>

          <div
            role="tablist"
            aria-label="الفترة الزمنية"
            className="grid grid-cols-4 rounded-xl border border-border/70 bg-surface-muted p-1 flex-1 sm:flex-initial"
          >
          {PERIODS.map((p) => {
            const active = period === p.value;
            return (
              <button
                key={p.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(p.value)}
                className={`ateqo-transition rounded-lg px-2 sm:px-3.5 py-2 text-[12px] sm:text-[13px] whitespace-nowrap ${
                  active
                    ? "bg-surface font-bold text-ink shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                    : "font-medium text-ink-muted hover:text-ink"
                }`}
              >
                {p.label}
              </button>
            );
          })}
          </div>
        </div>
      </div>

      {/* Unified KPI Summary Strip (One Card with Hairline Dividers) */}
      <div className="ateqo-card ateqo-shimmer-card overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4">
          <div className="border-b border-l border-border/80 p-5 lg:border-b-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-ink-muted">إجمالي الإيرادات</span>
              <AnimIncomeIcon size={18} className="text-income" />
            </div>
            <p className="mt-2.5 text-2xl font-extrabold text-income ateqo-num">
              {formatCurrency(summary.totalIncome)}
            </p>
          </div>

          <div className="border-b border-border/80 p-5 lg:border-b-0 lg:border-l">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-ink-muted">إجمالي المصاريف</span>
              <AnimExpenseIcon size={18} className="text-expense" />
            </div>
            <p className="mt-2.5 text-2xl font-extrabold text-expense ateqo-num">
              {formatCurrency(summary.totalExpense)}
            </p>
          </div>

          <div className="border-l border-border/80 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-ink-muted">الصافي</span>
              <AnimReportsIcon size={18} className="text-accent" />
            </div>
            <p
              className={`mt-2.5 text-2xl font-extrabold ateqo-num ${
                summary.net > 0
                  ? "text-income"
                  : summary.net < 0
                    ? "text-expense"
                    : "text-ink"
              }`}
            >
              {formatCurrency(summary.net, { showSign: true })}
            </p>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-ink-muted">عدد الحركات</span>
              <Activity className="h-[18px] w-[18px] text-transfer" />
            </div>
            <p className="mt-2.5 text-2xl font-extrabold text-ink ateqo-num">
              {summary.txCount} حركة
            </p>
          </div>
        </div>
      </div>

      {/* Color-Coded Expense Categories */}
      <ExpenseCategoryCards
        transactions={periodScopedTransactions}
        categories={categories}
        workspaces={workspaces}
        wallets={wallets}
        title="المصروفات حسب القسم"
        subtitle={PERIODS.find((p) => p.value === period)?.label}
      />

      {/* Charts */}
      <CashflowAreaChart data={charts.dailyCashflow} />

      <div className="grid grid-cols-1 gap-4">
        <CategoryPieChart data={charts.byCategory} />
        <WorkspaceBarChart data={charts.byWorkspace} />
      </div>

      {/* Counterparty Debt Balances Table */}
      <div className="ateqo-card p-4 sm:p-5">
        <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-bold text-ink">كشوف الحساب</h2>
          <div className="flex items-center gap-2.5 text-[13px] tabular-nums">
            <span className="font-bold text-income">
              ليك: {formatCurrency(debtOverview.totalReceivable)}
            </span>
            <span className="text-border-strong" aria-hidden="true">
              ·
            </span>
            <span className="font-bold text-expense">
              عليك: {formatCurrency(debtOverview.totalPayable)}
            </span>
          </div>
        </div>

        {debtOverview.byCounterparty.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <FileText className="h-7 w-7 text-ink-subtle" />
            <p className="mt-2 text-[14px] font-medium text-ink-muted">
              مفيش ديون مسجلة
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-[13px]">
              <thead>
                <tr className="border-b border-border text-ink-muted">
                  <th className="pb-3 font-semibold">الاسم</th>
                  <th className="pb-3 font-semibold">ليك عنده</th>
                  <th className="pb-3 font-semibold">عليك له</th>
                  <th className="pb-3 font-semibold">الصافي</th>
                  <th className="pb-3 text-left font-semibold">كشف الحساب</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {debtOverview.byCounterparty.map((cp) => (
                  <tr
                    key={cp.counterparty.id}
                    onClick={() => setStatementCounterpartyId(cp.counterparty.id)}
                    className="ateqo-transition cursor-pointer hover:bg-surface-muted/60"
                  >
                    <td className="py-3.5 font-bold text-ink">{cp.counterparty.name}</td>
                    <td className="py-3.5 font-semibold text-income tabular-nums">
                      {formatCurrency(cp.receivableRemaining)}
                    </td>
                    <td className="py-3.5 font-semibold text-expense tabular-nums">
                      {formatCurrency(cp.payableRemaining)}
                    </td>
                    <td
                      className={`py-3.5 font-bold tabular-nums ${
                        cp.netBalance > 0
                          ? "text-income"
                          : cp.netBalance < 0
                            ? "text-expense"
                            : "text-ink-muted"
                      }`}
                    >
                      {formatCurrency(cp.netBalance, { showSign: true })}
                    </td>
                    <td className="py-3.5 text-left">
                      <span className="inline-flex items-center gap-1 font-semibold text-brand">
                        عرض
                        <ChevronLeft className="h-4 w-4" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Statement Modal */}
      {activeStatementSummary && (
        <CounterpartyStatementSheet
          summary={activeStatementSummary}
          workspaces={workspaces}
          wallets={wallets}
          onClose={() => setStatementCounterpartyId(null)}
          onSettleDebt={(debt) => setSettleTarget({ debts: [debt], initialDebtId: debt.id })}
          onNotify={onNotify}
        />
      )}

      {/* Settle Modal */}
      {settleTarget && (
        <SettleDebtSheet
          debts={settleTarget.debts}
          initialDebtId={settleTarget.initialDebtId}
          wallets={wallets}
          defaultWalletId={settings.defaultWalletId}
          onClose={() => setSettleTarget(null)}
          onSuccess={onNotify}
        />
      )}
    </div>
  );
}

export default ReportsPage;
