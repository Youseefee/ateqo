import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { DebtRecord, Wallet } from "@shared/types";
import {
  AnimCheckIcon,
  AnimDebtIcon,
  AnimWalletIcon,
} from "@/components/ui/AnimatedIcons";
import { toLocalDateISO } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency } from "@/utils/format";

export interface SettleDebtSheetProps {
  debts: DebtRecord[];
  initialDebtId?: string;
  wallets: Wallet[];
  defaultWalletId: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function SettleDebtSheet({
  debts,
  initialDebtId,
  wallets,
  defaultWalletId,
  onClose,
  onSuccess,
}: SettleDebtSheetProps) {
  const openDebts = debts.filter((d) => d.status !== "settled" && d.remainingAmount > 0);
  const [selectedDebtId, setSelectedDebtId] = useState<string>(
    initialDebtId && openDebts.some((d) => d.id === initialDebtId)
      ? initialDebtId
      : openDebts[0]?.id ?? ""
  );

  const selectedDebt = openDebts.find((d) => d.id === selectedDebtId) ?? openDebts[0];

  const [amount, setAmount] = useState<string>(
    selectedDebt ? String(selectedDebt.remainingAmount) : ""
  );
  const [walletId, setWalletId] = useState<string>(
    defaultWalletId || wallets[0]?.id || "wal-cash"
  );
  const [note, setNote] = useState<string>("");
  const [date, setDate] = useState<string>(toLocalDateISO(new Date()));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedDebt) {
      setAmount(String(selectedDebt.remainingAmount));
    }
  }, [selectedDebt?.id]);

  if (!selectedDebt) return null;

  const isReceivable = selectedDebt.direction === "receivable";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError("اكتب مبلغ صحيح أكبر من صفر");
      return;
    }
    if (numeric > selectedDebt.remainingAmount) {
      setError(`أقصى مبلغ ممكن تسجّله هو ${formatCurrency(selectedDebt.remainingAmount)}`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const settledAt =
        date === toLocalDateISO(new Date())
          ? new Date().toISOString()
          : new Date(`${date}T12:00:00`).toISOString();

      await ateqoRepo.settleDebt({
        debtId: selectedDebt.id,
        amount: numeric,
        walletId,
        note: note.trim() || undefined,
        settledAt,
      });

      onSuccess(
        isReceivable
          ? `تم تسجيل تحصيل ${formatCurrency(numeric)} من ${selectedDebt.counterpartyName}`
          : `تم تسجيل سداد ${formatCurrency(numeric)} لـ ${selectedDebt.counterpartyName}`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصلت مشكلة أثناء تسجيل السداد");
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
        role="dialog"
        aria-modal="true"
        aria-label={isReceivable ? "تسجيل تحصيل دفعة" : "تسجيل سداد دفعة"}
        className="ateqo-sheet w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <AnimDebtIcon size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-ink">
                {isReceivable ? "تسجيل تحصيل دفعة" : "تسجيل سداد دفعة"}
              </h2>
              <p className="text-[13px] text-ink-muted">{selectedDebt.counterpartyName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-surface-muted text-ink-muted ateqo-transition hover:bg-border/70 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Debt picker if multiple open debts */}
          {openDebts.length > 1 && (
            <div>
              <label
                htmlFor="settle-debt-select"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                اختار الحساب
              </label>
              <select
                id="settle-debt-select"
                value={selectedDebt.id}
                onChange={(e) => setSelectedDebtId(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink ateqo-transition focus:border-brand focus:outline-none"
              >
                {openDebts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.description} · متبقي {formatCurrency(d.remainingAmount)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Amount input + Full settlement shortcut */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="settle-amount-input"
                className="text-[13px] font-semibold text-ink-muted"
              >
                المبلغ (ج.م)
              </label>
              <button
                type="button"
                onClick={() => setAmount(String(selectedDebt.remainingAmount))}
                className="cursor-pointer text-[13px] font-semibold text-brand tabular-nums ateqo-transition hover:underline"
              >
                سداد كامل ({formatCurrency(selectedDebt.remainingAmount)})
              </button>
            </div>
            <input
              id="settle-amount-input"
              type="number"
              inputMode="decimal"
              step="any"
              min="0.01"
              max={selectedDebt.remainingAmount}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full rounded-2xl border border-border bg-surface-muted/70 px-4 py-3.5 text-center text-3xl font-bold text-ink tabular-nums placeholder:text-ink-subtle/60 ateqo-transition focus:border-brand focus:bg-surface focus:outline-none"
              required
            />
          </div>

          {/* Wallet picker */}
          <div>
            <label
              htmlFor="settle-wallet-select"
              className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink-muted"
            >
              <AnimWalletIcon size={15} />
              <span>{isReceivable ? "الفلوس دخلت أنهي محفظة؟" : "الفلوس خرجت من أنهي محفظة؟"}</span>
            </label>
            <select
              id="settle-wallet-select"
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink ateqo-transition focus:border-brand focus:outline-none"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          {/* Date & Note */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settle-date-input"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                التاريخ
              </label>
              <input
                id="settle-date-input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink tabular-nums ateqo-transition focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="settle-note-input"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                ملاحظة (اختياري)
              </label>
              <input
                id="settle-note-input"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثال: دفعة كاش"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-subtle ateqo-transition focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-[13px] font-semibold text-expense">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3.5 text-[15px] font-bold text-[#FAF9F5] ateqo-transition hover:bg-brand-hover active:scale-[0.99] disabled:opacity-50"
          >
            <AnimCheckIcon size={18} />
            <span>{submitting ? "جاري الحفظ..." : "تأكيد السداد"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default SettleDebtSheet;
