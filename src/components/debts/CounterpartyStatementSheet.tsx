import { useMemo, useState } from "react";
import { Check, Copy, Phone, X } from "lucide-react";
import type { DebtRecord, Wallet, Workspace } from "@shared/types";
import type { CounterpartyDebtSummary } from "@/db/calculations";
import {
  AnimCheckIcon,
  AnimDebtIcon,
  AnimExpenseIcon,
  AnimIncomeIcon,
  AnimTrashIcon,
} from "@/components/ui/AnimatedIcons";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency, formatFullDate, formatShortDate } from "@/utils/format";

export interface CounterpartyStatementSheetProps {
  summary: CounterpartyDebtSummary | null;
  workspaces: Workspace[];
  wallets: Wallet[];
  onClose: () => void;
  onSettleDebt: (debt: DebtRecord) => void;
  onNotify: (msg: string) => void;
}

export function CounterpartyStatementSheet({
  summary,
  workspaces,
  wallets,
  onClose,
  onSettleDebt,
  onNotify,
}: CounterpartyStatementSheetProps) {
  const [copied, setCopied] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const wsMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);
  const walMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const stats = useMemo(() => {
    if (!summary) return { original: 0, paid: 0, remaining: 0 };
    const original = summary.debts.reduce((acc, d) => acc + d.totalAmount, 0);
    const paid = summary.debts.reduce((acc, d) => acc + d.paidAmount, 0);
    const remaining = summary.debts.reduce((acc, d) => acc + d.remainingAmount, 0);
    return { original, paid, remaining };
  }, [summary]);

  // Compute running balance chronologically (oldest -> newest) then display newest first
  const timelineWithRunning = useMemo(() => {
    if (!summary) return [];
    const asc = [...summary.statement].sort((a, b) => a.date.localeCompare(b.date));
    let running = 0; // positive => ليك عنده, negative => عليك ليه
    const enriched = asc.map((entry) => {
      if (entry.kind === "debt_created") {
        running += entry.direction === "receivable" ? entry.amount : -entry.amount;
      } else {
        running += entry.direction === "receivable" ? -entry.amount : entry.amount;
      }
      const rounded = Math.round((running + Number.EPSILON) * 100) / 100;
      return { ...entry, runningBalance: rounded };
    });
    return enriched.reverse();
  }, [summary]);

  if (!summary) return null;

  const { counterparty, receivableRemaining, payableRemaining, netBalance, debts } = summary;
  const openDebts = debts.filter((d) => d.status !== "settled" && d.remainingAmount > 0);

  const handleCopyStatement = async () => {
    const lines: string[] = [
      `كشف حساب: ${counterparty.name}`,
      `التاريخ: ${formatFullDate(new Date().toISOString())}`,
      "------------------",
    ];
    if (receivableRemaining > 0) {
      lines.push(`• المستحق لك: ${formatCurrency(receivableRemaining)}`);
    }
    if (payableRemaining > 0) {
      lines.push(`• المستحق عليك: ${formatCurrency(payableRemaining)}`);
    }
    lines.push(
      `• الصافي الحالي: ${
        netBalance > 0
          ? `${formatCurrency(netBalance)} (ليك عنده)`
          : netBalance < 0
            ? `${formatCurrency(Math.abs(netBalance))} (عليك ليه)`
            : "0 ج.م (الحساب خالص)"
      }`
    );
    lines.push(
      `• إجمالي الأصل: ${formatCurrency(stats.original)} | المسدّد: ${formatCurrency(stats.paid)}`
    );
    lines.push("------------------");
    lines.push("سجل الحركات:");

    for (const item of [...timelineWithRunning].reverse()) {
      const kindLabel =
        item.kind === "debt_created"
          ? item.direction === "receivable"
            ? "دين جديد (ليك)"
            : "دين جديد (عليك)"
          : item.direction === "receivable"
            ? "تحصيل دفعة"
            : "سداد دفعة";
      lines.push(
        `- ${formatShortDate(item.date)} | ${kindLabel}: ${formatCurrency(item.amount)} (${item.description})`
      );
    }
    lines.push("------------------");
    lines.push("تم الإنشاء بواسطة عتيقو");

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      onNotify("تم نسخ كشف الحساب جاهز للإرسال على واتساب");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify("تعذر النسخ تلقائياً، جرّب مرة تانية");
    }
  };

  const handleDeleteDebt = async (debt: DebtRecord) => {
    setDeletingId(debt.id);
    try {
      await ateqoRepo.deleteDebt(debt.id);
      onNotify("تم حذف سجل الدين وحركاته");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "فشل حذف الدين");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-[#1A1916]/45 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`كشف حساب ${counterparty.name}`}
        className="ateqo-sheet flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden pb-[max(0.5rem,var(--ateqo-safe-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border bg-surface px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-ink">
              كشف حساب {counterparty.name}
            </h2>
            {counterparty.phone && (
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-[13px] text-ink-muted tabular-nums">
                <Phone className="h-3.5 w-3.5 text-ink-subtle" />
                {counterparty.phone}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCopyStatement}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand-soft px-3 py-2 text-[13px] font-semibold text-brand ateqo-transition hover:bg-brand hover:text-[#FAF9F5]"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? "تم النسخ" : "نسخ للواتساب"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-surface-muted text-ink-muted ateqo-transition hover:bg-border/70 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto bg-canvas/55 p-5">
          {/* Unified Summary Metrics Strip */}
          <div className="ateqo-card grid grid-cols-3 divide-x divide-x-reverse divide-border overflow-hidden">
            <div className="p-3.5 text-center">
              <span className="block text-[13px] text-ink-muted">إجمالي الأصل</span>
              <span className="mt-1 block text-[15px] font-bold text-ink tabular-nums">
                {formatCurrency(stats.original)}
              </span>
            </div>
            <div className="p-3.5 text-center">
              <span className="block text-[13px] text-ink-muted">تم سداده</span>
              <span className="mt-1 block text-[15px] font-bold text-income tabular-nums">
                {formatCurrency(stats.paid)}
              </span>
            </div>
            <div className="bg-surface-muted/35 p-3.5 text-center">
              <span className="block text-[13px] text-ink-muted">المتبقي الصافي</span>
              <span
                className={`mt-1 block text-[15px] font-bold tabular-nums ${
                  netBalance > 0
                    ? "text-income"
                    : netBalance < 0
                      ? "text-expense"
                      : "text-ink"
                }`}
              >
                {formatCurrency(netBalance, { showSign: true })}
              </span>
            </div>
          </div>

          {/* Open Debts quick settle list */}
          {openDebts.length > 0 && (
            <section className="space-y-2">
              <h3 className="px-1 text-[13px] font-semibold text-ink-muted">
                الحسابات المفتوحة ({openDebts.length})
              </h3>
              <div className="ateqo-card divide-y divide-border/70 overflow-hidden">
                {openDebts.map((debt) => {
                  const ws = wsMap.get(debt.workspaceId);
                  const isRec = debt.direction === "receivable";
                  const metaLine = [
                    ws?.name,
                    formatShortDate(debt.createdAt),
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <div key={debt.id} className="bg-surface p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[13px] text-ink-muted tabular-nums">
                            <span
                              className={`font-semibold ${
                                isRec ? "text-income" : "text-expense"
                              }`}
                            >
                              {isRec ? "ليك عنده" : "عليك ليه"}
                            </span>
                            {metaLine && <span> · {metaLine}</span>}
                          </p>
                          <p className="mt-1 text-[15px] font-semibold text-ink">
                            {debt.description || "معاملة آجل"}
                          </p>
                          <p className="mt-0.5 text-[13px] text-ink-muted tabular-nums">
                            الأصل: {formatCurrency(debt.totalAmount)} · المسدّد:{" "}
                            {formatCurrency(debt.paidAmount)}
                          </p>
                        </div>

                        <div className="shrink-0 text-left">
                          <span className="block text-[13px] text-ink-subtle">المتبقي</span>
                          <span
                            className={`text-lg font-bold tabular-nums ${
                              isRec ? "text-income" : "text-expense"
                            }`}
                          >
                            {formatCurrency(debt.remainingAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSettleDebt(debt)}
                          className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-[13px] font-semibold text-[#FAF9F5] ateqo-transition hover:bg-brand-hover active:scale-[0.98]"
                        >
                          <AnimDebtIcon size={16} />
                          <span>{isRec ? "تسجيل تحصيل" : "تسجيل سداد"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === debt.id}
                          onClick={() => handleDeleteDebt(debt)}
                          aria-label="حذف السجل"
                          title="حذف السجل"
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-surface-muted text-ink-subtle ateqo-transition hover:bg-expense-soft hover:text-expense disabled:opacity-50"
                        >
                          <AnimTrashIcon size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Chronological timeline */}
          <section className="space-y-2">
            <h3 className="px-1 text-[13px] font-semibold text-ink-muted">
              سجل الحركات ({timelineWithRunning.length})
            </h3>
            {timelineWithRunning.length === 0 ? (
              <div className="ateqo-card p-6 text-center text-[15px] text-ink-muted">
                مفيش حركات مسجلة لسه
              </div>
            ) : (
              <div className="ateqo-card divide-y divide-border/70 overflow-hidden">
                {timelineWithRunning.map((entry) => {
                  const wallet = entry.walletId ? walMap.get(entry.walletId) : undefined;
                  const isSettlement = entry.kind === "settlement";
                  const isReceivable = entry.direction === "receivable";

                  const kindText = isSettlement
                    ? isReceivable
                      ? "تحصيل دفعة"
                      : "سداد دفعة"
                    : isReceivable
                      ? "آجل ليك"
                      : "آجل عليك";

                  const subtitleParts = [
                    formatFullDate(entry.date),
                    kindText,
                    wallet?.name,
                  ].filter(Boolean);

                  return (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 bg-surface p-3.5"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            isSettlement
                              ? "bg-income-soft text-income"
                              : isReceivable
                                ? "bg-accent-soft text-warning"
                                : "bg-expense-soft text-expense"
                          }`}
                        >
                          {isSettlement ? (
                            <AnimCheckIcon size={17} />
                          ) : isReceivable ? (
                            <AnimIncomeIcon size={17} />
                          ) : (
                            <AnimExpenseIcon size={17} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[15px] font-semibold text-ink">
                            {entry.description}
                          </p>
                          <p className="mt-0.5 text-[13px] text-ink-muted tabular-nums">
                            {subtitleParts.join(" · ")}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-left">
                        <span
                          className={`block text-[15px] font-bold tabular-nums ${
                            isSettlement
                              ? "text-income"
                              : isReceivable
                                ? "text-warning"
                                : "text-expense"
                          }`}
                        >
                          {formatCurrency(entry.amount)}
                        </span>
                        <span className="mt-0.5 block text-[13px] text-ink-subtle tabular-nums">
                          الرصيد: {formatCurrency(entry.runningBalance, { showSign: true })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default CounterpartyStatementSheet;
