import type { DebtOverview } from "@/db/calculations";
import {
  AnimDebtIcon,
  AnimExpenseIcon,
  AnimIncomeIcon,
} from "@/components/ui/AnimatedIcons";
import { formatCurrency } from "@/utils/format";

export interface DebtSummaryStripProps {
  overview: DebtOverview;
}

export function DebtSummaryStrip({ overview }: DebtSummaryStripProps) {
  const { totalReceivable, totalPayable, netPosition } = overview;

  return (
    <div className="ateqo-card grid grid-cols-1 divide-y divide-border overflow-hidden sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:divide-x-reverse">
      {/* Receivable: ليك بره */}
      <div className="group p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-ink-muted">ليك بره</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-income-soft text-income">
            <AnimIncomeIcon size={17} />
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold text-income ateqo-num">
          {formatCurrency(totalReceivable)}
        </p>
        <p className="mt-0.5 text-[13px] text-ink-subtle">مستحق ليك عند العملاء والأشخاص</p>
      </div>

      {/* Payable: عليك لغيرك */}
      <div className="group p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-ink-muted">عليك لغيرك</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-expense-soft text-expense">
            <AnimExpenseIcon size={17} />
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold text-expense ateqo-num">
          {formatCurrency(totalPayable)}
        </p>
        <p className="mt-0.5 text-[13px] text-ink-subtle">مستحق عليك للموردين والأشخاص</p>
      </div>

      {/* Net position */}
      <div className="group bg-surface-muted/35 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-ink-muted">صافي موقف الديون</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-warning">
            <AnimDebtIcon size={17} />
          </span>
        </div>
        <p
          className={`mt-2 text-2xl font-extrabold ateqo-num ${
            netPosition > 0
              ? "text-income"
              : netPosition < 0
                ? "text-expense"
                : "text-ink"
          }`}
        >
          {formatCurrency(netPosition, { showSign: true })}
        </p>
        <p className="mt-0.5 text-[13px] text-ink-subtle">
          {netPosition > 0
            ? "صافي لصالحك"
            : netPosition < 0
              ? "صافي مستحق عليك"
              : "الحساب خالص ومتوازن"}
        </p>
      </div>
    </div>
  );
}

export default DebtSummaryStrip;
