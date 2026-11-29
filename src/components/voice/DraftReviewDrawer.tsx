import { useEffect, useState } from "react";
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
  { value: "debt_receivable", label: "آجل (ليك بره)" },
  { value: "debt_payable", label: "دين (عليك لغيرك)" },
];

const FIELD_CLASS =
  "w-full min-w-0 px-2.5 sm:px-3 py-2.5 rounded-xl bg-surface-muted/65 border border-border text-[13px] sm:text-sm font-semibold text-ink focus:bg-surface focus:border-brand focus:outline-none ateqo-transition";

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
        setError("تأكد إن كل المعاملات فيها مبلغ أكبر من صفر، أو احذف المعاملة الفاضية.");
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
      setError(err instanceof Error ? err.message : "حصلت مشكلة أثناء حفظ المعاملات.");
    } finally {
      setSaving(false);
    }
  };

  const totalPreview = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1A1916]/45 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="مراجعة المعاملات قبل الحفظ"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-full sm:max-w-xl ateqo-sheet flex flex-col max-h-[min(92dvh,calc(100dvh-var(--ateqo-safe-top)-0.5rem))] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-3 shrink-0 bg-surface">
          <div className="space-y-1 min-w-0">
            <h2 className="text-lg font-bold text-ink">مراجعة وتأكيد المعاملات</h2>
            <p className="text-[13px] text-ink-muted flex items-center gap-1.5 flex-wrap">
              <span>{response.assistantReply}</span>
              <span aria-hidden="true" className="text-border-strong">
                ·
              </span>
              {response.mode === "gemini" ? (
                <span className="inline-flex items-center gap-1 font-semibold text-brand">
                  <AnimChatSparkIcon size={14} />
                  <span>تحليل ذكي</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>تحليل محلي</span>
                </span>
              )}
            </p>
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

        {/* Body */}
        <div className="p-3.5 sm:p-5 overflow-y-auto overscroll-contain min-h-0 space-y-3.5 flex-1 bg-canvas">
          {/* Transcript preview */}
          {response.transcript && (
            <div className="px-4 py-3 rounded-2xl bg-brand-soft/75 space-y-1">
              <p className="text-[13px] font-semibold text-brand">
                {source === "receipt" ? "ملخص الفاتورة الممسوحة" : "النص المفهوم"}
              </p>
              <p className="text-[15px] font-medium text-ink leading-relaxed">
                &ldquo;{response.transcript}&rdquo;
              </p>
            </div>
          )}

          {items.length === 0 ? (
            <div className="ateqo-card text-center py-8 px-4 space-y-1.5">
              <p className="text-[15px] font-bold text-ink">
                مفيش معاملات متبقية للحفظ
              </p>
              <p className="text-[13px] text-ink-muted">
                تقدر تقفل النافذة وتجرب تقول أو تكتب المعاملة تاني.
              </p>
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
                <div key={item.tempId} className="ateqo-card p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/70">
                    <span className="text-[13px] font-semibold text-ink-muted tabular-nums">
                      معاملة {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.tempId)}
                      aria-label="حذف المعاملة من المراجعة"
                      className="group inline-flex items-center gap-1 text-[13px] font-semibold text-expense hover:bg-expense-soft px-2.5 py-1 rounded-xl ateqo-transition cursor-pointer"
                    >
                      <AnimTrashIcon size={15} />
                      <span>حذف</span>
                    </button>
                  </div>

                  {item.needsClarification && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-warning-soft text-warning text-[13px] font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {item.clarificationQuestion ||
                          "راجع تفاصيل المعاملة دي للتأكد قبل الحفظ."}
                      </span>
                    </div>
                  )}

                  {/* Type + Amount */}
                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <label className="block text-[12px] sm:text-[13px] font-medium text-ink-muted mb-1">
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

                    <div className="min-w-0">
                      <label className="block text-[12px] sm:text-[13px] font-medium text-ink-muted mb-1">
                        المبلغ (ج.م)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.amount}
                        onChange={(e) =>
                          updateItem(item.tempId, { amount: e.target.value })
                        }
                        className={`${FIELD_CLASS} text-base font-bold tabular-nums`}
                      />
                    </div>
                  </div>

                  {/* Workspace + Wallet */}
                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <label className="block text-[12px] sm:text-[13px] font-medium text-ink-muted mb-1">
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
                      <label className="block text-[12px] sm:text-[13px] font-medium text-ink-muted mb-1">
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

                  {/* To Wallet or Debt or Category */}
                  {isTransfer ? (
                    <div>
                      <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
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
                      <div>
                        <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
                          اسم الشخص أو العميل أو المورد
                        </label>
                        <input
                          type="text"
                          value={item.counterpartyName}
                          onChange={(e) =>
                            updateItem(item.tempId, { counterpartyName: e.target.value })
                          }
                          placeholder="اسم الشخص..."
                          className={FIELD_CLASS}
                        />
                      </div>
                      <label className="flex items-center justify-between gap-2 text-[13px] font-medium text-ink-muted cursor-pointer pt-0.5">
                        <span>يؤثر على رصيد المحفظة (سلف كاش)؟</span>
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
                    <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5 sm:gap-3">
                      <div className="min-w-0">
                        <label className="block text-[12px] sm:text-[13px] font-medium text-ink-muted mb-1">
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
                        <label className="block text-[12px] sm:text-[13px] font-medium text-ink-muted mb-1">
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

                  {/* Note */}
                  <div>
                    <label className="block text-[13px] font-medium text-ink-muted mb-1.5">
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
            <p className="text-[13px] font-semibold text-expense bg-expense-soft rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}
        </div>

        {/* Footer CTA */}
        <div className="p-4 border-t border-border bg-surface shrink-0 safe-bottom">
          <button
            type="button"
            disabled={saving || items.length === 0}
            onClick={handleConfirm}
            className="group w-full py-3.5 px-5 rounded-2xl text-[15px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.20)] active:scale-[0.99] ateqo-transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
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
}
