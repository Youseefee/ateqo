import { AlertTriangle, CheckCircle2, Pencil, ShieldAlert } from "lucide-react";
import type { Category, Workspace } from "@shared/types";
import { AnimTrashIcon } from "@/components/ui/AnimatedIcons";
import type { BudgetProgressView } from "@/db/calculations";
import { formatCurrency } from "@/utils/format";

export interface BudgetCardProps {
  progress: BudgetProgressView;
  workspace?: Workspace;
  category?: Category;
  onEdit: (progress: BudgetProgressView) => void;
  onDelete: (budgetId: string) => void;
}

export function BudgetCard({
  progress,
  workspace,
  category,
  onEdit,
  onDelete,
}: BudgetCardProps) {
  const { budget, spent, limit, remaining, ratio, status } = progress;
  const pct = Math.round(ratio * 100);
  const clampedWidth = Math.min(100, Math.max(0, pct));

  const title = category
    ? category.name
    : workspace
      ? `ميزانية ${workspace.name}`
      : "الميزانية العامة";

  const barColor =
    status === "exceeded" || pct >= 100
      ? "bg-expense"
      : status === "warning" || pct >= 80
        ? "bg-accent"
        : "bg-brand";

  const borderTint =
    status === "exceeded"
      ? "border-expense/35"
      : status === "warning"
        ? "border-accent/45"
        : "border-border";

  const scopeLabel = workspace && category ? workspace.name : !workspace ? "كل المساحات" : null;

  return (
    <div className={`ateqo-card ateqo-shimmer-card ateqo-transition p-5 animate-ateqo-card ${borderTint}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-bold text-ink">{title}</h3>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] tabular-nums">
            {scopeLabel && (
              <>
                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                  {workspace && category && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: workspace.color }}
                    />
                  )}
                  {scopeLabel}
                </span>
                <span className="text-border-strong" aria-hidden="true">
                  ·
                </span>
              </>
            )}

            {status === "exceeded" && (
              <span className="inline-flex items-center gap-1 font-semibold text-expense">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                عدّيت الحد ({pct}%)
              </span>
            )}
            {status === "warning" && (
              <span className="inline-flex items-center gap-1 font-semibold text-warning">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                قرّبت من الحد ({pct}%)
              </span>
            )}
            {status === "ok" && (
              <span className="inline-flex items-center gap-1 font-semibold text-income">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                في الأمان ({pct}%)
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onEdit(progress)}
            aria-label="تعديل الميزانية"
            className="ateqo-transition flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink-muted hover:border-border-strong hover:bg-surface-muted hover:text-ink"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(budget.id)}
            aria-label="حذف الميزانية"
            className="ateqo-transition group flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink-muted hover:border-expense/35 hover:bg-expense-soft hover:text-expense"
          >
            <AnimTrashIcon size={16} />
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mt-4">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${barColor}`}
            style={{ width: `${clampedWidth}%` }}
          />
        </div>

        <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-border/70 pt-3 text-[13px]">
          <div>
            <span className="block text-ink-muted">المصروف</span>
            <span className="mt-0.5 block text-base font-extrabold text-ink ateqo-num">
              {formatCurrency(spent)}
            </span>
          </div>
          <div>
            <span className="block text-ink-muted">الحد</span>
            <span className="mt-0.5 block text-base font-bold text-ink-muted ateqo-num">
              {formatCurrency(limit)}
            </span>
          </div>
          <div className="text-left">
            {remaining >= 0 ? (
              <>
                <span className="block text-ink-muted">متبقي</span>
                <span className="mt-0.5 block text-base font-extrabold text-income ateqo-num">
                  {formatCurrency(remaining)}
                </span>
              </>
            ) : (
              <>
                <span className="block text-expense">زيادة</span>
                <span className="mt-0.5 block text-base font-extrabold text-expense ateqo-num">
                  {formatCurrency(Math.abs(remaining))}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default BudgetCard;
