import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Pencil,
  Plus,
  Trash2,
  UserRound,
} from "lucide-react";
import type {
  AIChatOperation,
  Budget,
  Category,
  CategoryKind,
  DebtRecord,
  ParsedDraftTransaction,
  RecurringCadence,
  RecurringItem,
  Transaction,
  TransactionType,
  Wallet,
  Workspace,
} from "@shared/types";
import { AnimCheckIcon } from "@/components/ui/AnimatedIcons";
import { toLocalDateISO } from "@/db/calculations";
import { formatCurrency, formatRelativeDate } from "@/utils/format";

export interface BotOperationEditorProps {
  operations: AIChatOperation[];
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  debts: DebtRecord[];
  transactions: Transaction[];
  budgets: Budget[];
  recurringItems: RecurringItem[];
  activeWorkspaceId: string;
  defaultWalletId: string;
  onChangeOperations: (next: AIChatOperation[]) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

const DESTRUCTIVE_KINDS = new Set<AIChatOperation["kind"]>([
  "delete_transactions",
  "delete_debt",
  "delete_budget",
  "delete_recurring",
  "delete_wallet",
  "delete_workspace",
]);

const DRAFT_TYPES: Array<{ value: TransactionType; label: string }> = [
  { value: "expense", label: "مصروف" },
  { value: "income", label: "إيراد" },
  { value: "transfer", label: "تحويل" },
  { value: "debt_receivable", label: "آجل ليك" },
  { value: "debt_payable", label: "دين عليك" },
];

const FIELD_CLS =
  "w-full min-w-0 rounded-xl border border-border bg-canvas px-2.5 py-2 text-[12px] font-semibold text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none ateqo-transition";

function normalizeArabic(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

function parseLocalizedNumber(raw: string): number {
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٬,،\s]/g, "")
    .trim();
  if (!normalized) return 0;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

function getTypeLabel(type: TransactionType): string {
  switch (type) {
    case "income":
    case "debt_settlement_in":
      return "إيراد";
    case "transfer":
      return "تحويل";
    case "debt_receivable":
      return "آجل ليك";
    case "debt_payable":
      return "دين عليك";
    default:
      return "مصروف";
  }
}

export function BotOperationEditor({
  operations,
  workspaces,
  wallets,
  categories,
  debts,
  transactions,
  budgets,
  recurringItems,
  activeWorkspaceId,
  defaultWalletId,
  onChangeOperations,
  onConfirm,
  onCancel,
}: BotOperationEditorProps) {
  const [editingKeys, setEditingKeys] = useState<Record<string, boolean>>({});
  const [editAll, setEditAll] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const fallbackWsId =
    activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
  const fallbackWalId = defaultWalletId || wallets[0]?.id || "wal-cash";

  const workspaceMap = new Map(workspaces.map((w) => [w.id, w]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const txMap = new Map(transactions.map((t) => [t.id, t]));
  const debtMap = new Map(debts.map((d) => [d.id, d]));
  const budgetMap = new Map(budgets.map((b) => [b.id, b]));
  const recurringMap = new Map(recurringItems.map((r) => [r.id, r]));

  const resolveWsId = (hint?: string): string => {
    if (!hint) return fallbackWsId;
    const norm = normalizeArabic(hint);
    const found = workspaces.find(
      (w) =>
        w.id === hint ||
        normalizeArabic(w.slug) === norm ||
        normalizeArabic(w.name) === norm ||
        normalizeArabic(w.name).includes(norm)
    );
    return found?.id ?? fallbackWsId;
  };

  const resolveWalId = (hint?: string): string => {
    if (!hint) return fallbackWalId;
    const norm = normalizeArabic(hint);
    const found = wallets.find(
      (w) =>
        w.id === hint ||
        normalizeArabic(w.type) === norm ||
        normalizeArabic(w.name) === norm ||
        normalizeArabic(w.name).includes(norm)
    );
    return found?.id ?? fallbackWalId;
  };

  const hasAnyDeleteOp = operations.some((o) => DESTRUCTIVE_KINDS.has(o.kind));
  const hasEditableOps = operations.some((o) => !DESTRUCTIVE_KINDS.has(o.kind));

  const isKeyEditing = (key: string) => editAll || Boolean(editingKeys[key]);

  const toggleKeyEdit = (key: string) => {
    setValidationError(null);
    if (editAll) {
      // Switch from global edit mode to individual mode with this key collapsed
      const next: Record<string, boolean> = {};
      setEditAll(false);
      next[key] = false;
      setEditingKeys(next);
      return;
    }
    setEditingKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleEditAll = () => {
    setValidationError(null);
    const next = !editAll;
    setEditAll(next);
    if (!next) setEditingKeys({});
  };

  const updateOperationAt = (opIdx: number, updater: (op: AIChatOperation) => AIChatOperation | null) => {
    setValidationError(null);
    const nextOps: AIChatOperation[] = [];
    operations.forEach((op, idx) => {
      if (idx !== opIdx) {
        nextOps.push(op);
      } else {
        const updated = updater(op);
        if (updated) nextOps.push(updated);
      }
    });
    onChangeOperations(nextOps);
  };

  const updateDraft = (
    opIdx: number,
    tempId: string,
    patch: Partial<ParsedDraftTransaction>
  ) => {
    updateOperationAt(opIdx, (op) => {
      if (op.kind !== "add_transactions") return op;
      return {
        ...op,
        drafts: op.drafts.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d)),
      };
    });
  };

  const removeDraft = (opIdx: number, tempId: string) => {
    updateOperationAt(opIdx, (op) => {
      if (op.kind !== "add_transactions") return op;
      const remaining = op.drafts.filter((d) => d.tempId !== tempId);
      if (remaining.length === 0) return null;
      return { ...op, drafts: remaining };
    });
  };

  const addManualDraft = (opIdx: number) => {
    const newId = `manual-draft-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const todayISO = `${toLocalDateISO(new Date())}T${new Date().toTimeString().slice(0, 8)}`;
    const defaultCat =
      categories.find((c) => c.kind === "expense" || c.kind === "both")?.name || "مصاريف أخرى";
    const newDraft: ParsedDraftTransaction = {
      tempId: newId,
      type: "expense",
      amount: 0,
      currency: "EGP",
      workspaceHint: fallbackWsId,
      walletHint: fallbackWalId,
      categoryName: defaultCat,
      note: "",
      occurredAt: todayISO,
      confidence: 1,
      needsClarification: false,
    };

    updateOperationAt(opIdx, (op) => {
      if (op.kind !== "add_transactions") return op;
      return { ...op, drafts: [...op.drafts, newDraft] };
    });
    setEditingKeys((prev) => ({ ...prev, [`tx-${opIdx}-${newId}`]: true }));
  };

  const handleConfirmClick = () => {
    if (operations.length === 0) {
      setValidationError("مفيش عناصر متبقية للتسجيل.");
      return;
    }

    for (const op of operations) {
      if (op.kind === "add_transactions") {
        for (const d of op.drafts) {
          if (!Number.isFinite(d.amount) || d.amount <= 0) {
            setValidationError("تأكد إن كل معاملة فيها مبلغ أكبر من صفر.");
            setEditAll(true);
            return;
          }
          if (d.type === "transfer") {
            const fromId = resolveWalId(d.walletHint);
            const toId = resolveWalId(d.toWalletHint);
            if (!toId || fromId === toId) {
              setValidationError("اختار محفظتين مختلفتين للتحويل.");
              setEditAll(true);
              return;
            }
          }
        }
      } else if (op.kind === "add_recurring" && (!op.title.trim() || op.amount <= 0)) {
        setValidationError("اكتب اسم ومبلغ صحيح للالتزام المتكرر.");
        setEditAll(true);
        return;
      } else if (op.kind === "add_budget" && op.limitAmount <= 0) {
        setValidationError("اكتب حد ميزانية أكبر من صفر.");
        setEditAll(true);
        return;
      } else if (op.kind === "settle_debt" && op.amount <= 0) {
        setValidationError("اكتب مبلغ سداد أكبر من صفر.");
        setEditAll(true);
        return;
      }
    }

    setValidationError(null);
    onConfirm();
  };

  return (
    <div
      className={`p-3 rounded-2xl space-y-2.5 border ${
        hasAnyDeleteOp
          ? "bg-expense-soft/75 border-expense/25"
          : "bg-surface-muted/70 border-border"
      }`}
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div
          className={`flex items-center gap-1.5 text-[13px] font-bold ${
            hasAnyDeleteOp ? "text-expense" : "text-ink"
          }`}
        >
          {hasAnyDeleteOp ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <AnimCheckIcon size={16} className="shrink-0" />
          )}
          <span>
            {hasAnyDeleteOp ? "تأكيد قبل الحذف" : "مراجعة وتخصيص قبل التسجيل"}
          </span>
        </div>

        {hasEditableOps && (
          <button
            type="button"
            onClick={toggleEditAll}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ateqo-transition cursor-pointer shrink-0 ${
              editAll
                ? "bg-brand text-brand-fg"
                : "bg-surface text-ink border border-border hover:bg-surface-muted"
            }`}
          >
            {editAll ? <Check className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
            <span>{editAll ? "تم التعديل" : "تعديل يدوي"}</span>
          </button>
        )}
      </div>

      {/* Operations List */}
      <div className="space-y-2">
        {operations.map((op, opIdx) => {
          /* 1. ADD TRANSACTIONS */
          if (op.kind === "add_transactions") {
            return (
              <div key={`op-add-tx-${opIdx}`} className="space-y-2">
                {op.drafts.map((d) => {
                  const key = `tx-${opIdx}-${d.tempId}`;
                  const editing = isKeyEditing(key);
                  const wsId = resolveWsId(d.workspaceHint);
                  const walId = resolveWalId(d.walletHint);
                  const altWalId = wallets.find((w) => w.id !== walId)?.id || walId;
                  const toWalId = d.toWalletHint ? resolveWalId(d.toWalletHint) : altWalId;
                  const wsName = workspaceMap.get(wsId)?.name ?? d.workspaceHint;
                  const walName = walletMap.get(walId)?.name ?? d.walletHint;
                  const toWalName = walletMap.get(toWalId)?.name;
                  const datePart = d.occurredAt?.slice(0, 10) || toLocalDateISO(new Date());
                  const isIncome = d.type === "income" || d.type === "debt_settlement_in";
                  const isDebt = d.type === "debt_receivable" || d.type === "debt_payable";
                  const isTransfer = d.type === "transfer";

                  const matchingCats = categories.filter(
                    (c) =>
                      c.kind === "both" ||
                      (d.type === "income" ? c.kind === "income" : c.kind === "expense")
                  );

                  if (!editing) {
                    return (
                      <div
                        key={d.tempId}
                        className="px-3 py-2.5 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-ink truncate">
                            {d.note || d.categoryName || getTypeLabel(d.type)}
                          </p>
                          <p className="text-[11px] text-ink-muted truncate mt-0.5">
                            {getTypeLabel(d.type)}
                            {!isTransfer && d.categoryName ? ` · ${d.categoryName}` : ""}
                            {isDebt && d.counterpartyName ? ` · ${d.counterpartyName}` : ""}
                            {` · ${wsName} · `}
                            {isTransfer && toWalName ? `${walName} ← ${toWalName}` : walName}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`font-extrabold tabular-nums ${
                              isIncome ? "text-income" : isTransfer ? "text-transfer" : "text-expense"
                            }`}
                          >
                            {formatCurrency(d.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleKeyEdit(key)}
                            aria-label="تعديل المعاملة"
                            title="تعديل يدوي"
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink hover:bg-border/70 ateqo-transition cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {op.drafts.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeDraft(opIdx, d.tempId)}
                              aria-label="حذف المعاملة"
                              title="حذف"
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-expense hover:bg-expense-soft ateqo-transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={d.tempId}
                      className="p-3 rounded-xl bg-surface border border-border-strong space-y-2.5 animate-ateqo-fade-up"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/70">
                        <span className="text-[11px] font-bold text-ink-muted">
                          تخصيص المعاملة
                        </span>
                        <div className="flex items-center gap-1">
                          {op.drafts.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeDraft(opIdx, d.tempId)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-expense hover:bg-expense-soft cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>حذف</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleKeyEdit(key)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-surface-muted text-ink hover:bg-border/70 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>إغلاق</span>
                          </button>
                        </div>
                      </div>

                      {/* Amount & Type */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            المبلغ (ج.م)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={d.amount > 0 ? String(d.amount) : ""}
                            onChange={(e) =>
                              updateDraft(opIdx, d.tempId, {
                                amount: parseLocalizedNumber(e.target.value),
                              })
                            }
                            placeholder="0"
                            className={`${FIELD_CLS} text-[14px] font-extrabold ateqo-num`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            النوع
                          </label>
                          <select
                            value={d.type}
                            onChange={(e) => {
                              const nextType = e.target.value as TransactionType;
                              updateDraft(opIdx, d.tempId, {
                                type: nextType,
                                toWalletHint: nextType === "transfer" ? altWalId : undefined,
                              });
                            }}
                            className={FIELD_CLS}
                          >
                            {DRAFT_TYPES.map((t) => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Workspace & Wallet */}
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            المساحة
                          </label>
                          <select
                            value={wsId}
                            onChange={(e) =>
                              updateDraft(opIdx, d.tempId, { workspaceHint: e.target.value })
                            }
                            className={FIELD_CLS}
                          >
                            {workspaces.map((ws) => (
                              <option key={ws.id} value={ws.id}>
                                {ws.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            {isTransfer ? "من محفظة" : "المحفظة"}
                          </label>
                          <select
                            value={walId}
                            onChange={(e) =>
                              updateDraft(opIdx, d.tempId, { walletHint: e.target.value })
                            }
                            className={FIELD_CLS}
                          >
                            {wallets.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Transfer To-Wallet OR Debt Fields OR Category */}
                      {isTransfer ? (
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            إلى محفظة
                          </label>
                          <select
                            value={toWalId}
                            onChange={(e) =>
                              updateDraft(opIdx, d.tempId, { toWalletHint: e.target.value })
                            }
                            className={FIELD_CLS}
                          >
                            {wallets.map((w) => (
                              <option key={w.id} value={w.id} disabled={w.id === walId}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : isDebt ? (
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                              اسم الشخص / العميل / المورد
                            </label>
                            <input
                              type="text"
                              value={d.counterpartyName || ""}
                              onChange={(e) =>
                                updateDraft(opIdx, d.tempId, { counterpartyName: e.target.value })
                              }
                              placeholder="اكتب الاسم..."
                              className={FIELD_CLS}
                            />
                          </div>
                          <label className="flex items-center justify-between gap-2 text-[11px] font-semibold text-ink-muted cursor-pointer px-1">
                            <span>يؤثر على رصيد المحفظة فوراً؟</span>
                            <input
                              type="checkbox"
                              checked={Boolean(d.affectsWallet)}
                              onChange={(e) =>
                                updateDraft(opIdx, d.tempId, { affectsWallet: e.target.checked })
                              }
                              className="w-4 h-4 accent-brand rounded cursor-pointer"
                            />
                          </label>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                              التصنيف / القسم
                            </label>
                            <select
                              value={d.categoryName}
                              onChange={(e) =>
                                updateDraft(opIdx, d.tempId, { categoryName: e.target.value })
                              }
                              className={FIELD_CLS}
                            >
                              {d.categoryName &&
                                !matchingCats.some((c) => c.name === d.categoryName) && (
                                  <option value={d.categoryName}>{d.categoryName}</option>
                                )}
                              {matchingCats.map((c) => (
                                <option key={c.id} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                              التاريخ
                            </label>
                            <input
                              type="date"
                              value={datePart}
                              onChange={(e) => {
                                const timePart =
                                  d.occurredAt?.slice(11, 19) || new Date().toTimeString().slice(0, 8);
                                updateDraft(opIdx, d.tempId, {
                                  occurredAt: `${e.target.value}T${timePart}`,
                                });
                              }}
                              className={`${FIELD_CLS} tabular-nums`}
                            />
                          </div>
                        </div>
                      )}

                      {/* Date for transfer/debt too */}
                      {(isTransfer || isDebt) && (
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                            التاريخ
                          </label>
                          <input
                            type="date"
                            value={datePart}
                            onChange={(e) => {
                              const timePart =
                                d.occurredAt?.slice(11, 19) || new Date().toTimeString().slice(0, 8);
                              updateDraft(opIdx, d.tempId, {
                                occurredAt: `${e.target.value}T${timePart}`,
                              });
                            }}
                            className={`${FIELD_CLS} tabular-nums`}
                          />
                        </div>
                      )}

                      {/* Note / Description */}
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          الوصف أو ملاحظة
                        </label>
                        <input
                          type="text"
                          value={d.note || ""}
                          onChange={(e) =>
                            updateDraft(opIdx, d.tempId, { note: e.target.value })
                          }
                          placeholder="وصف المعاملة..."
                          className={FIELD_CLS}
                        />
                      </div>
                    </div>
                  );
                })}

                {/* Add another transaction to this batch */}
                {(editAll || Object.keys(editingKeys).some((k) => k.startsWith(`tx-${opIdx}-`) && editingKeys[k])) && (
                  <button
                    type="button"
                    onClick={() => addManualDraft(opIdx)}
                    className="w-full py-2 rounded-xl border border-dashed border-border-strong bg-surface/60 hover:bg-surface text-[12px] font-bold text-ink-muted hover:text-ink inline-flex items-center justify-center gap-1.5 ateqo-transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة معاملة أخرى</span>
                  </button>
                )}
              </div>
            );
          }

          /* 2. UPDATE TRANSACTION */
          if (op.kind === "update_transaction") {
            const key = `upd-tx-${opIdx}`;
            const editing = isKeyEditing(key);
            const targetTx = txMap.get(op.transactionId);
            const currentAmount = op.amount ?? targetTx?.amount ?? 0;
            const currentNote = op.note ?? targetTx?.note ?? "";
            const currentType = op.type ?? targetTx?.type ?? "expense";
            const currentWsId = resolveWsId(op.workspaceHint ?? targetTx?.workspaceId);
            const currentWalId = resolveWalId(op.walletHint ?? targetTx?.walletId);
            const currentCatName = op.categoryName ?? targetTx?.categoryName ?? "";

            if (!editing) {
              return (
                <div
                  key={key}
                  className="px-3 py-2.5 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">
                      تعديل: {currentNote || "معاملة"}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {getTypeLabel(currentType)}
                      {currentCatName ? ` · ${currentCatName}` : ""}
                      {` · ${workspaceMap.get(currentWsId)?.name ?? ""} · ${walletMap.get(currentWalId)?.name ?? ""}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-extrabold tabular-nums text-ink">
                      {formatCurrency(currentAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleKeyEdit(key)}
                      aria-label="تخصيص التعديل"
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={key}
                className="p-3 rounded-xl bg-surface border border-border-strong space-y-2.5 animate-ateqo-fade-up"
              >
                <div className="flex items-center justify-between pb-1 border-b border-border/70">
                  <span className="text-[11px] font-bold text-ink-muted">تخصيص تعديل المعاملة</span>
                  <button
                    type="button"
                    onClick={() => toggleKeyEdit(key)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-surface-muted text-ink cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>إغلاق</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المبلغ</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={currentAmount > 0 ? String(currentAmount) : ""}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "update_transaction"
                            ? { ...o, amount: parseLocalizedNumber(e.target.value) }
                            : o
                        )
                      }
                      className={`${FIELD_CLS} font-extrabold ateqo-num`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المحفظة</label>
                    <select
                      value={currentWalId}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "update_transaction"
                            ? { ...o, walletHint: e.target.value }
                            : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المساحة</label>
                    <select
                      value={currentWsId}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "update_transaction"
                            ? { ...o, workspaceHint: e.target.value }
                            : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      {workspaces.map((ws) => (
                        <option key={ws.id} value={ws.id}>{ws.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">التصنيف</label>
                    <select
                      value={currentCatName}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "update_transaction"
                            ? { ...o, categoryName: e.target.value }
                            : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      {currentCatName && !categories.some((c) => c.name === currentCatName) && (
                        <option value={currentCatName}>{currentCatName}</option>
                      )}
                      {categories.map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">الوصف</label>
                  <input
                    type="text"
                    value={currentNote}
                    onChange={(e) =>
                      updateOperationAt(opIdx, (o) =>
                        o.kind === "update_transaction" ? { ...o, note: e.target.value } : o
                      )
                    }
                    className={FIELD_CLS}
                  />
                </div>
              </div>
            );
          }

          /* 3. ADD RECURRING */
          if (op.kind === "add_recurring") {
            const key = `add-rec-${opIdx}`;
            const editing = isKeyEditing(key);
            const wsId = resolveWsId(op.workspaceHint);
            const walId = resolveWalId(op.walletHint);

            if (!editing) {
              return (
                <div
                  key={key}
                  className="px-3 py-2.5 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">التزام: {op.title}</p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {op.cadence === "weekly" ? "أسبوعي" : op.cadence === "yearly" ? "سنوي" : "شهري"}
                      {` · ${workspaceMap.get(wsId)?.name ?? ""} · ${walletMap.get(walId)?.name ?? ""}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-extrabold tabular-nums text-ink">
                      {formatCurrency(op.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleKeyEdit(key)}
                      aria-label="تعديل الالتزام"
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={key}
                className="p-3 rounded-xl bg-surface border border-border-strong space-y-2.5 animate-ateqo-fade-up"
              >
                <div className="flex items-center justify-between pb-1 border-b border-border/70">
                  <span className="text-[11px] font-bold text-ink-muted">تخصيص الالتزام</span>
                  <button
                    type="button"
                    onClick={() => toggleKeyEdit(key)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-surface-muted text-ink cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>إغلاق</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">الاسم</label>
                    <input
                      type="text"
                      value={op.title}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_recurring" ? { ...o, title: e.target.value } : o
                        )
                      }
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المبلغ</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={op.amount > 0 ? String(op.amount) : ""}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_recurring"
                            ? { ...o, amount: parseLocalizedNumber(e.target.value) }
                            : o
                        )
                      }
                      className={`${FIELD_CLS} font-extrabold ateqo-num`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">التكرار</label>
                    <select
                      value={op.cadence ?? "monthly"}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_recurring"
                            ? { ...o, cadence: e.target.value as RecurringCadence }
                            : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      <option value="monthly">شهري</option>
                      <option value="weekly">أسبوعي</option>
                      <option value="yearly">سنوي</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">الميعاد القادم</label>
                    <input
                      type="date"
                      value={op.nextDueDate || toLocalDateISO(new Date())}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_recurring"
                            ? {
                                ...o,
                                nextDueDate: e.target.value,
                                dueDay: Number(e.target.value.slice(8, 10)) || o.dueDay,
                              }
                            : o
                        )
                      }
                      className={`${FIELD_CLS} tabular-nums`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المساحة</label>
                    <select
                      value={wsId}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_recurring" ? { ...o, workspaceHint: e.target.value } : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      {workspaces.map((ws) => (
                        <option key={ws.id} value={ws.id}>{ws.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المحفظة</label>
                    <select
                      value={walId}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_recurring" ? { ...o, walletHint: e.target.value } : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            );
          }

          /* 4. ADD BUDGET */
          if (op.kind === "add_budget") {
            const key = `add-bud-${opIdx}`;
            const editing = isKeyEditing(key);
            const wsId = resolveWsId(op.workspaceHint);

            if (!editing) {
              return (
                <div
                  key={key}
                  className="px-3 py-2.5 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]"
                >
                  <span className="font-bold text-ink truncate">
                    ميزانية {op.categoryName || workspaceMap.get(wsId)?.name || op.workspaceHint}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-extrabold tabular-nums text-ink">
                      {formatCurrency(op.limitAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleKeyEdit(key)}
                      aria-label="تعديل الميزانية"
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={key}
                className="p-3 rounded-xl bg-surface border border-border-strong space-y-2.5 animate-ateqo-fade-up"
              >
                <div className="flex items-center justify-between pb-1 border-b border-border/70">
                  <span className="text-[11px] font-bold text-ink-muted">تخصيص الميزانية</span>
                  <button
                    type="button"
                    onClick={() => toggleKeyEdit(key)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-surface-muted text-ink cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>إغلاق</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">الحد الشهري</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={op.limitAmount > 0 ? String(op.limitAmount) : ""}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_budget"
                            ? { ...o, limitAmount: parseLocalizedNumber(e.target.value) }
                            : o
                        )
                      }
                      className={`${FIELD_CLS} font-extrabold ateqo-num`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المساحة</label>
                    <select
                      value={wsId}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "add_budget" ? { ...o, workspaceHint: e.target.value } : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      {workspaces.map((ws) => (
                        <option key={ws.id} value={ws.id}>{ws.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">التصنيف (اختياري)</label>
                  <select
                    value={op.categoryName || ""}
                    onChange={(e) =>
                      updateOperationAt(opIdx, (o) =>
                        o.kind === "add_budget"
                          ? { ...o, categoryName: e.target.value || undefined }
                          : o
                      )
                    }
                    className={FIELD_CLS}
                  >
                    <option value="">كل مصاريف المساحة</option>
                    {categories
                      .filter((c) => c.kind === "expense" || c.kind === "both")
                      .map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                  </select>
                </div>
              </div>
            );
          }

          /* 5. SETTLE DEBT */
          if (op.kind === "settle_debt") {
            const key = `settle-${opIdx}`;
            const editing = isKeyEditing(key);
            const walId = resolveWalId(op.walletHint);

            if (!editing) {
              return (
                <div
                  key={key}
                  className="px-3 py-2.5 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">
                      سداد دين: {debtMap.get(op.debtId)?.counterpartyName ?? "دين"}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {walletMap.get(walId)?.name ?? ""}
                      {op.note ? ` · ${op.note}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-extrabold tabular-nums text-income">
                      {formatCurrency(op.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleKeyEdit(key)}
                      aria-label="تعديل السداد"
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={key}
                className="p-3 rounded-xl bg-surface border border-border-strong space-y-2.5 animate-ateqo-fade-up"
              >
                <div className="flex items-center justify-between pb-1 border-b border-border/70">
                  <span className="text-[11px] font-bold text-ink-muted">تخصيص السداد</span>
                  <button
                    type="button"
                    onClick={() => toggleKeyEdit(key)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-surface-muted text-ink cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>إغلاق</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المبلغ</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={op.amount > 0 ? String(op.amount) : ""}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "settle_debt"
                            ? { ...o, amount: parseLocalizedNumber(e.target.value) }
                            : o
                        )
                      }
                      className={`${FIELD_CLS} font-extrabold ateqo-num`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">المحفظة</label>
                    <select
                      value={walId}
                      onChange={(e) =>
                        updateOperationAt(opIdx, (o) =>
                          o.kind === "settle_debt" ? { ...o, walletHint: e.target.value } : o
                        )
                      }
                      className={FIELD_CLS}
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">ملاحظة</label>
                  <input
                    type="text"
                    value={op.note || ""}
                    onChange={(e) =>
                      updateOperationAt(opIdx, (o) =>
                        o.kind === "settle_debt" ? { ...o, note: e.target.value } : o
                      )
                    }
                    placeholder="ملاحظة السداد..."
                    className={FIELD_CLS}
                  />
                </div>
              </div>
            );
          }

          /* 6. ADD WALLET / WORKSPACE / CATEGORY */
          if (op.kind === "add_wallet") {
            const key = `add-wal-${opIdx}`;
            const editing = isKeyEditing(key);
            return editing ? (
              <div key={key} className="p-3 rounded-xl bg-surface border border-border-strong space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={op.name}
                    onChange={(e) =>
                      updateOperationAt(opIdx, (o) =>
                        o.kind === "add_wallet" ? { ...o, name: e.target.value } : o
                      )
                    }
                    placeholder="اسم المحفظة"
                    className={FIELD_CLS}
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={String(op.openingBalance ?? 0)}
                    onChange={(e) =>
                      updateOperationAt(opIdx, (o) =>
                        o.kind === "add_wallet"
                          ? { ...o, openingBalance: parseLocalizedNumber(e.target.value) }
                          : o
                      )
                    }
                    placeholder="الرصيد الافتتاحي"
                    className={`${FIELD_CLS} ateqo-num`}
                  />
                </div>
              </div>
            ) : (
              <div key={key} className="px-3 py-2 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-ink truncate">محفظة جديدة: {op.name}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold tabular-nums text-ink">{formatCurrency(op.openingBalance ?? 0)}</span>
                  <button type="button" onClick={() => toggleKeyEdit(key)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          }

          if (op.kind === "add_workspace") {
            const key = `add-ws-${opIdx}`;
            const editing = isKeyEditing(key);
            return editing ? (
              <div key={key} className="p-3 rounded-xl bg-surface border border-border-strong">
                <input
                  type="text"
                  value={op.name}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "add_workspace" ? { ...o, name: e.target.value } : o
                    )
                  }
                  placeholder="اسم المساحة"
                  className={FIELD_CLS}
                />
              </div>
            ) : (
              <div key={key} className="px-3 py-2 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-ink truncate">مساحة جديدة: {op.name}</span>
                <button type="button" onClick={() => toggleKeyEdit(key)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          }

          if (op.kind === "add_category") {
            const key = `add-cat-${opIdx}`;
            const editing = isKeyEditing(key);
            return editing ? (
              <div key={key} className="p-3 rounded-xl bg-surface border border-border-strong grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={op.name}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "add_category" ? { ...o, name: e.target.value } : o
                    )
                  }
                  placeholder="اسم التصنيف"
                  className={FIELD_CLS}
                />
                <select
                  value={op.categoryKind ?? "expense"}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "add_category"
                        ? { ...o, categoryKind: e.target.value as CategoryKind }
                        : o
                    )
                  }
                  className={FIELD_CLS}
                >
                  <option value="expense">مصروف</option>
                  <option value="income">إيراد</option>
                  <option value="both">إيراد ومصروف</option>
                </select>
              </div>
            ) : (
              <div key={key} className="px-3 py-2 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-ink truncate">تصنيف جديد: {op.name}</span>
                <button type="button" onClick={() => toggleKeyEdit(key)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          }

          if (op.kind === "update_recurring") {
            const key = `upd-rec-${opIdx}`;
            const editing = isKeyEditing(key);
            const target = recurringMap.get(op.recurringId);
            const curTitle = op.title ?? target?.title ?? "";
            const curAmount = op.amount ?? target?.amount ?? 0;
            return editing ? (
              <div key={key} className="p-3 rounded-xl bg-surface border border-border-strong grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={curTitle}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "update_recurring" ? { ...o, title: e.target.value } : o
                    )
                  }
                  placeholder="اسم الالتزام"
                  className={FIELD_CLS}
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={curAmount > 0 ? String(curAmount) : ""}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "update_recurring"
                        ? { ...o, amount: parseLocalizedNumber(e.target.value) }
                        : o
                    )
                  }
                  placeholder="المبلغ"
                  className={`${FIELD_CLS} font-extrabold ateqo-num`}
                />
              </div>
            ) : (
              <div key={key} className="px-3 py-2 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-ink truncate">تعديل التزام: {curTitle}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold tabular-nums text-ink">{formatCurrency(curAmount)}</span>
                  <button type="button" onClick={() => toggleKeyEdit(key)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          }

          if (op.kind === "pay_recurring") {
            const key = `pay-rec-${opIdx}`;
            const editing = isKeyEditing(key);
            const target = recurringMap.get(op.recurringId);
            const walId = resolveWalId(op.walletHint ?? target?.walletId);
            return editing ? (
              <div key={key} className="p-3 rounded-xl bg-surface border border-border-strong space-y-2">
                <p className="text-[11px] font-bold text-ink-muted">دفع: {target?.title ?? "التزام"}</p>
                <select
                  value={walId}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "pay_recurring" ? { ...o, walletHint: e.target.value } : o
                    )
                  }
                  className={FIELD_CLS}
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div key={key} className="px-3 py-2 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-ink truncate">
                  دفع التزام: {target?.title ?? "التزام"} ({walletMap.get(walId)?.name ?? ""})
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold tabular-nums text-expense">
                    {formatCurrency(target?.amount ?? 0)}
                  </span>
                  <button type="button" onClick={() => toggleKeyEdit(key)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          }

          if (op.kind === "update_wallet") {
            const key = `upd-wal-${opIdx}`;
            const editing = isKeyEditing(key);
            const target = walletMap.get(op.walletId);
            const curName = op.name ?? target?.name ?? "";
            const curBal = op.openingBalance ?? target?.openingBalance ?? 0;
            return editing ? (
              <div key={key} className="p-3 rounded-xl bg-surface border border-border-strong grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={curName}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "update_wallet" ? { ...o, name: e.target.value } : o
                    )
                  }
                  className={FIELD_CLS}
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={String(curBal)}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "update_wallet"
                        ? { ...o, openingBalance: parseLocalizedNumber(e.target.value) }
                        : o
                    )
                  }
                  className={`${FIELD_CLS} ateqo-num`}
                />
              </div>
            ) : (
              <div key={key} className="px-3 py-2 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-ink truncate">تعديل محفظة: {curName}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold tabular-nums text-ink">{formatCurrency(curBal)}</span>
                  <button type="button" onClick={() => toggleKeyEdit(key)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          }

          if (op.kind === "update_workspace") {
            const key = `upd-ws-${opIdx}`;
            const editing = isKeyEditing(key);
            const target = workspaceMap.get(op.workspaceId);
            const curName = op.name ?? target?.name ?? "";
            return editing ? (
              <div key={key} className="p-3 rounded-xl bg-surface border border-border-strong">
                <input
                  type="text"
                  value={curName}
                  onChange={(e) =>
                    updateOperationAt(opIdx, (o) =>
                      o.kind === "update_workspace" ? { ...o, name: e.target.value } : o
                    )
                  }
                  className={FIELD_CLS}
                />
              </div>
            ) : (
              <div key={key} className="px-3 py-2 rounded-xl bg-surface border border-border/80 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-bold text-ink truncate">تعديل مساحة: {curName}</span>
                <button type="button" onClick={() => toggleKeyEdit(key)} className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-muted text-ink-muted hover:text-ink cursor-pointer">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          }

          /* 7. DESTRUCTIVE OPS PREVIEWS */
          if (op.kind === "delete_transactions") {
            return (
              <div key={`del-tx-${opIdx}`} className="space-y-1.5">
                {op.targetIds.map((id) => {
                  const tx = txMap.get(id);
                  if (!tx) {
                    return (
                      <p key={id} className="text-[12px] text-ink-muted">
                        معاملة ({id})
                      </p>
                    );
                  }
                  return (
                    <div
                      key={id}
                      className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-ink truncate">
                          {tx.note || tx.categoryName || "معاملة"}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {walletMap.get(tx.walletId)?.name ?? "محفظة"} ·{" "}
                          {formatRelativeDate(tx.occurredAt)}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-expense shrink-0">
                        {formatCurrency(tx.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          }

          if (op.kind === "delete_debt") {
            return (
              <div key={`del-debt-${opIdx}`} className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <UserRound className="w-4 h-4 text-accent shrink-0" />
                  <span className="font-semibold text-ink truncate">
                    {debtMap.get(op.debtId)?.counterpartyName ?? "سجل دين"}
                  </span>
                </div>
                <span className="font-bold tabular-nums text-accent shrink-0">
                  {formatCurrency(debtMap.get(op.debtId)?.remainingAmount ?? 0)}
                </span>
              </div>
            );
          }

          if (op.kind === "delete_budget") {
            const bItem = budgetMap.get(op.budgetId);
            return (
              <div key={`del-bud-${opIdx}`} className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-ink truncate">
                  ميزانية {bItem ? workspaceMap.get(bItem.workspaceId)?.name ?? "" : ""}
                </span>
                <span className="font-bold tabular-nums text-expense shrink-0">
                  {bItem ? formatCurrency(bItem.limitAmount) : op.reason}
                </span>
              </div>
            );
          }

          if (op.kind === "delete_recurring") {
            const rItem = recurringMap.get(op.recurringId);
            return (
              <div key={`del-rec-${opIdx}`} className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-ink truncate">
                  {rItem?.title ?? "التزام متكرر"}
                </span>
                <span className="font-bold tabular-nums text-expense shrink-0">
                  {rItem ? formatCurrency(rItem.amount) : op.reason}
                </span>
              </div>
            );
          }

          if (op.kind === "delete_wallet") {
            return (
              <div key={`del-wal-${opIdx}`} className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-ink truncate">
                  محفظة: {walletMap.get(op.walletId)?.name ?? op.walletId}
                </span>
                <span className="text-[12px] font-semibold text-expense">أرشفة</span>
              </div>
            );
          }

          if (op.kind === "delete_workspace") {
            return (
              <div key={`del-ws-${opIdx}`} className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-ink truncate">
                  مساحة: {workspaceMap.get(op.workspaceId)?.name ?? op.workspaceId}
                </span>
                <span className="text-[12px] font-semibold text-expense">أرشفة</span>
              </div>
            );
          }

          return null;
        })}
      </div>

      {validationError && (
        <p className="rounded-xl bg-expense-soft px-3 py-2 text-[12px] font-bold text-expense">
          {validationError}
        </p>
      )}

      {/* Action Buttons */}
      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={handleConfirmClick}
          className={`flex-1 py-2.5 px-3 rounded-xl text-[13px] font-bold ateqo-transition cursor-pointer active:scale-[0.98] ${
            hasAnyDeleteOp
              ? "bg-expense hover:bg-[#A62E3A] text-white"
              : "bg-brand hover:bg-brand-hover text-brand-fg"
          }`}
        >
          {hasAnyDeleteOp ? "تأكيد الحذف" : "تأكيد وتسجيل"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="py-2.5 px-4 rounded-xl text-[13px] font-semibold bg-surface hover:bg-surface-muted text-ink border border-border ateqo-transition cursor-pointer"
        >
          إلغاء
        </button>
      </div>
    </div>
  );
}

export default BotOperationEditor;
