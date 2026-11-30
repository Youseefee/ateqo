import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, WifiOff, X } from "lucide-react";
import type {
  AIParseResponse,
  Category,
  EntrySource,
  ParsedDraftTransaction,
  TransactionType,
  Wallet,
  Workspace,
} from "@shared/types";
import {
  AnimChatSparkIcon,
  AnimCheckIcon,
  AnimTrashIcon,
} from "@/components/ui/AnimatedIcons";
import { toLocalDateISO } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency } from "@/utils/format";

export interface DraftReviewDrawerProps {
  open: boolean;
  response: AIParseResponse | null;
  source: EntrySource;
  workspaces: Workspace[];
  wallets: Wallet[];
  categories: Category[];
  activeWorkspaceId: string;
  defaultWalletId: string;
  onClose: () => void;
  onCommitted: (savedCount: number, createdIds: string[]) => void;
}

interface EditableDraft {
  tempId: string;
  type: TransactionType;
  amount: string;
  workspaceId: string;
  walletId: string;
  toWalletId: string;
  categoryName: string;
  counterpartyName: string;
  affectsWallet: boolean;
  note: string;
  date: string;
  needsClarification: boolean;
  clarificationQuestion?: string;
}

function normalizeArabic(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

function resolveWorkspaceId(
  hint: string | undefined,
  workspaces: Workspace[],
  fallbackId: string
): string {
  if (!hint) return fallbackId;
  const norm = normalizeArabic(hint);
  const found = workspaces.find(
    (w) =>
      w.id === hint ||
      normalizeArabic(w.slug) === norm ||
      normalizeArabic(w.name) === norm ||
      normalizeArabic(w.name).includes(norm)
  );
  return found?.id ?? fallbackId;
}

function resolveWalletId(
  hint: string | undefined,
  wallets: Wallet[],
  fallbackId: string
): string {
  if (!hint) return fallbackId;
  const norm = normalizeArabic(hint);
  const found = wallets.find(
    (w) =>
      w.id === hint ||
      normalizeArabic(w.type) === norm ||
      normalizeArabic(w.name) === norm ||
      normalizeArabic(w.name).includes(norm)
  );
  return found?.id ?? fallbackId;
}

const DRAFT_TYPES: Array<{ value: TransactionType; label: string }> = [
  { value: "expense", label: "مصروف" },
  { value: "income", label: "إيراد" },
  { value: "transfer", label: "تحويل" },
  { value: "debt_receivable", label: "آجل (ليك)" },
  { value: "debt_payable", label: "دين (عليك)" },
];

const FIELD_CLASS =
  "block w-full min-w-0 max-w-full box-border px-3 py-2.5 rounded-xl bg-surface-muted/70 border border-border text-[13px] font-semibold text-ink focus:bg-surface focus:border-brand focus:outline-none ateqo-transition";

function parseDraftAmount(raw: string): number {
  const normalized = raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٬,،\s]/g, "")
    .trim();
  return Number(normalized);
}

export function DraftReviewDrawer({
  open,
  response,
  source,
  workspaces,
  wallets,
  categories,
  activeWorkspaceId,
  defaultWalletId,
  onClose,
  onCommitted,
}: DraftReviewDrawerProps) {
  const [items, setItems] = useState<EditableDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !response) return;
    const fallbackWs =
      activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
    const fallbackWal = defaultWalletId || wallets[0]?.id || "wal-cash";

    const mapped: EditableDraft[] = response.drafts.map((d) => {
      const wsId = resolveWorkspaceId(d.workspaceHint, workspaces, fallbackWs);
      const walId = resolveWalletId(d.walletHint, wallets, fallbackWal);
      const altWal = wallets.find((w) => w.id !== walId)?.id || walId;
      const toWalId = resolveWalletId(d.toWalletHint, wallets, altWal);
      const parsedDate = d.occurredAt ? d.occurredAt.slice(0, 10) : toLocalDateISO(new Date());

      return {
        tempId: d.tempId,
        type: d.type,
        amount: d.amount > 0 ? String(d.amount) : "",
        workspaceId: wsId,
        walletId: walId,
        toWalletId: toWalId,
        categoryName: d.categoryName || "مصاريف أخرى",
        counterpartyName: d.counterpartyName || "",
        affectsWallet: Boolean(d.affectsWallet),
        note: d.note || "",
        date: /^\d{4}-\d{2}-\d{2}$/.test(parsedDate) ? parsedDate : toLocalDateISO(new Date()),
        needsClarification: d.needsClarification,
        clarificationQuestion: d.clarificationQuestion,
      };
    });

    setItems(mapped);
    setError(null);
  }, [open, response, workspaces, wallets, activeWorkspaceId, defaultWalletId]);

  if (!open || !response) return null;

  const updateItem = (tempId: string, patch: Partial<EditableDraft>) => {
    setItems((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, ...patch } : item))
    );
  };

  const removeItem = (tempId: string) => {
    setItems((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  const handleConfirm = async () => {
    const validDrafts: ParsedDraftTransaction[] = [];
    for (const item of items) {
      const amt = parseDraftAmount(item.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setError("اكتب مبلغ أكبر من صفر لكل معاملة.");
        return;
      }
      const occurredAt = `${item.date}T${new Date().toTimeString().slice(0, 8)}`;
      validDrafts.push({
        tempId: item.tempId,
        type: item.type,
        amount: amt,
        currency: "EGP",
        workspaceHint: item.workspaceId,
        walletHint: item.walletId,
        toWalletHint: item.type === "transfer" ? item.toWalletId : undefined,
        categoryName: item.categoryName,
        counterpartyName: item.counterpartyName.trim() || undefined,
        affectsWallet:
          item.type === "debt_receivable" || item.type === "debt_payable"
            ? item.affectsWallet
            : undefined,
        note: item.note.trim() || item.categoryName,
        occurredAt,
        confidence: 1,
        needsClarification: false,
      });
    }

    if (validDrafts.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const fallbackWs =
        activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
      const result = await ateqoRepo.addDraftTransactions(validDrafts, {
        fallbackWorkspaceId: fallbackWs,
        fallbackWalletId: defaultWalletId || wallets[0]?.id || "wal-cash",
        source,
        transcript: response.transcript,
      });
      onCommitted(result.transactions.length, result.createdIds);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حصلت مشكلة أثناء الحفظ.");
    } finally {
      setSaving(false);
    }
  };

  const totalPreview = items.reduce((sum, item) => sum + (parseDraftAmount(item.amount) || 0), 0);

  const modal = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#1A1916]/55 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="تأكيد المعاملات"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-full sm:max-w-lg ateqo-sheet flex flex-col max-h-[88dvh] overflow-hidden animate-ateqo-sheet-in"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-border flex items-center justify-between gap-3 shrink-0 bg-surface">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-ink truncate">
                تأكيد التسجيل
              </h2>
              {response.mode === "gemini" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand shrink-0">
                  <AnimChatSparkIcon size={12} />
                  <span>ذكي</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent shrink-0">
                  <WifiOff className="w-3 h-3" />
                  <span>محلي</span>
                </span>
              )}
            </div>
            {response.transcript && (
              <p className="text-[12px] text-ink-muted truncate mt-0.5">
                &ldquo;{response.transcript}&rdquo;
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted hover:bg-border/60 text-ink-muted hover:text-ink ateqo-transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-3.5 sm:p-4 overflow-y-auto overscroll-contain min-h-0 space-y-3 flex-1 bg-canvas">
          {items.length === 0 ? (
            <div className="ateqo-card text-center py-6 px-4">
              <p className="text-[14px] font-bold text-ink">مفيش معاملات للحفظ</p>
            </div>
          ) : (
            items.map((item, idx) => {
              const isDebt =
                item.type === "debt_receivable" || item.type === "debt_payable";
              const isTransfer = item.type === "transfer";
              const availableCats = categories.filter(
                (c) =>
                  c.kind === "both" ||
                  (item.type === "income" ? c.kind === "income" : c.kind === "expense")
              );

              return (
                <div key={item.tempId} className="ateqo-card p-3.5 space-y-3 overflow-hidden">
                  {/* Item Header */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/70">
                    <span className="text-[12px] font-bold text-ink-muted tabular-nums">
                      معاملة #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.tempId)}
                      aria-label="حذف"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-expense hover:bg-expense-soft px-2 py-1 rounded-lg ateqo-transition cursor-pointer"
                    >
                      <AnimTrashIcon size={14} />
                      <span>حذف</span>
                    </button>
                  </div>

                  {item.needsClarification && (
                    <div className="flex items-start gap-2 p-2.5 rounded-xl bg-warning-soft text-warning text-[12px] font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{item.clarificationQuestion || "راجع التفاصيل قبل الحفظ."}</span>
                    </div>
                  )}

                  {/* Row 1: Amount + Type */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                        المبلغ (ج.م)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.amount}
                        onChange={(e) =>
                          updateItem(item.tempId, { amount: e.target.value })
                        }
                        placeholder="0"
                        className={`${FIELD_CLASS} text-base font-extrabold ateqo-num`}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                        النوع
                      </label>
                      <select
                        value={item.type}
                        onChange={(e) =>
                          updateItem(item.tempId, {
                            type: e.target.value as TransactionType,
                          })
                        }
                        className={FIELD_CLASS}
                      >
                        {DRAFT_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Row 2: Workspace + Wallet */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                        المساحة
                      </label>
                      <select
                        value={item.workspaceId}
                        onChange={(e) =>
                          updateItem(item.tempId, { workspaceId: e.target.value })
                        }
                        className={FIELD_CLASS}
                      >
                        {workspaces.map((ws) => (
                          <option key={ws.id} value={ws.id}>
                            {ws.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                        {isTransfer ? "من محفظة" : "المحفظة"}
                      </label>
                      <select
                        value={item.walletId}
                        onChange={(e) =>
                          updateItem(item.tempId, { walletId: e.target.value })
                        }
                        className={FIELD_CLASS}
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Row 3: Transfer / Debt / Category + Date */}
                  {isTransfer ? (
                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                        إلى محفظة
                      </label>
                      <select
                        value={item.toWalletId}
                        onChange={(e) =>
                          updateItem(item.tempId, { toWalletId: e.target.value })
                        }
                        className={FIELD_CLASS}
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id} disabled={w.id === item.walletId}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : isDebt ? (
                    <div className="space-y-2.5">
                      <div className="min-w-0">
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          اسم الشخص
                        </label>
                        <input
                          type="text"
                          value={item.counterpartyName}
                          onChange={(e) =>
                            updateItem(item.tempId, { counterpartyName: e.target.value })
                          }
                          placeholder="الاسم..."
                          className={FIELD_CLASS}
                        />
                      </div>
                      <label className="flex items-center justify-between gap-2 text-[12px] font-semibold text-ink-muted cursor-pointer">
                        <span>يؤثر على رصيد المحفظة؟</span>
                        <input
                          type="checkbox"
                          checked={item.affectsWallet}
                          onChange={(e) =>
                            updateItem(item.tempId, { affectsWallet: e.target.checked })
                          }
                          className="w-4 h-4 accent-brand rounded cursor-pointer"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="min-w-0">
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          التصنيف
                        </label>
                        <select
                          value={item.categoryName}
                          onChange={(e) =>
                            updateItem(item.tempId, { categoryName: e.target.value })
                          }
                          className={FIELD_CLASS}
                        >
                          {!availableCats.some((c) => c.name === item.categoryName) && (
                            <option value={item.categoryName}>{item.categoryName}</option>
                          )}
                          {availableCats.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                          التاريخ
                        </label>
                        <input
                          type="date"
                          value={item.date}
                          onChange={(e) =>
                            updateItem(item.tempId, { date: e.target.value })
                          }
                          className={`${FIELD_CLASS} tabular-nums`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Row 4: Note */}
                  <div className="min-w-0">
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      ملاحظة
                    </label>
                    <input
                      type="text"
                      value={item.note}
                      onChange={(e) => updateItem(item.tempId, { note: e.target.value })}
                      placeholder="وصف مختصر..."
                      className={FIELD_CLASS}
                    />
                  </div>
                </div>
              );
            })
          )}

          {error && (
            <p className="text-[12px] font-semibold text-expense bg-expense-soft rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}
        </div>

        {/* Sticky Footer CTA (always cleanly above system bars & nav) */}
        <div className="px-4 pt-3 pb-[max(1.25rem,var(--ateqo-safe-bottom))] border-t border-border bg-surface shrink-0">
          <button
            type="button"
            disabled={saving || items.length === 0}
            onClick={handleConfirm}
            className="group w-full py-3.5 px-5 rounded-2xl text-[15px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.22)] active:scale-[0.98] ateqo-transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <AnimCheckIcon size={18} />
            <span className="tabular-nums">
              {saving
                ? "جاري الحفظ..."
                : `تأكيد وحفظ (${items.length}) · ${formatCurrency(totalPreview)}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
