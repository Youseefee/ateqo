import { memo } from "react";
import { Mic, Pencil } from "lucide-react";
import { PAYROLL_KIND_LABELS } from "@shared/defaults";
import type { Category, Transaction, TransactionType, Wallet, Workspace } from "@shared/types";
import {
  AnimDebtIcon,
  AnimExpenseIcon,
  AnimIncomeIcon,
  AnimTransferIcon,
  AnimTrashIcon,
} from "@/components/ui/AnimatedIcons";
import {
  formatCurrency,
  formatRelativeDate,
  formatTime,
  getTransactionTypeMeta,
} from "@/utils/format";

export interface TransactionRowProps {
  transaction: Transaction;
  workspace?: Workspace;
  wallet?: Wallet;
  toWallet?: Wallet;
  category?: Category;
  onEdit?: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
  showDate?: boolean;
}

interface CardVisuals {
  from: string;
  to: string;
  amountTextClass: string;
  badgeBgClass: string;
  kind: "income" | "expense" | "transfer" | "debt";
}

function getCardVisuals(type: TransactionType): CardVisuals {
  switch (type) {
    case "income":
    case "debt_settlement_in":
      return {
        from: "#147A5E",
        to: "#1C9B77",
        amountTextClass: "text-income",
        badgeBgClass: "bg-income-soft text-income",
        kind: "income",
      };
    case "expense":
    case "debt_settlement_out":
      return {
        from: "#BD3C4B",
        to: "#D45261",
        amountTextClass: "text-expense",
        badgeBgClass: "bg-expense-soft text-expense",
        kind: "expense",
      };
    case "transfer":
      return {
        from: "#1B668E",
        to: "#2680AE",
        amountTextClass: "text-transfer",
        badgeBgClass: "bg-transfer-soft text-transfer",
        kind: "transfer",
      };
    case "debt_receivable":
      return {
        from: "#C98212",
        to: "#E09B24",
        amountTextClass: "text-warning",
        badgeBgClass: "bg-accent-soft text-warning",
        kind: "debt",
      };
    case "debt_payable":
      return {
        from: "#5C4FB3",
        to: "#7466CF",
        amountTextClass: "text-[#5C4FB3] dark:text-[#A59BF5]",
        badgeBgClass: "bg-[#EFEBFB] text-[#5C4FB3] dark:bg-[#2A2548] dark:text-[#C5BEFA]",
        kind: "debt",
      };
  }
}

export const TransactionRow = memo(function TransactionRow({
  transaction,
  workspace,
  wallet,
  toWallet,
  category,
  onEdit,
  onDelete,
  showDate = true,
}: TransactionRowProps) {
  const meta = getTransactionTypeMeta(transaction.type);
  const visuals = getCardVisuals(transaction.type);

  const title =
    transaction.note ||
    transaction.categoryPath ||
    transaction.categoryName ||
    category?.name ||
    meta.label;

  const categoryLabel =
    transaction.categoryPath ||
    category?.name ||
    transaction.categoryName ||
    meta.shortLabel;
  const walletLabel =
    transaction.type === "transfer"
      ? `${wallet?.name ?? "محفظة"} ← ${toWallet?.name ?? "محفظة"}`
      : wallet?.name;

  const timeLabel = showDate
    ? formatRelativeDate(transaction.occurredAt)
    : formatTime(transaction.occurredAt);

  const subtitleParts: string[] = [];
  if (transaction.counterpartyName) {
    subtitleParts.push(transaction.counterpartyName);
  } else if (transaction.workerName && !title.includes(transaction.workerName)) {
    const pKind = transaction.payrollKind ? ` (${PAYROLL_KIND_LABELS[transaction.payrollKind]})` : "";
    subtitleParts.push(`${transaction.workerName}${pKind}`);
  } else if (categoryLabel && categoryLabel !== title) {
    subtitleParts.push(categoryLabel);
  }
  if (walletLabel) {
    subtitleParts.push(walletLabel);
  } else if (workspace?.name) {
    subtitleParts.push(workspace.name);
  }
  if (timeLabel) {
    subtitleParts.push(timeLabel);
  }

  return (
    <div
      style={{
        background: `linear-gradient(140deg, ${visuals.from} 0%, ${visuals.to} 100%)`,
      }}
      className="ateqo-list-item group relative overflow-hidden rounded-[22px] p-2.5 sm:p-3 ring-1 ring-inset ring-white/18 shadow-[0_8px_24px_rgba(10,10,10,0.10)] hover:shadow-[0_12px_30px_rgba(10,10,10,0.16)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.44)] ateqo-transition animate-ateqo-card"
    >
      {/* Harmonized circular arc watermark matching Hero Card */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 110"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.13]"
      >
        <circle cx="38" cy="18" r="72" stroke="#FFFFFF" strokeWidth="1.4" />
        <circle cx="38" cy="18" r="112" stroke="#FFFFFF" strokeWidth="1" />
        <circle cx="290" cy="96" r="54" fill="#FFFFFF" fillOpacity="0.4" />
      </svg>

      <div className="relative flex items-center gap-3">
        {/* Prominent Amount Pill Box */}
        <div className="shrink-0 min-w-[116px] sm:min-w-[136px] rounded-[16px] bg-surface border border-black/[0.05] dark:border-white/[0.08] px-3 py-2.5 text-center shadow-[0_6px_14px_rgba(0,0,0,0.14)]">
          <p className={`text-lg sm:text-xl font-extrabold ateqo-num leading-tight ${visuals.amountTextClass}`}>
            {meta.sign}
            {formatCurrency(transaction.amount)}
          </p>
          <span
            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${visuals.badgeBgClass}`}
          >
            {meta.shortLabel}
          </span>
        </div>

        {/* Title & Metadata */}
        <div className="min-w-0 flex-1 space-y-1 text-white">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/18 text-white">
              {visuals.kind === "income" && <AnimIncomeIcon size={14} />}
              {visuals.kind === "expense" && <AnimExpenseIcon size={14} />}
              {visuals.kind === "transfer" && <AnimTransferIcon size={14} />}
              {visuals.kind === "debt" && <AnimDebtIcon size={14} />}
            </span>
            <p className="truncate text-[15px] sm:text-[16px] font-bold text-white leading-snug">
              {title}
            </p>
            {transaction.source === "voice" && (
              <span
                title="مسجّل بالصوت"
                aria-label="مسجّل بالصوت"
                className="inline-flex shrink-0 items-center rounded-full bg-white/18 p-1 text-white"
              >
                <Mic className="h-3 w-3" />
              </span>
            )}
          </div>

          {subtitleParts.length > 0 && (
            <p className="truncate text-[12px] sm:text-[13px] font-medium text-white/88 tabular-nums">
              {subtitleParts.join(" · ")}
            </p>
          )}
        </div>

        {/* Edit & Delete Actions */}
        {(onEdit || onDelete) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(transaction)}
                aria-label="تعديل المعاملة"
                title="تعديل"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white/95 ateqo-transition hover:bg-white/28 hover:text-white active:scale-95"
              >
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(transaction)}
                aria-label="حذف المعاملة"
                title="حذف"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white/95 ateqo-transition hover:bg-white/28 hover:text-white active:scale-95"
              >
                <AnimTrashIcon size={16} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
