import { useState } from "react";
import { PauseCircle, Pencil, PlayCircle } from "lucide-react";
import type { Wallet, Workspace } from "@shared/types";
import {
  AnimCheckIcon,
  AnimRepeatIcon,
  AnimTrashIcon,
  AnimWalletIcon,
} from "@/components/ui/AnimatedIcons";
import type { RecurringStatusView } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency, formatShortDate, getCadenceLabel } from "@/utils/format";

export interface RecurringCardProps {
  view: RecurringStatusView;
  workspace?: Workspace;
  wallet?: Wallet;
  onEdit: (view: RecurringStatusView) => void;
  onNotify: (msg: string) => void;
}

export function RecurringCard({
  view,
  workspace,
  wallet,
  onEdit,
  onNotify,
}: RecurringCardProps) {
  const { item, status, daysUntilDue } = view;
  const [paying, setPaying] = useState(false);

  const statusMeta = (() => {
    if (status === "paused") {
      return {
        text: "موقوف",
        textCls: "text-ink-subtle font-medium",
        iconBg: "bg-surface-muted text-ink-muted",
        borderCls: "border-border",
      };
    }
    if (status === "overdue") {
      const daysLate = Math.abs(daysUntilDue);
      return {
        text: daysLate === 1 ? "متأخر يوم" : `متأخر ${daysLate} أيام`,
        textCls: "text-expense font-semibold",
        iconBg: "bg-expense-soft text-expense",
        borderCls: "border-expense/35",
      };
    }
    if (daysUntilDue === 0) {
      return {
        text: "مستحق اليوم",
        textCls: "text-warning font-semibold",
        iconBg: "bg-warning-soft text-warning",
        borderCls: "border-accent/45",
      };
    }
    if (status === "due") {
      return {
        text: `قريب (بعد ${daysUntilDue} ${daysUntilDue === 1 ? "يوم" : "أيام"})`,
        textCls: "text-warning font-semibold",
        iconBg: "bg-warning-soft text-warning",
        borderCls: "border-accent/45",
      };
    }
    return {
      text: `بعد ${daysUntilDue} يوم`,
      textCls: "text-income font-semibold",
      iconBg: "bg-brand-soft text-brand",
      borderCls: "border-border",
    };
  })();

  const handlePayNow = async () => {
    setPaying(true);
    try {
      await ateqoRepo.payRecurringItem(item.id, item.walletId);
      onNotify(`تم تسجيل دفعة "${item.title}" (${formatCurrency(item.amount)}) وتحديث الموعد القادم`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "حصلت مشكلة أثناء تسجيل الدفعة");
    } finally {
      setPaying(false);
    }
  };

  const handleToggleActive = async () => {
    await ateqoRepo.updateRecurringItem(item.id, { isActive: !item.isActive });
    onNotify(item.isActive ? `تم إيقاف "${item.title}" مؤقتاً` : `تم تفعيل "${item.title}"`);
  };

  const handleDelete = async () => {
    await ateqoRepo.deleteRecurringItem(item.id);
    onNotify(`تم حذف الالتزام "${item.title}"`);
  };

  return (
    <div
      className={`ateqo-card ateqo-shimmer-card ateqo-transition p-5 animate-ateqo-card ${statusMeta.borderCls} ${
        !item.isActive ? "opacity-75" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${statusMeta.iconBg}`}
          >
            <AnimRepeatIcon size={20} active={status === "overdue" || status === "due"} />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-bold text-ink">{item.title}</h3>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-muted tabular-nums">
              <span className={statusMeta.textCls}>{statusMeta.text}</span>
              <span className="text-border-strong" aria-hidden="true">
                ·
              </span>
              <span>{getCadenceLabel(item.cadence)}</span>
              <span className="text-border-strong" aria-hidden="true">
                ·
              </span>
              <span>الموعد: {formatShortDate(item.nextDueDate)}</span>
            </div>

            {(workspace || wallet) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-ink-muted">
                {workspace && (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: workspace.color }}
                    />
                    {workspace.name}
                  </span>
                )}
                {workspace && wallet && (
                  <span className="text-border-strong" aria-hidden="true">
                    ·
                  </span>
                )}
                {wallet && (
                  <span className="inline-flex items-center gap-1">
                    <AnimWalletIcon size={14} className="text-ink-subtle" />
                    {wallet.name}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 text-left">
          <span
            className={`block text-xl font-extrabold ateqo-num ${
              item.type === "income" ? "text-income" : "text-ink"
            }`}
          >
            {formatCurrency(item.amount)}
          </span>
        </div>
      </div>

      {/* Action footer */}
      <div className="mt-4 flex items-center gap-2 border-t border-border/70 pt-3.5">
        {item.isActive && (
          <button
            type="button"
            disabled={paying}
            onClick={handlePayNow}
            className="ateqo-transition group flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-soft px-3.5 py-2 text-[13px] font-bold text-brand hover:bg-brand hover:text-brand-fg active:scale-[0.99] disabled:opacity-50 cursor-pointer"
          >
            <AnimCheckIcon size={16} />
            <span>{paying ? "جاري التسجيل..." : "تسجيل الآن"}</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleToggleActive}
          title={item.isActive ? "إيقاف مؤقت" : "تفعيل"}
          className="ateqo-transition flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-surface px-3 text-[13px] font-semibold text-ink-muted hover:border-border-strong hover:bg-surface-muted hover:text-ink"
        >
          {item.isActive ? (
            <>
              <PauseCircle className="h-4 w-4" />
              <span>إيقاف</span>
            </>
          ) : (
            <>
              <PlayCircle className="h-4 w-4 text-income" />
              <span>تفعيل</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => onEdit(view)}
          aria-label="تعديل"
          className="ateqo-transition flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink-muted hover:border-border-strong hover:bg-surface-muted hover:text-ink"
        >
          <Pencil className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
          aria-label="حذف"
          className="ateqo-transition group flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink-muted hover:border-expense/35 hover:bg-expense-soft hover:text-expense"
        >
          <AnimTrashIcon size={16} />
        </button>
      </div>
    </div>
  );
}

export default RecurringCard;
