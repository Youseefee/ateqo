import { useEffect, useMemo, useState, type FormEvent } from "react";
import { FolderTree, Plus, Users, X } from "lucide-react";
import { INCOME_SOURCE_LABELS, PAYROLL_KIND_LABELS } from "@shared/defaults";
import type {
  Category,
  Counterparty,
  DebtDirection,
  IncomeSourceKind,
  PayrollKind,
  Transaction,
  Wallet,
  Workspace,
} from "@shared/types";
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
  editingTransaction?: Transaction | null;
  onClose: () => void;
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  counterparties: Counterparty[];
  activeWorkspaceId: string;
  defaultWalletId: string;
  onSaved?: () => void;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
}

const TABS: Array<{ id: ManualEntryTab; label: string }> = [
  { id: "expense", label: "مصروف" },
  { id: "income", label: "إيراد" },
  { id: "transfer", label: "تحويل" },
  { id: "debt", label: "آجل" },
];

const EXPENSE_TREE_ROOTS = [
  { id: "cat-tree-home", label: "البيت", color: "#C98212", defaultWs: "ws-family" },
  { id: "cat-tree-shop", label: "المحل", color: "#147A5E", defaultWs: "ws-shop" },
  { id: "cat-tree-sadaqah", label: "صدقة", color: "#367A4B", defaultWs: "ws-personal" },
  { id: "cat-tree-zakah", label: "زكاة", color: "#5C4FB3", defaultWs: "ws-personal" },
  { id: "other", label: "أخرى", color: "#1B668E", defaultWs: "" },
] as const;

const PAYROLL_KINDS: PayrollKind[] = ["salary", "advance", "bonus", "gift", "deduction"];
const INCOME_SOURCES: IncomeSourceKind[] = ["profit", "debt_return", "project"];
const WORKERS_STORAGE_KEY = "ateqo_workers_list_v1";

function loadSavedWorkers(): string[] {
  try {
    const raw = localStorage.getItem(WORKERS_STORAGE_KEY);
    if (!raw) return ["أحمد", "محمد", "محمود"];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
    }
  } catch {
    // ignore
  }
  return ["أحمد", "محمد", "محمود"];
}

function saveWorkerName(name: string, existing: string[]): string[] {
  const clean = name.trim();
  if (!clean) return existing;
  if (existing.includes(clean)) return existing;
  const next = [clean, ...existing].slice(0, 25);
  try {
    localStorage.setItem(WORKERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function mapTxTypeToTab(type: Transaction["type"]): ManualEntryTab {
  if (type === "income" || type === "debt_settlement_in") return "income";
  if (type === "transfer") return "transfer";
  if (type === "debt_receivable" || type === "debt_payable") return "debt";
  return "expense";
}

export function ManualEntrySheet({
  open,
  defaultTab = "expense",
  editingTransaction = null,
  onClose,
  workspaces,
  wallets,
  categories,
  counterparties,
  activeWorkspaceId,
  defaultWalletId,
  onSaved,
  onNotify,
}: ManualEntrySheetProps) {
  const isEditing = Boolean(editingTransaction);

  const [tab, setTab] = useState<ManualEntryTab>(defaultTab);
  const [amount, setAmount] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [walletId, setWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [treeRootId, setTreeRootId] = useState<string>("cat-tree-home");
  const [categoryId, setCategoryId] = useState("");
  const [workers, setWorkers] = useState<string[]>(() => loadSavedWorkers());
  const [workerName, setWorkerName] = useState("");
  const [payrollKind, setPayrollKind] = useState<PayrollKind>("salary");
  const [incomeSource, setIncomeSource] = useState<IncomeSourceKind>("profit");
  const [debtDirection, setDebtDirection] = useState<DebtDirection>("receivable");
  const [counterpartyName, setCounterpartyName] = useState("");
  const [affectsWallet, setAffectsWallet] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [date, setDate] = useState(() => toLocalDateISO(new Date()));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredIncomeCategories = useMemo(
    () => categories.filter((c) => c.kind === "income" || c.kind === "both"),
    [categories]
  );

  const expenseBranchCategories = useMemo(() => {
    const expCats = categories.filter((c) => c.kind === "expense" || c.kind === "both");
    if (treeRootId === "cat-tree-sadaqah" || treeRootId === "cat-tree-zakah") {
      return [];
    }
    if (treeRootId === "other") {
      const rootIds = new Set(EXPENSE_TREE_ROOTS.map((r) => r.id));
      return expCats.filter((c) => !rootIds.has(c.id as never) && !c.parentId);
    }
    return expCats.filter((c) => c.parentId === treeRootId);
  }, [categories, treeRootId]);

  const isPayrollSelected =
    tab === "expense" &&
    (categoryId === "cat-tree-shop-payroll" || categoryId === "cat-wages");

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editingTransaction) {
      const nextTab = mapTxTypeToTab(editingTransaction.type);
      setTab(nextTab);
      setAmount(String(editingTransaction.amount));
      setWorkspaceId(editingTransaction.workspaceId);
      setWalletId(editingTransaction.walletId);
      setToWalletId(
        editingTransaction.toWalletId ||
          wallets.find((w) => w.id !== editingTransaction.walletId)?.id ||
          editingTransaction.walletId
      );

      const cat = categories.find((c) => c.id === editingTransaction.categoryId);
      if (nextTab === "expense") {
        if (cat?.id === "cat-tree-sadaqah" || cat?.id === "cat-tree-zakah") {
          setTreeRootId(cat.id);
          setCategoryId(cat.id);
        } else if (cat?.parentId) {
          setTreeRootId(cat.parentId);
          setCategoryId(cat.id);
        } else if (cat) {
          setTreeRootId("other");
          setCategoryId(cat.id);
        } else {
          setTreeRootId("cat-tree-home");
          setCategoryId("cat-tree-home-veg");
        }
      } else {
        setCategoryId(editingTransaction.categoryId || filteredIncomeCategories[0]?.id || "");
      }

      setWorkerName(editingTransaction.workerName || "");
      setPayrollKind(editingTransaction.payrollKind || "salary");
      setIncomeSource(editingTransaction.incomeSource || "profit");
      setDebtDirection(
        editingTransaction.type === "debt_payable" ? "payable" : "receivable"
      );
      setCounterpartyName(editingTransaction.counterpartyName || "");
      setAffectsWallet(Boolean(editingTransaction.affectsWallet));
      setDueDate("");
      setDate(toLocalDateISO(new Date(editingTransaction.occurredAt)));
      setNote(editingTransaction.note || "");
      return;
    }

    setTab(defaultTab);
    setAmount("");
    const wsId =
      activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
    const walId = defaultWalletId || wallets[0]?.id || "wal-cash";
    const altWalId = wallets.find((w) => w.id !== walId)?.id || walId;
    setWorkspaceId(wsId);
    setWalletId(walId);
    setToWalletId(altWalId);
    const defaultRoot = wsId === "ws-shop" ? "cat-tree-shop" : "cat-tree-home";
    setTreeRootId(defaultRoot);
    setCategoryId(
      defaultTab === "income"
        ? filteredIncomeCategories[0]?.id || "cat-sales"
        : defaultRoot === "cat-tree-shop"
          ? "cat-tree-shop-ops"
          : "cat-tree-home-veg"
    );
    setWorkerName("");
    setPayrollKind("salary");
    setIncomeSource("profit");
    setDebtDirection("receivable");
    setCounterpartyName("");
    setAffectsWallet(false);
    setDueDate("");
    setDate(toLocalDateISO(new Date()));
    setNote("");
  }, [
    open,
    editingTransaction,
    defaultTab,
    activeWorkspaceId,
    defaultWalletId,
    workspaces,
    wallets,
    categories,
    filteredIncomeCategories,
  ]);

  // Keep categoryId synchronized when switching expense tree root
  useEffect(() => {
    if (tab !== "expense") return;
    if (treeRootId === "cat-tree-sadaqah" || treeRootId === "cat-tree-zakah") {
      setCategoryId(treeRootId);
      return;
    }
    if (
      expenseBranchCategories.length > 0 &&
      !expenseBranchCategories.some((c) => c.id === categoryId)
    ) {
      setCategoryId(expenseBranchCategories[0].id);
    }
  }, [tab, treeRootId, expenseBranchCategories, categoryId]);

  useEffect(() => {
    if (tab !== "income") return;
    if (
      filteredIncomeCategories.length > 0 &&
      !filteredIncomeCategories.some((c) => c.id === categoryId)
    ) {
      setCategoryId(filteredIncomeCategories[0].id);
    }
  }, [tab, filteredIncomeCategories, categoryId]);

  const computedTreePath = useMemo(() => {
    if (tab === "expense") {
      const rootMeta = EXPENSE_TREE_ROOTS.find((r) => r.id === treeRootId);
      if (treeRootId === "cat-tree-sadaqah" || treeRootId === "cat-tree-zakah") {
        return rootMeta?.label ?? "";
      }
      const subCat = categories.find((c) => c.id === categoryId);
      const parts: string[] = [];
      if (rootMeta && treeRootId !== "other") parts.push(rootMeta.label);
      if (subCat) parts.push(subCat.name);
      if (isPayrollSelected) {
        if (workerName.trim()) parts.push(workerName.trim());
        parts.push(PAYROLL_KIND_LABELS[payrollKind]);
      }
      return parts.join(" › ");
    }
    if (tab === "income") {
      const wsName = workspaces.find((w) => w.id === workspaceId)?.name;
      if (incomeSource === "project" && wsName) {
        return `${INCOME_SOURCE_LABELS.project} › ${wsName}`;
      }
      return INCOME_SOURCE_LABELS[incomeSource];
    }
    return "";
  }, [
    tab,
    treeRootId,
    categoryId,
    categories,
    isPayrollSelected,
    workerName,
    payrollKind,
    incomeSource,
    workspaceId,
    workspaces,
  ]);

  if (!open) return null;

  const handleSelectTreeRoot = (rootId: string, suggestedWs: string) => {
    setTreeRootId(rootId);
    if (!isEditing && suggestedWs && workspaces.some((w) => w.id === suggestedWs)) {
      setWorkspaceId(suggestedWs);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normalizedAmount = amount
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[٬,،\s]/g, "")
      .trim();
    const numericAmount = Number(normalizedAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("اكتب مبلغ صحيح أكبر من صفر.");
      return;
    }

    const occurredAt = editingTransaction
      ? `${date}T${editingTransaction.occurredAt.slice(11, 19) || "12:00:00"}`
      : `${date}T${new Date().toTimeString().slice(0, 8)}`;
    const targetWsId = workspaceId || workspaces[0]?.id || "ws-personal";
    const targetWalId = walletId || wallets[0]?.id || "wal-cash";

    setSaving(true);
    setError(null);

    try {
      // Save worker name for quick reuse next time
      const cleanWorker = isPayrollSelected ? workerName.trim() : "";
      if (cleanWorker) {
        setWorkers((prev) => saveWorkerName(cleanWorker, prev));
      }

      // === EDIT EXISTING TRANSACTION ===
      if (editingTransaction) {
        const selectedCategory = categories.find((c) => c.id === categoryId);
        if (tab === "transfer" && (!toWalletId || toWalletId === targetWalId)) {
          setError("اختار محفظة تانية مختلفة للتحويل.");
          setSaving(false);
          return;
        }

        const nextType =
          tab === "transfer"
            ? "transfer"
            : tab === "income"
              ? editingTransaction.type === "debt_settlement_in"
                ? "debt_settlement_in"
                : "income"
              : tab === "debt"
                ? debtDirection === "payable"
                  ? "debt_payable"
                  : "debt_receivable"
                : editingTransaction.type === "debt_settlement_out"
                  ? "debt_settlement_out"
                  : "expense";

        await ateqoRepo.updateTransaction(editingTransaction.id, {
          type: nextType,
          amount: numericAmount,
          workspaceId: targetWsId,
          walletId: targetWalId,
          toWalletId: tab === "transfer" ? toWalletId : undefined,
          categoryId: tab === "expense" || tab === "income" ? selectedCategory?.id : undefined,
          categoryName:
            tab === "expense" || tab === "income"
              ? selectedCategory?.name
              : editingTransaction.categoryName,
          categoryPath: computedTreePath || undefined,
          workerName: cleanWorker || undefined,
          payrollKind: isPayrollSelected ? payrollKind : undefined,
          incomeSource: tab === "income" ? incomeSource : undefined,
          counterpartyName: tab === "debt" ? counterpartyName.trim() || undefined : editingTransaction.counterpartyName,
          note:
            note.trim() ||
            computedTreePath ||
            selectedCategory?.name ||
            editingTransaction.note ||
            "معاملة",
          occurredAt,
        });

        onSaved?.();
        onClose();
        onNotify(`تم تعديل المعاملة (${formatCurrency(numericAmount)})`);
        return;
      }

      // === CREATE NEW ===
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
        onSaved?.();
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
            (debtDirection === "receivable" ? "دين ليك عند ناس بره" : "بضاعة آجلة / دين عليك"),
          walletId: targetWalId,
          affectsWallet,
          dueDate: dueDate || undefined,
          occurredAt,
          source: "manual",
        });
        onSaved?.();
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
        categoryPath: computedTreePath || undefined,
        workerName: cleanWorker || undefined,
        payrollKind: isPayrollSelected ? payrollKind : undefined,
        incomeSource: tab === "income" ? incomeSource : undefined,
        note:
          note.trim() ||
          computedTreePath ||
          selectedCategory?.name ||
          (tab === "income" ? "إيراد" : "مصروف"),
        occurredAt,
        source: "manual",
      });
      onSaved?.();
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
      className="fixed inset-0 z-[70] flex items-end justify-center bg-[#1A1916]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? "تعديل المعاملة" : "تسجيل معاملة يدوية"}
        onClick={(e) => e.stopPropagation()}
        className="ateqo-sheet flex max-h-[min(92dvh,calc(100dvh-var(--ateqo-safe-top)-0.5rem))] w-full max-w-full flex-col overflow-hidden sm:max-w-lg animate-ateqo-sheet-in"
      >
        {/* Fixed Header */}
        <div className="shrink-0 border-b border-border bg-surface px-4 pt-4 pb-3 sm:px-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-bold text-ink truncate">
              {isEditing ? "تعديل المعاملة" : "معاملة جديدة"}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-surface-muted text-ink-muted ateqo-transition hover:bg-border/70 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Connected Segmented Control for Entry Type */}
          <div
            role="tablist"
            aria-label="نوع المعاملة"
            className="grid grid-cols-4 gap-1 rounded-xl bg-surface-muted p-1"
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
                  className={`flex min-w-0 cursor-pointer items-center justify-center gap-1 rounded-lg px-1 py-2 text-[12px] sm:text-[13px] font-semibold whitespace-nowrap ateqo-transition ${
                    active
                      ? `bg-surface shadow-[0_1px_4px_rgba(26,25,22,0.08)] ${activeTextClass}`
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {id === "expense" && <AnimExpenseIcon size={14} active={active} className="shrink-0" />}
                  {id === "income" && <AnimIncomeIcon size={14} active={active} className="shrink-0" />}
                  {id === "transfer" && <AnimTransferIcon size={14} active={active} className="shrink-0" />}
                  {id === "debt" && <AnimDebtIcon size={14} active={active} className="shrink-0" />}
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form
          id="manual-entry-form"
          noValidate
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 space-y-4 bg-canvas"
        >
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
              type="text"
              inputMode="decimal"
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full min-w-0 rounded-2xl border border-border bg-surface-muted/70 px-4 py-3.5 text-center text-3xl font-extrabold text-ink ateqo-num placeholder:text-ink-subtle/60 ateqo-transition focus:border-brand focus:bg-surface focus:outline-none"
            />
          </div>

          {/* === EXPENSE TREE SELECTOR (بيت / محل / صدقة / زكاة -> فروع -> قبض عمال) === */}
          {tab === "expense" && (
            <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/45 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-ink">
                  <FolderTree className="h-4 w-4 text-brand" />
                  <span>التصنيف</span>
                </span>
                {computedTreePath && (
                  <span className="truncate max-w-[190px] rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand">
                    {computedTreePath}
                  </span>
                )}
              </div>

              {/* Level 1: Root Branches */}
              <div className="grid grid-cols-5 gap-1.5">
                {EXPENSE_TREE_ROOTS.map((root) => {
                  const selected = treeRootId === root.id;
                  return (
                    <button
                      key={root.id}
                      type="button"
                      onClick={() => handleSelectTreeRoot(root.id, root.defaultWs)}
                      style={
                        selected
                          ? { backgroundColor: root.color, borderColor: root.color }
                          : undefined
                      }
                      className={`cursor-pointer rounded-xl border py-2 px-1 text-center text-[12px] font-bold ateqo-transition ${
                        selected
                          ? "text-white shadow-xs"
                          : "border-border bg-surface text-ink-muted hover:text-ink"
                      }`}
                    >
                      {root.label}
                    </button>
                  );
                })}
              </div>

              {/* Level 2: Sub-branches */}
              {expenseBranchCategories.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {expenseBranchCategories.map((cat) => {
                    const active = categoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryId(cat.id)}
                        className={`cursor-pointer rounded-xl px-3 py-1.5 text-[12px] font-semibold border ateqo-transition ${
                          active
                            ? "border-brand bg-brand text-[#FAF9F5]"
                            : "border-border bg-surface text-ink-muted hover:border-brand/40 hover:text-ink"
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Level 3: Shop Payroll -> Worker Name -> مرتب / سلفة / حافز / هدية / خصم */}
              {isPayrollSelected && (
                <div className="space-y-2.5 rounded-xl border border-brand/25 bg-surface p-3 animate-ateqo-fade-up">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-brand">
                    <Users className="h-3.5 w-3.5" />
                    <span>تفاصيل قبض العامل</span>
                  </div>

                  <div>
                    <label
                      htmlFor="manual-worker-input"
                      className="mb-1 block text-[12px] font-semibold text-ink-muted"
                    >
                      اسم العامل
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="manual-worker-input"
                        type="text"
                        value={workerName}
                        onChange={(e) => setWorkerName(e.target.value)}
                        placeholder="اكتب اسم العامل أو اختاره..."
                        className="flex-1 rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-[14px] text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
                      />
                      {workerName.trim() && !workers.includes(workerName.trim()) && (
                        <button
                          type="button"
                          onClick={() => setWorkers((prev) => saveWorkerName(workerName, prev))}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-brand-soft px-2.5 py-2 text-[12px] font-bold text-brand"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>حفظ</span>
                        </button>
                      )}
                    </div>

                    {workers.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {workers.slice(0, 8).map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => setWorkerName(w)}
                            className={`cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-semibold ateqo-transition ${
                              workerName === w
                                ? "bg-brand text-[#FAF9F5]"
                                : "bg-surface-muted text-ink-muted hover:text-ink"
                            }`}
                          >
                            {w}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 5 Payroll Subtypes */}
                  <div>
                    <span className="mb-1.5 block text-[12px] font-semibold text-ink-muted">
                      نوع البند
                    </span>
                    <div className="grid grid-cols-5 gap-1">
                      {PAYROLL_KINDS.map((pk) => {
                        const active = payrollKind === pk;
                        return (
                          <button
                            key={pk}
                            type="button"
                            onClick={() => setPayrollKind(pk)}
                            className={`cursor-pointer rounded-lg py-1.5 text-[12px] font-bold ateqo-transition ${
                              active
                                ? "bg-[#8A3F6B] text-white"
                                : "bg-surface-muted text-ink-muted hover:text-ink"
                            }`}
                          >
                            {PAYROLL_KIND_LABELS[pk]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* === INCOME SOURCE SELECTOR (مكسب / ديون راجعة / دخل مشروع) === */}
          {tab === "income" && (
            <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/45 p-3.5">
              <span className="block text-[13px] font-bold text-ink">مصدر الدخل</span>
              <div className="grid grid-cols-3 gap-1.5">
                {INCOME_SOURCES.map((src) => {
                  const active = incomeSource === src;
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => {
                        setIncomeSource(src);
                        if (src === "debt_return") {
                          const debtCat = filteredIncomeCategories.find((c) => c.id === "cat-inc-debt-return");
                          if (debtCat) setCategoryId(debtCat.id);
                        } else if (src === "project") {
                          const projCat = filteredIncomeCategories.find((c) => c.id === "cat-inc-project");
                          if (projCat) setCategoryId(projCat.id);
                        }
                      }}
                      className={`cursor-pointer rounded-xl border py-2 px-2 text-center text-[12px] font-bold ateqo-transition ${
                        active
                          ? "border-income bg-income text-white"
                          : "border-border bg-surface text-ink-muted hover:text-ink"
                      }`}
                    >
                      {INCOME_SOURCE_LABELS[src]}
                    </button>
                  );
                })}
              </div>

              <select
                id="manual-category-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[14px] font-medium text-ink ateqo-transition focus:border-brand focus:outline-none"
              >
                {filteredIncomeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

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
                  ليا (ديون عند ناس بره)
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
                  عليا (بضاعة آجلة لموزعين)
                </button>
              </div>

              <div>
                <label
                  htmlFor="manual-counterparty-input"
                  className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
                >
                  اسم الشخص أو الموزّع أو العميل
                </label>
                <input
                  id="manual-counterparty-input"
                  type="text"
                  list="ateqo-counterparties"
                  value={counterpartyName}
                  onChange={(e) => setCounterpartyName(e.target.value)}
                  placeholder="مثلاً: شركة التوزيع، عميل، صاحب..."
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-subtle ateqo-transition focus:border-brand focus:outline-none"
                />
                <datalist id="ateqo-counterparties">
                  {counterparties.map((cp) => (
                    <option key={cp.id} value={cp.name} />
                  ))}
                </datalist>
              </div>

              {!isEditing && (
                <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
                  <div>
                    <p className="text-[13px] font-semibold text-ink">
                      يؤثر على رصيد المحفظة فوراً؟
                    </p>
                    <p className="text-[13px] text-ink-muted">
                      {affectsWallet
                        ? "سلف كاش: هيخصم أو يزوّد المحفظة دلوقتي"
                        : "بضاعة آجلة: تتسجّل في الدفتر بدون تغيير الكاش"}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={affectsWallet}
                    onChange={(e) => setAffectsWallet(e.target.checked)}
                    className="h-5 w-5 shrink-0 cursor-pointer rounded accent-brand"
                  />
                </label>
              )}
            </div>
          )}

          {/* Workspace / Project + Wallet */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="manual-workspace-select"
                className="mb-1.5 block text-[13px] font-semibold text-ink-muted"
              >
                المشروع / المساحة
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

          {/* Date (+ Due Date for debt) */}
          <div className={tab === "debt" && !isEditing ? "grid grid-cols-1 min-[360px]:grid-cols-2 gap-3" : ""}>
            <div className="min-w-0">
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
                className="w-full min-w-0 rounded-xl border border-border bg-surface px-3 py-2.5 text-[14px] sm:text-[15px] font-medium text-ink tabular-nums ateqo-transition focus:border-brand focus:outline-none"
              />
            </div>

            {tab === "debt" && !isEditing && (
              <div className="min-w-0">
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
                  className="w-full min-w-0 rounded-xl border border-border bg-surface px-3 py-2.5 text-[14px] sm:text-[15px] font-medium text-ink tabular-nums ateqo-transition focus:border-brand focus:outline-none"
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
                  ? "مثلاً: خضار البيت أو سلفة للعامل"
                  : tab === "income"
                    ? "مثلاً: مكسب اليوم أو إيراد العربية"
                    : tab === "debt"
                      ? "مثلاً: بضاعة آجلة أو سلف"
                      : "مثلاً: تحويل من الدرج لانستاباي"
              }
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-subtle ateqo-transition focus:border-brand focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-[13px] font-semibold text-expense">
              {error}
            </p>
          )}
        </form>

        {/* Always-Visible Sticky Footer CTA */}
        <div className="shrink-0 border-t border-border bg-surface px-4 pt-3 pb-[max(1.25rem,var(--ateqo-safe-bottom))] sm:px-5">
          <button
            type="submit"
            form="manual-entry-form"
            disabled={saving}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3.5 text-[15px] font-bold text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.22)] ateqo-transition hover:bg-brand-hover active:scale-[0.99] disabled:opacity-50"
          >
            <AnimCheckIcon size={18} />
            <span>
              {saving
                ? "جاري الحفظ..."
                : isEditing
                  ? "حفظ التعديلات"
                  : "حفظ المعاملة"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
