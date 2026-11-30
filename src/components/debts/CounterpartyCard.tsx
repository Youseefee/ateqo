import { FileText, User } from "lucide-react";
import type { CounterpartyDebtSummary } from "@/db/calculations";
import { AnimCheckIcon, AnimDebtIcon } from "@/components/ui/AnimatedIcons";
import { formatCurrency } from "@/utils/format";

export interface CounterpartyCardProps {
  summary: CounterpartyDebtSummary;
  onOpenStatement: (summary: CounterpartyDebtSummary) => void;
  onSettle: (summary: CounterpartyDebtSummary) => void;
}

export function CounterpartyCard({
  summary,
  onOpenStatement,
  onSettle,
}: CounterpartyCardProps) {
  const { counterparty, receivableRemaining, payableRemaining, netBalance, openDebtsCount } =
    summary;
  const isSettled = openDebtsCount === 0 && receivableRemaining === 0 && payableRemaining === 0;

  const theme = (() => {
    if (isSettled) {
      return {
        from: "#4B5563",
        to: "#64748B",
        amountColor: "#4B5563",
        badgeBg: "#F1F5F9",
        badgeText: "#475569",
        label: "خالص ومسدّد",
        displayAmount: "0 ج.م",
      };
    }
    if (receivableRemaining > 0 && payableRemaining === 0) {
      return {
        from: "#147A5E",
        to: "#1C9B77",
        amountColor: "#147A5E",
        badgeBg: "#E6F5F0",
        badgeText: "#147A5E",
        label: "ليك عنده",
        displayAmount: formatCurrency(receivableRemaining),
      };
    }
    if (payableRemaining > 0 && receivableRemaining === 0) {
      return {
        from: "#BD3C4B",
        to: "#D45261",
        amountColor: "#BD3C4B",
        badgeBg: "#FCEBEE",
        badgeText: "#BD3C4B",
        label: "عليك ليه",
        displayAmount: formatCurrency(payableRemaining),
      };
    }
    return {
      from: "#5C4FB3",
      to: "#7466CF",
      amountColor: netBalance >= 0 ? "#147A5E" : "#BD3C4B",
      badgeBg: "#EFEBFB",
      badgeText: "#5C4FB3",
      label: "الصافي",
      displayAmount: formatCurrency(netBalance, { showSign: true }),
    };
  })();

  return (
    <div
      style={{
        background: `linear-gradient(140deg, ${theme.from} 0%, ${theme.to} 100%)`,
      }}
      className="ateqo-list-item group relative overflow-hidden rounded-[24px] p-3.5 ring-1 ring-inset ring-white/18 shadow-[0_10px_26px_rgba(10,10,10,0.12)] hover:shadow-[0_14px_32px_rgba(10,10,10,0.18)] dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)] ateqo-transition space-y-3 animate-ateqo-card"
    >
      {/* Harmonized circular arc watermark matching Hero Card */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 130"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
      >
        <circle cx="44" cy="18" r="80" stroke="#FFFFFF" strokeWidth="1.4" />
        <circle cx="44" cy="18" r="122" stroke="#FFFFFF" strokeWidth="1" />
        <circle cx="290" cy="112" r="56" fill="#FFFFFF" fillOpacity="0.42" />
      </svg>

      <div className="relative flex items-center gap-3.5">
        {/* Prominent Amount Box */}
        <div className="shrink-0 min-w-[122px] sm:min-w-[144px] rounded-[16px] bg-surface border border-black/[0.05] dark:border-white/[0.08] px-3.5 py-2.5 text-center shadow-[0_6px_14px_rgba(0,0,0,0.14)]">
          <p
            style={{ color: theme.amountColor }}
            className="text-xl sm:text-2xl font-extrabold ateqo-num leading-tight"
          >
            {theme.displayAmount}
          </p>
          <span
            style={{
              backgroundColor: theme.badgeBg,
              color: theme.badgeText,
            }}
            className="mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold"
          >
            {theme.label}
          </span>
        </div>

        {/* Person Info */}
        <div className="min-w-0 flex-1 space-y-1 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/18 text-white">
              {isSettled ? <AnimCheckIcon size={17} /> : <User className="h-4 w-4" />}
            </span>
            <h3 className="truncate text-[16px] sm:text-[17px] font-bold text-white">
              {counterparty.name}
            </h3>
          </div>

          <p className="truncate text-[12px] sm:text-[13px] font-medium text-white/88 tabular-nums">
            {isSettled ? (
              <span>خالص ومسدّد</span>
            ) : (
              <span>
                {openDebtsCount} {openDebtsCount === 1 ? "حساب مفتوح" : "حسابات مفتوحة"}
              </span>
            )}
            {counterparty.phone && (
              <>
                <span> · </span>
                <span>{counterparty.phone}</span>
              </>
            )}
          </p>

          {receivableRemaining > 0 && payableRemaining > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] font-semibold text-white/95 tabular-nums">
              <span>ليك: {formatCurrency(receivableRemaining)}</span>
              <span>·</span>
              <span>عليك: {formatCurrency(payableRemaining)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Frosted Action Footer */}
      <div className="relative flex items-center gap-2 pt-1">
        {!isSettled && (
          <button
            type="button"
            onClick={() => onSettle(summary)}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-surface px-3 py-2 text-[13px] font-bold text-ink shadow-xs ateqo-transition hover:opacity-95 active:scale-[0.98]"
          >
            <AnimDebtIcon size={16} />
            <span>تسوية</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenStatement(summary)}
          className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/18 px-3 py-2 text-[13px] font-bold text-white ateqo-transition hover:bg-white/28 active:scale-[0.98]"
        >
          <FileText className="h-4 w-4" />
          <span>كشف حساب</span>
        </button>
      </div>
    </div>
  );
}

export default CounterpartyCard;
