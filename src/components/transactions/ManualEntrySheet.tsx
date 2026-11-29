import { useEffect, useMemo, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { Category, Counterparty, DebtDirection, Wallet, Workspace } from "@shared/types";
import {
  AnimCheckIcon,
  AnimDebtIcon,
  AnimExpenseIcon,
  AnimIncomeIcon,
  AnimTransferIcon,
} from "@/components/ui/AnimatedIcons";
import { toLocalDateISO } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency } from "@/utils/format";

export type ManualEntryTab = "expense" | "income" | "transfer" | "debt";

export interface ManualEntrySheetProps {
  open: boolean;
  defaultTab?: ManualEntryTab;
  onClose: () => void;
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  counterparties: Counterparty[];
  activeWorkspaceId: string;
  defaultWalletId: string;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
}

const TABS: Array<{ id: ManualEntryTab; label: string }> = [
  { id: "expense", label: "مصروف" },
  { id: "income", label: "إيراد" },
  { id: "transfer", label: "تحويل" },
  { id: "debt", label: "آجل" },
];

export function ManualEntrySheet({
  open,
  defaultTab = "expense",
  onClose,
  workspaces,
  wallets,
  categories,
  counterparties,
  activeWorkspaceId,
  defaultWalletId,
  onNotify,
}: ManualEntrySheetProps) {
  const [tab, setTab] = useState<ManualEntryTab>(defaultTab);
  const [amount, setAmount] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [walletId, setWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [debtDirection, setDebtDirection] = useState<DebtDirection>("receivable");
  const [counterpartyName, setCounterpartyName] = useState("");
  const [affectsWallet, setAffectsWallet] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [date, setDate] = useState(() => toLocalDateISO(new Date()));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredCategories = useMemo(() => {
    if (tab !== "expense" && tab !== "income") return [];
    return categories.filter((c) => c.kind === tab || c.kind === "both");
  }, [categories, tab]);

  useEffect(() => {
    if (!open) return;
    setTab(defaultTab);
    setAmount("");
    const wsId =
      activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
    const walId = defaultWalletId || wallets[0]?.id || "wal-cash";
    const altWalId = wallets.find((w) => w.id !== walId)?.id || walId;
    setWorkspaceId(wsId);
    setWalletId(walId);
    setToWalletId(altWalId);
    setDebtDirection("receivable");
    setCounterpartyName("");
    setAffectsWallet(false);
    setDueDate("");
    setDate(toLocalDateISO(new Date()));
    setNote("");
    setError(null);
  }, [open, defaultTab, activeWorkspaceId, defaultWalletId, workspaces, wallets]);

  useEffect(() => {
    if (filteredCategories.length > 0 && !filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [filteredCategories, categoryId]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("اكتب مبلغ صحيح أكبر من صفر.");
      return;
    }

    const occurredAt = `${date}T${new Date().toTimeString().slice(0, 8)}`;
    const targetWsId = workspaceId || workspaces[0]?.id || "ws-personal";
    const targetWalId = walletId || wallets[0]?.id || "wal-cash";

    setSaving(true);
    setError(null);

    try {
      if (tab === "transfer") {
        if (!toWalletId || toWalletId === targetWalId) {
          setError("اختار محفظة تانية مختلفة للتحويل.");
          setSaving(false);
          return;
        }
        const tx = await ateqoRepo.addTransfer({
          amount: numericAmount,
          fromWalletId: targetWalId,
          toWalletId,
          workspaceId: targetWsId,
          note: note.trim() || "تحويل بين المحافظ",
          occurredAt,
          source: "manual",
        });
        onClose();
        onNotify(`تم تسجيل تحويل ${formatCurrency(numericAmount)}`, async () => {
          await ateqoRepo.deleteTransaction(tx.id);
        });
        return;
      }

      if (tab === "debt") {
        if (!counterpartyName.trim()) {
          setError("اكتب اسم الشخص أو العميل أو المورد.");
          setSaving(false);
          return;
        }
        const { debt } = await ateqoRepo.createDebt({
          workspaceId: targetWsId,
          counterpartyName: counterpartyName.trim(),
          direction: debtDirection,
          amount: numericAmount,
          description:
            note.trim() ||
            (debtDirection === "receivable" ? "آجل / ليك بره" : "دين / عليك لغيرك"),
          walletId: targetWalId,
          affectsWallet,
          dueDate: dueDate || undefined,
          occurredAt,
          source: "manual",
        });
        onClose();
        onNotify(
          debtDirection === "receivable"
            ? `اتسجّل ليك ${formatCurrency(numericAmount)} عند ${counterpartyName.trim()}`
            : `اتسجّل عليك ${formatCurrency(numericAmount)} لـ ${counterpartyName.trim()}`,
          async () => {
            await ateqoRepo.deleteDebt(debt.id);
          }
        );
        return;
      }

      const selectedCategory = categories.find((c) => c.id === categoryId);
      const tx = await ateqoRepo.addTransaction({
        type: tab,
        amount: numericAmount,
        workspaceId: targetWsId,
        walletId: targetWalId,
        categoryId: selectedCategory?.id,
        categoryName: selectedCategory?.name,
        note: note.trim() || selectedCategory?.name || (tab === "income" ? "إيراد" : "مصروف"),
        occurredAt,
        source: "manual",
      });
      onClose();
      onNotify(
        tab === "income"
          ? `تم تسجيل إيراد ${formatCurrency(numericAmount)}`
          : `تم تسجيل مصروف ${formatCurrency(numericAmount)}`,
        async () => {
          await ateqoRepo.deleteTransaction(tx.id);
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصلت مشكلة أثناء الحفظ.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1A1916]/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="تسجيل معاملة يدوية"
        onClick={(e) => e.stopPropagation()}
        className="ateqo-sheet max-h-[92dvh] w-full overflow-y-auto p-5 sm:max-w-lg"
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">تسجيل معاملة جديدة</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-surface-muted text-ink-muted ateqo-transition hover:bg-border/70 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Connected Segmented Control for Entry Type */}
        <div
          role="tablist"
          aria-label="نوع المعاملة"
          className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-surface-muted p-1"
        >
          {TABS.map(({ id, label }) => {
            const active = tab === id;
            const activeTextClass =
              id === "expense"
                ? "text-expense"
                : id === "income"
                  ? "text-income"
                  : id === "transfer"
                    ? "text-transfer"
                    : "text-warning";

            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(id);
                  setError(null);
                }}
                className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg py-2 text-[13px] font-semibold ateqo-transition ${
                  active
                    ? `bg-surface shadow-[0_1px_4px_rgba(26,25,22,0.08)] ${activeTextClass}`
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {id === "expense" && <AnimExpenseIcon size={15} active={active} />}
                {id === "income" && <AnimIncomeIcon size={15} active={active} />}
                {id === "transfer" && <AnimTransferIcon size={15} active={active} />}
                {id === "debt" && <AnimDebtIcon size={15} active={active} />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Oversized Amount Input */}
          <div>
            <label
              htmlFor="manual-amount-input"
              className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
            >
              المبلغ (ج.م)
            </label>
            <input
              id="manual-amount-input"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              autoFocus
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full rounded-2xl border border-border bg-surface-muted/70 px-4 py-4 text-center text-3xl font-bold text-ink tabular-nums placeholder:text-ink-subtle/60 ateqo-transition focus:border-brand focus:bg-surface focus:outline-none"
            />
          </div>

          {/* Debt Direction & Counterparty */}
          {tab === "debt" && (
            <div className="space-y-3.5 rounded-2xl bg-surface-muted/55 p-4">
              <div
                role="radiogroup"
                aria-label="اتجاه الحساب الآجل"
                className="grid grid-cols-2 rounded-xl bg-surface-muted p-1"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={debtDirection === "receivable"}
                  onClick={() => setDebtDirection("receivable")}
                  className={`cursor-pointer rounded-lg py-2 text-[13px] font-semibold ateqo-transition ${
                    debtDirection === "receivable"
                      ? "bg-surface text-income shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  ليك بره (عميل / سلف)
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={debtDirection === "payable"}
                  onClick={() => setDebtDirection("payable")}
                  className={`cursor-pointer rounded-lg py-2 text-[13px] font-semibold ateqo-transition ${
                    debtDirection === "payable"
                      ? "bg-surface text-expense shadow-[0_1px_3px_rgba(26,25,22,0.08)]"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  عليك لغيرك (مورد / دين)
                </button>
              </div>

              <div>
                <label
                  htmlFor="manual-counterparty-input"
                  className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
                >
                  اسم الشخص أو العميل أو المورد
                </label>
                <input
                  id="manual-counterparty-input"
                  type="text"
                  list="ateqo-counterparties"
                  value={counterpartyName}
                  onChange={(e) => setCounterpartyName(e.target.value)}
                  placeholder="مثلاً: الحاج سعيد، أحمد، شركة النور..."
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-subtle ateqo-transition focus:border-brand focus:outline-none"
                />
                <datalist id="ateqo-counterparties">
                  {counterparties.map((cp) => (
                    <option key={cp.id} value={cp.name} />
                  ))}
                </datalist>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-[13px] font-semibold text-ink">
                    يؤثر على رصيد المحفظة فوراً؟
                  </p>
                  <p className="text-[13px] text-ink-muted">
                    {affectsWallet
                      ? "سلف كاش: هيخصم أو يزوّد المحفظة دلوقتي"
                      : "آجل بضاعة: يتسجّل في الدفتر بدون تغيير الكاش"}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={affectsWallet}
                  onChange={(e) => setAffectsWallet(e.target.checked)}
                  className="h-5 w-5 shrink-0 cursor-pointer rounded accent-brand"
                />
              </label>
            </div>
          )}

          {/* Workspace + Wallet */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="manual-workspace-select"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                المساحة
              </label>
              <select
                id="manual-workspace-select"
                value={workspaceId}
                onChange={(e) => setWorkspaceId(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink ateqo-transition focus:border-brand focus:outline-none"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="manual-wallet-select"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                {tab === "transfer" ? "من محفظة" : "المحفظة"}
              </label>
              <select
                id="manual-wallet-select"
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
          </div>

          {/* To Wallet for transfer */}
          {tab === "transfer" && (
            <div>
              <label
                htmlFor="manual-towallet-select"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                إلى محفظة
              </label>
              <select
                id="manual-towallet-select"
                value={toWalletId}
                onChange={(e) => setToWalletId(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink ateqo-transition focus:border-transfer focus:outline-none"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id} disabled={w.id === walletId}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Category for expense/income */}
          {(tab === "expense" || tab === "income") && (
            <div>
              <label
                htmlFor="manual-category-select"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                التصنيف
              </label>
              <select
                id="manual-category-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink ateqo-transition focus:border-brand focus:outline-none"
              >
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Date (+ Due Date for debt) */}
          <div className={tab === "debt" ? "grid grid-cols-2 gap-3" : ""}>
            <div>
              <label
                htmlFor="manual-date-input"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                التاريخ
              </label>
              <input
                id="manual-date-input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink tabular-nums ateqo-transition focus:border-brand focus:outline-none"
              />
            </div>

            {tab === "debt" && (
              <div>
                <label
                  htmlFor="manual-duedate-input"
                  className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
                >
                  تاريخ الاستحقاق (اختياري)
                </label>
                <input
                  id="manual-duedate-input"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink tabular-nums ateqo-transition focus:border-brand focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Note */}
          <div>
            <label
              htmlFor="manual-note-input"
              className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
            >
              الوصف أو ملاحظة
            </label>
            <input
              id="manual-note-input"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                tab === "expense"
                  ? "مثلاً: فاتورة كهربا المحل"
                  : tab === "income"
                    ? "مثلاً: مبيعات اليوم"
                    : tab === "debt"
                      ? "مثلاً: بضاعة آجل أو سلف"
                      : "مثلاً: تحويل من الكاش لانستاباي"
              }
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-subtle ateqo-transition focus:border-brand focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-[13px] font-semibold text-expense">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3.5 text-[15px] font-bold text-[#FAF9F5] ateqo-transition hover:bg-brand-hover active:scale-[0.99] disabled:opacity-50"
          >
            <AnimCheckIcon size={18} />
            <span>{saving ? "جاري الحفظ..." : "حفظ المعاملة"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
