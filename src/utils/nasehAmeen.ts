import { computeWorkspaceSummary, toLocalDateISO } from "@/db/calculations";
import type { AteqoDataBundle } from "@/hooks/useAteqoData";
import { formatCurrency } from "@/utils/format";

export type NasehTipTone = "urgent" | "warning" | "positive" | "checkin" | "advice";

export interface NasehAmeenTip {
  id: string;
  badge: string;
  title: string;
  message: string;
  tone: NasehTipTone;
  ctaLabel: string;
  ctaAction: "add_expense" | "open_bot" | "open_ledger" | "open_reports";
}

function getTopMonthExpenseCategory(
  data: AteqoDataBundle,
  monthKey: string
): { name: string; amount: number; percent: number } | null {
  const catMap = new Map(data.categories.map((c) => [c.id, c.name]));
  const totals = new Map<string, { name: string; amount: number }>();
  let total = 0;

  for (const tx of data.transactions) {
    if (tx.type !== "expense" || !tx.occurredAt.startsWith(monthKey)) continue;
    const amt = Number(tx.amount) || 0;
    if (amt <= 0) continue;
    total += amt;
    const key = tx.categoryId || tx.categoryName || "other";
    const name = (tx.categoryId && catMap.get(tx.categoryId)) || tx.categoryName || "أخرى";
    const prev = totals.get(key);
    if (prev) prev.amount += amt;
    else totals.set(key, { name, amount: amt });
  }

  if (total <= 0) return null;
  let top: { name: string; amount: number } | null = null;
  for (const item of totals.values()) {
    if (!top || item.amount > top.amount) top = item;
  }
  if (!top) return null;
  return { name: top.name, amount: top.amount, percent: Math.round((top.amount / total) * 100) };
}

export function buildNasehAmeenTips(data: AteqoDataBundle, now: Date = new Date()): NasehAmeenTip[] {
  const tips: NasehAmeenTip[] = [];
  const todayISO = toLocalDateISO(now);
  const monthKey = todayISO.slice(0, 7);

  // 1. Overdue or Due-Soon Gameyat & Recurring Bills
  const urgentRecurring = data.recurringStatuses.filter(
    (r) => r.item.isActive && (r.status === "overdue" || r.status === "due")
  );
  for (const r of urgentRecurring.slice(0, 2)) {
    const isGameya = r.item.kind === "gameya" || /جمعي[ةه]/i.test(r.item.title);
    const whenText =
      r.status === "overdue"
        ? `متأخر ${Math.abs(r.daysUntilDue)} يوم`
        : r.daysUntilDue === 0
          ? "معاده النهارده"
          : `بعد ${r.daysUntilDue} ${r.daysUntilDue === 1 ? "يوم" : "أيام"}`;

    tips.push({
      id: `rec-${r.item.id}`,
      badge: isGameya ? "جمعية" : "التزام",
      title: `${r.item.title} (${formatCurrency(r.item.amount)})`,
      message: whenText,
      tone: r.status === "overdue" ? "urgent" : "warning",
      ctaLabel: isGameya ? "الجمعيات" : "السجل",
      ctaAction: "open_ledger",
    });
  }

  // 2. Expense Check-in
  const latestTx = data.transactions[0];
  const hoursSinceLastTx = latestTx
    ? (now.getTime() - new Date(latestTx.occurredAt).getTime()) / (1000 * 60 * 60)
    : Infinity;
  const hasTodayTx = data.transactions.some(
    (t) => toLocalDateISO(new Date(t.occurredAt)) === todayISO
  );

  if (!hasTodayTx || hoursSinceLastTx >= 4) {
    tips.push({
      id: "checkin-today",
      badge: "تذكير",
      title: "صرفت حاجة النهارده؟",
      message: "سجّلها دلوقتي عشان حسابك يفضل مظبوط",
      tone: "checkin",
      ctaLabel: "سجّل",
      ctaAction: "add_expense",
    });
  }

  // 3. Exceeded or Warning Budgets
  const alertBudgets = data.budgetProgress.filter(
    (b) => b.status === "exceeded" || b.status === "warning"
  );
  if (alertBudgets.length > 0) {
    const b = alertBudgets[0];
    const pct = Math.round(b.ratio * 100);
    tips.push({
      id: `budget-${b.budget.id}`,
      badge: "ميزانية",
      title:
        b.status === "exceeded"
          ? `عدّيت الميزانية (${pct}%)`
          : `وصلت ${pct}% من الميزانية`,
      message: `${formatCurrency(b.spent)} من ${formatCurrency(b.limit)}`,
      tone: b.status === "exceeded" ? "urgent" : "warning",
      ctaLabel: "اسأل بوت عتيقو",
      ctaAction: "open_bot",
    });
  }

  // 4. Monthly Direction
  const monthSummary = computeWorkspaceSummary(data.transactions, "all", "month", now);
  if (monthSummary.txCount > 0) {
    const topCategory = getTopMonthExpenseCategory(data, monthKey);
    if (monthSummary.net < 0) {
      tips.push({
        id: "trend-down",
        badge: "عجز",
        title: `المصاريف أعلى بـ ${formatCurrency(Math.abs(monthSummary.net))}`,
        message: topCategory
          ? `أعلى بند: ${topCategory.name} (${topCategory.percent}%)`
          : "راجع بنود الصرف",
        tone: "warning",
        ctaLabel: "التقارير",
        ctaAction: "open_reports",
      });
    } else if (monthSummary.net > 0) {
      tips.push({
        id: "trend-up",
        badge: "فائض",
        title: `صافي الشهر +${formatCurrency(monthSummary.net)}`,
        message: "ميزانك في الأمان الشهر ده",
        tone: "positive",
        ctaLabel: "التقارير",
        ctaAction: "open_reports",
      });
    }
  }

  // 5. Debts Follow-up
  if (data.debtOverview.totalReceivable > 0 || data.debtOverview.totalPayable > 0) {
    const topDebtor = data.debtOverview.byCounterparty.find((c) => c.receivableRemaining > 0);
    tips.push({
      id: "debts-followup",
      badge: "آجل",
      title: `ليك ${formatCurrency(data.debtOverview.totalReceivable)} · عليك ${formatCurrency(data.debtOverview.totalPayable)}`,
      message: topDebtor
        ? `أكبر مبلغ عند ${topDebtor.counterparty.name} (${formatCurrency(topDebtor.receivableRemaining)})`
        : "راجع دفتر الديون",
      tone: "advice",
      ctaLabel: "الديون",
      ctaAction: "open_ledger",
    });
  }

  return tips;
}
