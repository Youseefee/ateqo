import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { Wallet, Workspace } from "@shared/types";
import { AnimCheckIcon, AnimTransferIcon } from "@/components/ui/AnimatedIcons";
import { toLocalDateISO, type WalletBalanceView } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency } from "@/utils/format";

export interface TransferSheetProps {
  open: boolean;
  onClose: () => void;
  wallets: Wallet[];
  walletBalances: WalletBalanceView[];
  workspaces: Workspace[];
  activeWorkspaceId: string;
  initialFromWalletId?: string;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
}

const INPUT_CLASS =
  "w-full px-3 py-2.5 rounded-xl bg-surface-muted/65 border border-border text-sm font-semibold text-ink focus:bg-surface focus:border-brand focus:outline-none ateqo-transition";

export function TransferSheet({
  open,
  onClose,
  wallets,
  walletBalances,
  workspaces,
  activeWorkspaceId,
  initialFromWalletId,
  onNotify,
}: TransferSheetProps) {
  const [fromWalletId, setFromWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => toLocalDateISO(new Date()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const defaultFrom = initialFromWalletId || wallets[0]?.id || "";
    const defaultTo =
      wallets.find((w) => w.id !== defaultFrom)?.id || wallets[1]?.id || defaultFrom;
    const defaultWs =
      activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "";

    setFromWalletId(defaultFrom);
    setToWalletId(defaultTo);
    setWorkspaceId(defaultWs);
    setAmount("");
    setNote("");
    setDate(toLocalDateISO(new Date()));
    setError(null);
  }, [open, initialFromWalletId, wallets, workspaces, activeWorkspaceId]);

  if (!open) return null;

  const getBalance = (id: string) =>
    walletBalances.find((wb) => wb.wallet.id === id)?.balance ?? 0;

  const handleSwap = () => {
    setFromWalletId(toWalletId);
    setToWalletId(fromWalletId);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("اكتب مبلغ صحيح أكبر من صفر.");
      return;
    }
    if (!fromWalletId || !toWalletId || fromWalletId === toWalletId) {
      setError("اختار محفظتين مختلفتين للتحويل.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const occurredAt = `${date}T${new Date().toTimeString().slice(0, 8)}`;
      const tx = await ateqoRepo.addTransfer({
        amount: numericAmount,
        fromWalletId,
        toWalletId,
        workspaceId: workspaceId || workspaces[0]?.id || "ws-personal",
        note: note.trim() || "تحويل بين المحافظ",
        occurredAt,
        source: "manual",
      });

      const fromName = wallets.find((w) => w.id === fromWalletId)?.name ?? "محفظة";
      const toName = wallets.find((w) => w.id === toWalletId)?.name ?? "محفظة";

      onClose();
      onNotify(
        `تم تحويل ${formatCurrency(numericAmount)} من ${fromName} إلى ${toName}`,
        async () => {
          await ateqoRepo.deleteTransaction(tx.id);
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصلت مشكلة أثناء تسجيل التحويل.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1A1916]/45 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="تحويل بين المحافظ"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md ateqo-sheet p-5 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-transfer-soft text-transfer flex items-center justify-center shrink-0">
              <AnimTransferIcon size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-ink truncate">تحويل بين المحافظ</h2>
              <p className="text-[13px] text-ink-muted truncate">
                انقل فلوسك بسهولة بين أي محفظتين
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl bg-surface-muted hover:bg-border/60 text-ink-muted hover:text-ink ateqo-transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Amount */}
          <div>
            <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
              المبلغ (ج.م)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              autoFocus
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full px-4 py-3.5 rounded-2xl bg-surface-muted/70 border border-border focus:bg-surface focus:border-brand focus:outline-none text-3xl font-bold text-ink placeholder:text-ink-subtle tabular-nums text-center ateqo-transition"
            />
          </div>

          {/* From & To wallets */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <div>
              <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
                من محفظة
              </label>
              <select
                value={fromWalletId}
                onChange={(e) => {
                  const next = e.target.value;
                  setFromWalletId(next);
                  if (next === toWalletId) {
                    const alt = wallets.find((w) => w.id !== next)?.id ?? "";
                    setToWalletId(alt);
                  }
                }}
                className={INPUT_CLASS}
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <p className="text-[13px] text-ink-muted mt-1.5 tabular-nums truncate">
                الرصيد: {formatCurrency(getBalance(fromWalletId))}
              </p>
            </div>

            <button
              type="button"
              onClick={handleSwap}
              aria-label="تبديل المحفظتين"
              className="group mb-7 p-2.5 rounded-xl bg-transfer-soft hover:bg-transfer/15 text-transfer ateqo-transition active:scale-95 cursor-pointer"
            >
              <AnimTransferIcon size={18} />
            </button>

            <div>
              <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
                إلى محفظة
              </label>
              <select
                value={toWalletId}
                onChange={(e) => setToWalletId(e.target.value)}
                className={INPUT_CLASS}
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id} disabled={w.id === fromWalletId}>
                    {w.name}
                  </option>
                ))}
              </select>
              <p className="text-[13px] text-ink-muted mt-1.5 tabular-nums truncate">
                الرصيد: {formatCurrency(getBalance(toWalletId))}
              </p>
            </div>
          </div>

          {/* Workspace + Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
                المساحة
              </label>
              <select
                value={workspaceId}
                onChange={(e) => setWorkspaceId(e.target.value)}
                className={INPUT_CLASS}
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
                التاريخ
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          {/* Note */}
          <div>
            <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
              ملاحظة (اختياري)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثلاً: إيداع من الدرج للبنك"
              className={`${INPUT_CLASS} placeholder:text-ink-subtle font-normal`}
            />
          </div>

          {error && (
            <p className="text-[13px] font-semibold text-expense bg-expense-soft rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="group w-full py-3.5 px-5 rounded-2xl text-[15px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.20)] active:scale-[0.99] ateqo-transition inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <AnimCheckIcon size={18} />
            <span>{saving ? "جاري التحويل..." : "تأكيد التحويل"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
