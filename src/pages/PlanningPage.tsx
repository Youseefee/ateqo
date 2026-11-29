import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { Budget, RecurringItem } from "@shared/types";
import { BudgetCard } from "@/components/budgets/BudgetCard";
import { BudgetFormSheet } from "@/components/budgets/BudgetFormSheet";
import { RecurringCard } from "@/components/budgets/RecurringCard";
import { RecurringFormSheet } from "@/components/budgets/RecurringFormSheet";
import {
  AnimBudgetIcon,
  AnimPlusIcon,
  AnimRepeatIcon,
} from "@/components/ui/AnimatedIcons";
import { toMonthKey } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { useAteqoData } from "@/hooks/useAteqoData";
import { formatCurrency, formatMonthLabel } from "@/utils/format";

export interface PlanningPageProps {
  onNotify: (msg: string) => void;
}

type PlanningTab = "budgets" | "recurring";

export function PlanningPage({ onNotify }: PlanningPageProps) {
  const [activeTab, setActiveTab] = useState<PlanningTab>("budgets");
  const currentMonth = toMonthKey();

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);

  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] = useState<RecurringItem | null>(null);

  const {
    workspaces,
    wallets,
    categories,
    budgetProgress,
    recurringStatuses,
    activeWorkspaceId,
    settings,
  } = useAteqoData({ month: currentMonth });

  const wsMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);
  const walMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const budgetTotals = useMemo(() => {
    const totalLimit = budgetProgress.reduce((sum, bp) => sum + bp.limit, 0);
    const totalSpent = budgetProgress.reduce((sum, bp) => sum + bp.spent, 0);
    const alertsCount = budgetProgress.filter(
      (bp) => bp.status === "warning" || bp.status === "exceeded"
    ).length;
    const ratio = totalLimit > 0 ? totalSpent / totalLimit : 0;
    return {
      totalLimit,
      totalSpent,
      remaining: totalLimit - totalSpent,
      alertsCount,
      ratio,
    };
  }, [budgetProgress]);

  const recurringTotals = useMemo(() => {
    const active = recurringStatuses.filter((r) => r.item.isActive);
    const overdueCount = active.filter((r) => r.status === "overdue").length;
    const dueCount = active.filter((r) => r.status === "due").length;
    const monthlySum = active.reduce((sum, r) => sum + r.item.amount, 0);
    return { activeCount: active.length, overdueCount, dueCount, monthlySum };
  }, [recurringStatuses]);

  const handleDeleteBudget = async (id: string) => {
    await ateqoRepo.deleteBudget(id);
    onNotify("تم حذف الميزانية");
  };

  const overallBarWidth = Math.min(100, Math.max(0, Math.round(budgetTotals.ratio * 100)));
  const overallBarColor =
    budgetTotals.ratio >= 1
      ? "bg-expense"
      : budgetTotals.ratio >= 0.8
        ? "bg-accent"
        : "bg-brand";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-6">
      {/* Header + Connected Segmented Control */}
      <div className="flex flex-col gap-3.5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">الميزانية والالتزامات</h1>
          <p className="mt-1 text-[13px] text-ink-muted">
            تحكم في سقف مصاريف {formatMonthLabel(currentMonth)} ومواعيد الفواتير والأقساط
          </p>
        </div>

        <div
          role="tablist"
          aria-label="أقسام التخطيط"
          className="grid grid-cols-2 rounded-xl border border-border/70 bg-surface-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "budgets"}
            onClick={() => setActiveTab("budgets")}
            className={`ateqo-transition group inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] tabular-nums ${
              activeTab === "budgets"
                ? "bg-surface font-bold text-ink shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                : "font-medium text-ink-muted hover:text-ink"
            }`}
          >
            <AnimBudgetIcon
              size={16}
              active={activeTab === "budgets"}
              className={activeTab === "budgets" ? "text-brand" : "text-ink-muted"}
            />
            <span>الميزانيات ({budgetProgress.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "recurring"}
            onClick={() => setActiveTab("recurring")}
            className={`ateqo-transition group inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] tabular-nums ${
              activeTab === "recurring"
                ? "bg-surface font-bold text-ink shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                : "font-medium text-ink-muted hover:text-ink"
            }`}
          >
            <AnimRepeatIcon
              size={16}
              active={activeTab === "recurring"}
              className={activeTab === "recurring" ? "text-brand" : "text-ink-muted"}
            />
            <span>الالتزامات المتكررة ({recurringStatuses.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: MONTHLY BUDGETS */}
      {activeTab === "budgets" && (
        <div className="space-y-4">
          {/* Overview Card */}
          <div className="ateqo-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[13px] font-medium text-ink-muted">
                  ملخص ميزانيات {formatMonthLabel(currentMonth)}
                </p>
                <p className="mt-1 text-lg font-bold text-ink tabular-nums">
                  {formatCurrency(budgetTotals.totalSpent)}{" "}
                  <span className="text-[15px] font-medium text-ink-muted">
                    من {formatCurrency(budgetTotals.totalLimit)}
                  </span>
                </p>
                {budgetTotals.alertsCount > 0 && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-warning tabular-nums">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    عندك {budgetTotals.alertsCount}{" "}
                    {budgetTotals.alertsCount === 1
                      ? "ميزانية محتاجة انتباه"
                      : "ميزانيات محتاجة انتباه"}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingBudget(null);
                  setBudgetModalOpen(true);
                }}
                className="ateqo-transition group inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-[15px] font-semibold text-[#FAF9F5] shadow-[0_4px_14px_rgba(22,66,60,0.18)] hover:bg-brand-hover active:scale-[0.98]"
              >
                <AnimPlusIcon size={17} />
                <span>ميزانية جديدة</span>
              </button>
            </div>

            {budgetTotals.totalLimit > 0 && (
              <div className="mt-4">
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${overallBarColor}`}
                    style={{ width: `${overallBarWidth}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[13px] text-ink-muted tabular-nums">
                  <span>المستهلك: {Math.round(budgetTotals.ratio * 100)}%</span>
                  <span>
                    {budgetTotals.remaining >= 0
                      ? `متبقي ${formatCurrency(budgetTotals.remaining)}`
                      : `زيادة ${formatCurrency(Math.abs(budgetTotals.remaining))}`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {budgetProgress.length === 0 ? (
            <div className="ateqo-card flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <AnimBudgetIcon size={24} active />
              </div>
              <h2 className="mt-3.5 text-[15px] font-bold text-ink">
                لسه مفيش ميزانيات للشهر ده
              </h2>
              <p className="mt-1 max-w-xs text-[13px] text-ink-muted">
                حدّد سقف شهري لمصاريف البيت أو القهوة أو المحل عشان عتيقو ينبّهك قبل ما تعدّيه
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingBudget(null);
                  setBudgetModalOpen(true);
                }}
                className="ateqo-transition group mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand-soft px-4 py-2.5 text-[15px] font-semibold text-brand hover:bg-brand hover:text-white"
              >
                <AnimPlusIcon size={16} />
                <span>إضافة أول ميزانية</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {budgetProgress.map((bp) => (
                <BudgetCard
                  key={bp.budget.id}
                  progress={bp}
                  workspace={
                    bp.budget.workspaceId !== "all" ? wsMap.get(bp.budget.workspaceId) : undefined
                  }
                  category={bp.budget.categoryId ? catMap.get(bp.budget.categoryId) : undefined}
                  onEdit={(p) => {
                    setEditingBudget(p.budget);
                    setBudgetModalOpen(true);
                  }}
                  onDelete={handleDeleteBudget}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RECURRING OBLIGATIONS */}
      {activeTab === "recurring" && (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="ateqo-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[13px] font-medium text-ink-muted tabular-nums">
                  إجمالي الالتزامات النشطة ({recurringTotals.activeCount})
                </p>
                <p className="mt-1 text-lg font-bold text-ink tabular-nums">
                  {formatCurrency(recurringTotals.monthlySum)}
                </p>
                {(recurringTotals.overdueCount > 0 || recurringTotals.dueCount > 0) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] tabular-nums">
                    {recurringTotals.overdueCount > 0 && (
                      <span className="font-semibold text-expense">
                        {recurringTotals.overdueCount} متأخر
                      </span>
                    )}
                    {recurringTotals.overdueCount > 0 && recurringTotals.dueCount > 0 && (
                      <span className="text-border-strong" aria-hidden="true">
                        ·
                      </span>
                    )}
                    {recurringTotals.dueCount > 0 && (
                      <span className="font-semibold text-warning">
                        {recurringTotals.dueCount} مستحق قريباً
                      </span>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingRecurring(null);
                  setRecurringModalOpen(true);
                }}
                className="ateqo-transition group inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-[15px] font-semibold text-[#FAF9F5] shadow-[0_4px_14px_rgba(22,66,60,0.18)] hover:bg-brand-hover active:scale-[0.98]"
              >
                <AnimPlusIcon size={17} />
                <span>التزام جديد</span>
              </button>
            </div>
          </div>

          {recurringStatuses.length === 0 ? (
            <div className="ateqo-card flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <AnimRepeatIcon size={24} active />
              </div>
              <h2 className="mt-3.5 text-[15px] font-bold text-ink">
                مفيش التزامات متكررة مسجلة
              </h2>
              <p className="mt-1 max-w-xs text-[13px] text-ink-muted">
                أضف الإيجار، الكهرباء، النت أو الأقساط عشان تسجّل دفعتهم بضغطة واحدة كل شهر
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingRecurring(null);
                  setRecurringModalOpen(true);
                }}
                className="ateqo-transition group mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand-soft px-4 py-2.5 text-[15px] font-semibold text-brand hover:bg-brand hover:text-white"
              >
                <AnimPlusIcon size={16} />
                <span>إضافة أول التزام</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5">
              {recurringStatuses.map((view) => (
                <RecurringCard
                  key={view.item.id}
                  view={view}
                  workspace={wsMap.get(view.item.workspaceId)}
                  wallet={walMap.get(view.item.walletId)}
                  onEdit={(v) => {
                    setEditingRecurring(v.item);
                    setRecurringModalOpen(true);
                  }}
                  onNotify={onNotify}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {budgetModalOpen && (
        <BudgetFormSheet
          month={currentMonth}
          workspaces={workspaces}
          categories={categories}
          defaultWorkspaceId={activeWorkspaceId}
          initialBudget={editingBudget}
          onClose={() => {
            setBudgetModalOpen(false);
            setEditingBudget(null);
          }}
          onSuccess={onNotify}
        />
      )}

      {recurringModalOpen && (
        <RecurringFormSheet
          workspaces={workspaces}
          wallets={wallets}
          categories={categories}
          defaultWorkspaceId={activeWorkspaceId}
          defaultWalletId={settings.defaultWalletId}
          initialItem={editingRecurring}
          onClose={() => {
            setRecurringModalOpen(false);
            setEditingRecurring(null);
          }}
          onSuccess={onNotify}
        />
      )}
    </div>
  );
}

export default PlanningPage;
