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

export function buildNasehAmeenTips(data: AteqoDataBundle, now: Date = new Date()): NasehAmeenTip[] {
  const tips: NasehAmeenTip[] = [];
  const todayISO = toLocalDateISO(now);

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
      badge: isGameya ? "تذكير جمعية" : "ميعاد قريب",
      title: `${r.item.title} — ${whenText}`,
      message: `يا مدير، ${r.item.title} بمبلغ ${formatCurrency(r.item.amount)} ${whenText}. راجع المحفظة وجهّز المبلغ عشان حساباتك تفضل مضبوطة.`,
      tone: r.status === "overdue" ? "urgent" : "warning",
      ctaLabel: isGameya ? "افتح الجمعيات" : "راجع السجل",
      ctaAction: "open_ledger",
    });
  }

  // 2. Periodic Expense Check-in ("صرفت حاجة؟")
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
      badge: "ناصح أمين بيفكرك",
      title: "صرفت حاجة النهارده ولسه مسجلتهاش؟",
      message:
        "المصروف الصغير اللي بيتنسي هو اللي بيضيع الحساب آخر الشهر. قول لعتيقو بالصوت أو سجلها في ثواني دلوقتي.",
      tone: "checkin",
      ctaLabel: "سجّل مصروف دلوقتي",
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
      badge: "تنبيه ميزانية",
      title:
        b.status === "exceeded"
          ? `تجاوزت حد الميزانية (${pct}%)`
          : `قرّبت من سقف الميزانية (${pct}%)`,
      message: `صرفت ${formatCurrency(b.spent)} من حد ${formatCurrency(b.limit)}. حاول تهدّي الصرف في البند ده لباقي الشهر.`,
      tone: b.status === "exceeded" ? "urgent" : "warning",
      ctaLabel: "اسأل عتيقو عن الحل",
      ctaAction: "open_bot",
    });
  }

  // 4. Monthly Direction ("طالع ولا نازل؟")
  const monthSummary = computeWorkspaceSummary(data.transactions, "all", "month", now);
  if (monthSummary.txCount > 0) {
    const topCategory = data.charts.byCategory[0];
    if (monthSummary.net < 0) {
      tips.push({
        id: "trend-down",
        badge: "تحليل الاتجاه: نازل ↓",
        title: `المصاريف أعلى من الدخل بـ ${formatCurrency(Math.abs(monthSummary.net))}`,
        message: topCategory
          ? `أكبر بند سحب فلوس الشهر ده هو «${topCategory.name}» (${formatCurrency(topCategory.amount)} — ${Math.round(topCategory.percent)}%). راجع التقارير أو اطلب من عتيقو خطة توفير.`
          : "المصروفات الشهر ده أعلى من الإيرادات. راجع بنود الصرف وخلي عينك على التدفق اليومي.",
        tone: "warning",
        ctaLabel: "شوف التقرير",
        ctaAction: "open_reports",
      });
    } else if (monthSummary.net > 0) {
      tips.push({
        id: "trend-up",
        badge: "تحليل الاتجاه: طالع ↑",
        title: `ممتاز! صافي الشهر موجب ${formatCurrency(monthSummary.net)}`,
        message:
          "أداءك الشهر ده طالع فوق! فكّر تخصّص جزء من الفائض لزيادة رأس المال أو سداد أي دين أو صدقة جارية.",
        tone: "positive",
        ctaLabel: "استشير عتيقو",
        ctaAction: "open_bot",
      });
    }
  }

  // 5. Debts Follow-up
  if (data.debtOverview.totalReceivable > 0 || data.debtOverview.totalPayable > 0) {
    const topDebtor = data.debtOverview.byCounterparty.find((c) => c.receivableRemaining > 0);
    tips.push({
      id: "debts-followup",
      badge: "متابعة الديون",
      title: `ليك بره ${formatCurrency(data.debtOverview.totalReceivable)} · عليك ${formatCurrency(data.debtOverview.totalPayable)}`,
      message: topDebtor
        ? `أكبر مبلغ مستحق ليك عند «${topDebtor.counterparty.name}» (${formatCurrency(topDebtor.receivableRemaining)}). المتابعة المستمرة بتحمي رأس مالك.`
        : "راجع دفتر الديون والآجل بانتظام عشان متفوتش أي تحصيل أو سداد لموزّع.",
      tone: "advice",
      ctaLabel: "دفتر الديون",
      ctaAction: "open_ledger",
    });
  }

  // 6. Sadaqah / Zakah Gentle Reminder
  const hasCharityThisMonth = data.transactions.some(
    (t) =>
      t.type === "expense" &&
      t.occurredAt.startsWith(todayISO.slice(0, 7)) &&
      (t.categoryId === "cat-tree-sadaqah" ||
        t.categoryId === "cat-tree-zakah" ||
        /صدقة|صدقه|زكاة|زكاه/.test(`${t.categoryName ?? ""} ${t.note}`))
  );
  if (!hasCharityThisMonth) {
    tips.push({
      id: "charity-reminder",
      badge: "تذكير البركة",
      title: "ما نقص مالٌ من صدقة",
      message:
        "لسه مسجلتش بند صدقة أو زكاة الشهر ده. تقدر تخصص مبلغ بسيط وتسجله مباشرة تحت فرع صدقة أو زكاة في الشجرة.",
      tone: "positive",
      ctaLabel: "سجّل صدقة",
      ctaAction: "add_expense",
    });
  }

  return tips;
}
