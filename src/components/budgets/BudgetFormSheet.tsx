import { useState } from "react";
import { X } from "lucide-react";
import type { Budget, Category, Workspace } from "@shared/types";
import { AnimBudgetIcon, AnimCheckIcon } from "@/components/ui/AnimatedIcons";
import { ateqoRepo } from "@/db/repository";

export interface BudgetFormSheetProps {
  month: string;
  workspaces: Workspace[];
  categories: Category[];
  defaultWorkspaceId: string;
  initialBudget?: Budget | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function BudgetFormSheet({
  month,
  workspaces,
  categories,
  defaultWorkspaceId,
  initialBudget,
  onClose,
  onSuccess,
}: BudgetFormSheetProps) {
  const expenseCategories = categories.filter((c) => c.kind === "expense" || c.kind === "both");

  const [workspaceId, setWorkspaceId] = useState<string>(
    initialBudget?.workspaceId ?? defaultWorkspaceId ?? "all"
  );
  const [categoryId, setCategoryId] = useState<string>(initialBudget?.categoryId ?? "");
  const [limitAmount, setLimitAmount] = useState<string>(
    initialBudget ? String(initialBudget.limitAmount) : ""
  );
  const [warningPercent, setWarningPercent] = useState<number>(
    Math.round((initialBudget?.warningThreshold ?? 0.8) * 100)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(limitAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError("اكتب حد ميزانية صحيح أكبر من صفر");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await ateqoRepo.upsertBudget({
        id: initialBudget?.id,
        month,
        workspaceId,
        categoryId: categoryId || undefined,
        limitAmount: numeric,
        warningThreshold: Math.min(0.99, Math.max(0.5, warningPercent / 100)),
      });
      onSuccess(initialBudget ? "تم تحديث الميزانية الشهرية" : "تم إضافة الميزانية الشهرية");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصلت مشكلة أثناء حفظ الميزانية");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1A1916]/45 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="ateqo-sheet w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <AnimBudgetIcon size={20} active />
            </div>
            <div>
              <h2 className="text-lg font-bold text-ink">
                {initialBudget ? "تعديل الميزانية" : "ميزانية شهرية جديدة"}
              </h2>
              <p className="text-[13px] text-ink-muted">
                حدّد سقف مصاريفك عشان تنبّهك قبل ما تعدّيه
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="ateqo-transition flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-canvas text-ink-muted hover:border-border-strong hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Workspace selector */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">المساحة</label>
            <div
              role="radiogroup"
              aria-label="اختيار المساحة"
              className="flex flex-wrap gap-1.5 rounded-xl border border-border/70 bg-surface-muted p-1"
            >
              <button
                type="button"
                role="radio"
                aria-checked={workspaceId === "all"}
                onClick={() => setWorkspaceId("all")}
                className={`ateqo-transition flex-1 rounded-lg px-3 py-2 text-[13px] ${
                  workspaceId === "all"
                    ? "bg-surface font-bold text-brand shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                    : "font-medium text-ink-muted hover:text-ink"
                }`}
              >
                الكل
              </button>
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  role="radio"
                  aria-checked={workspaceId === ws.id}
                  onClick={() => setWorkspaceId(ws.id)}
                  className={`ateqo-transition flex-1 rounded-lg px-3 py-2 text-[13px] ${
                    workspaceId === ws.id
                      ? "bg-surface font-bold text-brand shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                      : "font-medium text-ink-muted hover:text-ink"
                  }`}
                >
                  {ws.name}
                </button>
              ))}
            </div>
          </div>

          {/* Category (optional) */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
              التصنيف (اختياري، سيبه فاضي لميزانية المساحة كلها)
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface"
            >
              <option value="">كل مصاريف المساحة</option>
              {expenseCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {/* Limit Amount */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
              الحد الشهري (ج.م)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="1"
              step="any"
              value={limitAmount}
              onChange={(e) => setLimitAmount(e.target.value)}
              placeholder="مثال: 3000"
              className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-4 py-3 text-lg font-bold text-ink tabular-nums outline-none focus:border-brand focus:bg-surface"
              required
            />
          </div>

          {/* Warning Threshold */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[13px]">
              <span className="font-semibold text-ink-muted">تنبيه عند الوصول لنسبة</span>
              <span className="font-bold text-accent tabular-nums">{warningPercent}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={warningPercent}
              onChange={(e) => setWarningPercent(Number(e.target.value))}
              className="w-full accent-[#B87D28]"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-expense/30 bg-expense-soft px-3.5 py-2.5 text-[13px] font-medium text-expense">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="ateqo-transition group flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-[15px] font-semibold text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.20)] hover:bg-brand-hover active:scale-[0.99] disabled:opacity-50"
          >
            <AnimCheckIcon size={18} />
            <span>
              {submitting ? "جاري الحفظ..." : initialBudget ? "حفظ التعديلات" : "إضافة الميزانية"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default BudgetFormSheet;
