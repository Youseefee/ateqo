import { useState } from "react";
import { X } from "lucide-react";
import type { Category, RecurringCadence, RecurringItem, Wallet, Workspace } from "@shared/types";
import { AnimCheckIcon, AnimRepeatIcon } from "@/components/ui/AnimatedIcons";
import { toLocalDateISO } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";

export interface RecurringFormSheetProps {
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  defaultWorkspaceId: string;
  defaultWalletId: string;
  initialItem?: RecurringItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function RecurringFormSheet({
  workspaces,
  wallets,
  categories,
  defaultWorkspaceId,
  defaultWalletId,
  initialItem,
  onClose,
  onSuccess,
}: RecurringFormSheetProps) {
  const fallbackWs =
    defaultWorkspaceId === "all" ? workspaces[0]?.id ?? "ws-personal" : defaultWorkspaceId;
  const expenseCategories = categories.filter((c) => c.kind === "expense" || c.kind === "both");

  const [title, setTitle] = useState(initialItem?.title ?? "");
  const [amount, setAmount] = useState(initialItem ? String(initialItem.amount) : "");
  const [cadence, setCadence] = useState<RecurringCadence>(initialItem?.cadence ?? "monthly");
  const [workspaceId, setWorkspaceId] = useState(initialItem?.workspaceId ?? fallbackWs);
  const [walletId, setWalletId] = useState(
    initialItem?.walletId ?? defaultWalletId ?? wallets[0]?.id ?? "wal-cash"
  );
  const [categoryId, setCategoryId] = useState(
    initialItem?.categoryId ?? expenseCategories[0]?.id ?? "cat-bills"
  );
  const [nextDueDate, setNextDueDate] = useState(
    initialItem?.nextDueDate ?? toLocalDateISO(new Date())
  );
  const [notes, setNotes] = useState(initialItem?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!title.trim()) {
      setError("اكتب اسم الالتزام (مثال: إيجار المحل أو فاتورة النت)");
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError("اكتب مبلغ صحيح أكبر من صفر");
      return;
    }

    const dueDay = Number(nextDueDate.split("-")[2]) || 1;
    setSubmitting(true);
    setError(null);
    try {
      if (initialItem) {
        await ateqoRepo.updateRecurringItem(initialItem.id, {
          title: title.trim(),
          amount: numeric,
          cadence,
          workspaceId,
          walletId,
          categoryId,
          dueDay,
          nextDueDate,
          notes: notes.trim() || undefined,
        });
        onSuccess("تم تحديث الالتزام المتكرر");
      } else {
        await ateqoRepo.createRecurringItem({
          title: title.trim(),
          type: "expense",
          amount: numeric,
          cadence,
          workspaceId,
          walletId,
          categoryId,
          dueDay,
          nextDueDate,
          isActive: true,
          notes: notes.trim() || undefined,
        });
        onSuccess("تم إضافة الالتزام المتكرر بنجاح");
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصلت مشكلة أثناء حفظ الالتزام");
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
        className="ateqo-sheet max-h-[92vh] w-full max-w-md overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <AnimRepeatIcon size={20} active />
            </div>
            <div>
              <h2 className="text-lg font-bold text-ink">
                {initialItem ? "تعديل التزام متكرر" : "التزام متكرر جديد"}
              </h2>
              <p className="text-[13px] text-ink-muted">
                إيجار، كهرباء، أقساط أو اشتراكات شهرية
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
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
              اسم الالتزام
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: إيجار الشقة، فاتورة النت، قسط الجمعية"
              className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
                المبلغ (ج.م)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] font-bold text-ink tabular-nums outline-none focus:border-brand focus:bg-surface"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
                التكرار
              </label>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as RecurringCadence)}
                className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface"
              >
                <option value="monthly">شهري</option>
                <option value="weekly">أسبوعي</option>
                <option value="yearly">سنوي</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
                المساحة
              </label>
              <select
                value={workspaceId}
                onChange={(e) => setWorkspaceId(e.target.value)}
                className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
                المحفظة
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
                التصنيف
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface"
              >
                {expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
                تاريخ الاستحقاق القادم
              </label>
              <input
                type="date"
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3 py-2.5 text-[15px] text-ink tabular-nums outline-none focus:border-brand focus:bg-surface"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-semibold text-ink-muted">
              ملاحظات (اختياري)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: رقم الحساب أو ملاحظة تذكير"
              className="ateqo-transition w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface"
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
              {submitting ? "جاري الحفظ..." : initialItem ? "حفظ التعديلات" : "إضافة الالتزام"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default RecurringFormSheet;
