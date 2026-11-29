import { Mic } from "lucide-react";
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
  onDelete?: (tx: Transaction) => void;
  showDate?: boolean;
}

interface CardVisuals {
  from: string;
  to: string;
  amountTextColor: string;
  badgeBg: string;
  badgeText: string;
  kind: "income" | "expense" | "transfer" | "debt";
}

function getCardVisuals(type: TransactionType): CardVisuals {
  switch (type) {
    case "income":
    case "debt_settlement_in":
      return {
        from: "#147A5E",
        to: "#1C9B77",
        amountTextColor: "#147A5E",
        badgeBg: "#E6F5F0",
        badgeText: "#147A5E",
        kind: "income",
      };
    case "expense":
    case "debt_settlement_out":
      return {
        from: "#BD3C4B",
        to: "#D45261",
        amountTextColor: "#BD3C4B",
        badgeBg: "#FCEBEE",
        badgeText: "#BD3C4B",
        kind: "expense",
      };
    case "transfer":
      return {
        from: "#1B668E",
        to: "#2680AE",
        amountTextColor: "#1B668E",
        badgeBg: "#E8F3F8",
        badgeText: "#1B668E",
        kind: "transfer",
      };
    case "debt_receivable":
      return {
        from: "#C98212",
        to: "#E09B24",
        amountTextColor: "#A6690B",
        badgeBg: "#FDF3DF",
        badgeText: "#A6690B",
        kind: "debt",
      };
    case "debt_payable":
      return {
        from: "#5C4FB3",
        to: "#7466CF",
        amountTextColor: "#5C4FB3",
        badgeBg: "#EFEBFB",
        badgeText: "#5C4FB3",
        kind: "debt",
      };
  }
}

export function TransactionRow({
  transaction,
  workspace,
  wallet,
  toWallet,
  category,
  onDelete,
  showDate = true,
}: TransactionRowProps) {
  const meta = getTransactionTypeMeta(transaction.type);
  const visuals = getCardVisuals(transaction.type);

  const title =
    transaction.note ||
    transaction.categoryName ||
    category?.name ||
    meta.label;

  const categoryLabel = category?.name || transaction.categoryName || meta.shortLabel;
  const walletLabel =
    transaction.type === "transfer"
      ? `${wallet?.name ?? "محفظة"} ← ${toWallet?.name ?? "محفظة"}`
      : wallet?.name;

  const timeLabel = formatTime(transaction.occurredAt);
  const dateLabel = showDate ? formatRelativeDate(transaction.occurredAt) : "";
  const timestampLabel = [dateLabel, timeLabel].filter(Boolean).join(" ");

  const subtitleParts: string[] = [];
  if (categoryLabel && categoryLabel !== title) {
    subtitleParts.push(categoryLabel);
  }
  if (walletLabel) {
    subtitleParts.push(walletLabel);
  }
  if (workspace?.name) {
    subtitleParts.push(workspace.name);
  }
  if (transaction.counterpartyName) {
    subtitleParts.push(transaction.counterpartyName);
  }
  if (timestampLabel) {
    subtitleParts.push(timestampLabel);
  }

  return (
    <div
      style={{
        background: `linear-gradient(135deg, ${visuals.from} 0%, ${visuals.to} 100%)`,
      }}
      className="group relative overflow-hidden rounded-[22px] p-2.5 sm:p-3 shadow-[0_8px_20px_rgba(26,25,22,0.10)] hover:shadow-[0_12px_26px_rgba(26,25,22,0.15)] ateqo-transition"
    >
      {/* Subtle geometric watermark */}
      <svg
        aria-hidden="true"
        viewBox="0 0 260 100"
        fill="none"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
      >
        <circle cx="38" cy="84" r="52" fill="#FFFFFF" />
        <path d="M125 98L170 28L212 98H125Z" fill="#FFFFFF" fillOpacity="0.6" />
      </svg>

      <div className="relative flex items-center gap-3">
        {/* Prominent Warm-White Amount Box */}
        <div className="shrink-0 min-w-[116px] sm:min-w-[136px] rounded-[16px] bg-[#FAF9F5] px-3 py-2.5 text-center shadow-[0_4px_12px_rgba(0,0,0,0.10)]">
          <p
            style={{ color: visuals.amountTextColor }}
            className="text-lg sm:text-xl font-extrabold ateqo-num leading-tight"
          >
            {meta.sign}
            {formatCurrency(transaction.amount)}
          </p>
          <span
            style={{
              backgroundColor: visuals.badgeBg,
              color: visuals.badgeText,
            }}
            className="mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold"
          >
            {meta.shortLabel}
          </span>
        </div>

        {/* Title & Metadata on Colored Body */}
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

        {/* Delete Button */}
        {onDelete && (
          <button
            type="button"
            onClick={() => onDelete(transaction)}
            aria-label="حذف المعاملة"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white/90 ateqo-transition hover:bg-white/28 hover:text-white active:scale-95"
          >
            <AnimTrashIcon size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
