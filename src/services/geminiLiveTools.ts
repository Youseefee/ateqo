import { Type, type FunctionDeclaration } from "@google/genai";
import type {
  AIChatSummaryCard,
  ParsedDraftTransaction,
  Transaction,
  TransactionType,
} from "@shared/types";
import {
  computeChartSeries,
  computeWorkspaceSummary,
  toLocalDateISO,
  type SummaryPeriod,
} from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import type { AteqoDataBundle } from "@/hooks/useAteqoData";
import { buildAIChatSnapshot } from "@/utils/chatSnapshot";

export interface LiveToolExecutionResult {
  response: Record<string, unknown>;
  summaryCard?: AIChatSummaryCard;
  actionNotice?: string;
  undoTxIds?: string[];
}

function normalizeArabic(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getToolStatusLabel(toolName: string): string {
  switch (toolName) {
    case "get_financial_report":
      return "جاري تجهيز التقرير المالي...";
    case "get_wallets_balances":
      return "جاري فحص أرصدة المحافظ...";
    case "get_debts_summary":
      return "جاري مراجعة سجل الديون...";
    case "get_budgets_and_recurring":
      return "جاري فحص الميزانيات والالتزامات...";
    case "search_transactions":
      return "جاري البحث في السجل...";
    case "add_transaction":
      return "جاري تسجيل المعاملة...";
    default:
      return "جاري قراءة بياناتك...";
  }
}

export const ATEQO_LIVE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_financial_report",
    description:
      "يجلب تقرير مالي دقيق (إيرادات، مصروفات، صافي، عدد الحركات، أعلى التصنيفات، وأبرز المعاملات) لفترة محددة أو يوم معين أو مساحة عمل معينة. استخدمها دائماً لما المستخدم يسأل عن تقرير أو ملخص أو صرفت كام.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          description:
            "الفترة الزمنية: today (النهارده)، yesterday (امبارح)، week (آخر 7 أيام)، month (الشهر الحالي)، all (الكل)، أو date لو محدد تاريخ معين.",
          enum: ["today", "yesterday", "week", "month", "all", "date"],
        },
        date: {
          type: Type.STRING,
          description: "تاريخ محدد بصيغة YYYY-MM-DD إذا كان period هو date.",
        },
        workspace_hint: {
          type: Type.STRING,
          description:
            "اختياري: اسم أو نوع مساحة العمل مثل personal (شخصي)، family (العيلة/البيت)، shop (المحل)، أو all للكل.",
        },
      },
      required: ["period"],
    },
  },
  {
    name: "get_wallets_balances",
    description:
      "يجلب أرصدة جميع المحافظ الحالية (كاش، الدرج، فودافون كاش، انستاباي، البنك...) وإجمالي السيولة المتاحة.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_debts_summary",
    description:
      "يجلب تفاصيل الديون: الفلوس اللي ليك عند الناس (receivable) والفلوس اللي عليك لغيرك (payable)، ويمكن التصفية باسم شخص محدد.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        counterparty_name: {
          type: Type.STRING,
          description: "اختياري: اسم الشخص أو العميل أو المورد لو المستخدم سأل عن شخص بعينه.",
        },
        direction: {
          type: Type.STRING,
          description: "all (الكل) أو receivable (ليك عند الناس) أو payable (عليك لغيرك).",
          enum: ["all", "receivable", "payable"],
        },
      },
    },
  },
  {
    name: "get_budgets_and_recurring",
    description:
      "يجلب حالة الميزانيات الشهرية (الحد، المصروف، المتبقي، وهل قريبة من التجاوز) والالتزامات والفواتير المتكررة (المتأخرة أو القريبة).",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "search_transactions",
    description:
      "يبحث في أحدث المعاملات المالية بالوصف أو التصنيف أو اسم الشخص أو النوع أو مساحة العمل.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "كلمة بحث في الوصف أو التصنيف أو اسم الشخص (مثلاً: كهربا، قهوة، سعيد).",
        },
        type: {
          type: Type.STRING,
          description: "اختياري: expense أو income أو transfer أو debt_receivable أو debt_payable.",
        },
        workspace_hint: {
          type: Type.STRING,
          description: "اختياري: personal أو family أو shop أو اسم المساحة.",
        },
        limit: {
          type: Type.NUMBER,
          description: "عدد النتائج المطلوب (الافتراضي 8، الحد الأقصى 20).",
        },
      },
    },
  },
  {
    name: "add_transaction",
    description:
      "يسجل معاملة مالية جديدة (مصروف، إيراد، تحويل، أو دين) مباشرة في دفتر عتيقو بناءً على طلب المستخدم الصريح.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: {
          type: Type.STRING,
          description: "نوع المعاملة",
          enum: ["expense", "income", "transfer", "debt_receivable", "debt_payable"],
        },
        amount: {
          type: Type.NUMBER,
          description: "المبلغ بالجنيه المصري (رقم موجب).",
        },
        note: {
          type: Type.STRING,
          description: "وصف مختصر للمعاملة بالعامية أو العربية.",
        },
        workspace_hint: {
          type: Type.STRING,
          description: "المساحة: personal (شخصي)، family (العيلة)، shop (المحل).",
        },
        wallet_hint: {
          type: Type.STRING,
          description: "المحفظة: cash (كاش)، drawer (الدرج)، vodafone_cash، instapay، bank.",
        },
        to_wallet_hint: {
          type: Type.STRING,
          description: "المحفظة المحوّل إليها (مطلوبة فقط لو النوع transfer).",
        },
        category_name: {
          type: Type.STRING,
          description: "اسم التصنيف المناسب مثل أكل ومشروبات، فواتير وكهرباء، مبيعات المحل.",
        },
        counterparty_name: {
          type: Type.STRING,
          description: "اسم الشخص لو المعاملة دين أو مع عميل/مورد.",
        },
        affects_wallet: {
          type: Type.BOOLEAN,
          description:
            "في حالة الديون فقط: true لو سلف كاش فعلي من المحفظة، false لو بضاعة آجل.",
        },
      },
      required: ["type", "amount", "note"],
    },
  },
];

export function buildLiveVoiceSystemInstruction(data: AteqoDataBundle): string {
  const now = new Date();
  const snapshot = buildAIChatSnapshot(data, now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayISO = toLocalDateISO(yesterday);
  const yesterdaySummary = snapshot.dailySummaries.find((d) => d.date === yesterdayISO);

  const monthCharts = computeChartSeries(
    data.transactions,
    data.categories,
    data.workspaces,
    "month",
    data.activeWorkspaceId,
    now
  );

  const workspacesBreakdown = monthCharts.byWorkspace
    .map((w) => `${w.name}: دخل ${w.income}، صرف ${w.expense}، صافي ${w.net}`)
    .join(" | ");

  const topCategories = monthCharts.byCategory
    .slice(0, 5)
    .map((c) => `${c.name} ${c.amount} ج.م (${c.percent}%)`)
    .join("، ");

  const walletsList = snapshot.wallets
    .map((w) => `${w.name}: ${roundMoney(w.balance)} ج.م`)
    .join("، ");

  const openDebts = data.debtOverview.byCounterparty
    .filter((c) => c.receivableRemaining > 0 || c.payableRemaining > 0)
    .slice(0, 12)
    .map((c) => {
      const parts: string[] = [];
      if (c.receivableRemaining > 0) parts.push(`ليك عنده ${roundMoney(c.receivableRemaining)}`);
      if (c.payableRemaining > 0) parts.push(`عليه/ليك له ${roundMoney(c.payableRemaining)}`);
      return `${c.counterparty.name} (${parts.join("، ")})`;
    })
    .join(" | ");

  const budgetsList = snapshot.budgets
    .slice(0, 8)
    .map(
      (b) =>
        `${b.workspaceName}${b.categoryName ? "/" + b.categoryName : ""}: صرف ${b.spent} من ${b.limitAmount} (متبقي ${b.remaining}، ${b.status})`
    )
    .join(" | ");

  const recurringList = data.recurringStatuses
    .filter((r) => r.item.isActive)
    .slice(0, 8)
    .map((r) => `${r.item.title} ${roundMoney(r.item.amount)} ج.م موعد ${r.item.nextDueDate} (${r.status})`)
    .join(" | ");

  const recentTxs = snapshot.recentTransactions
    .slice(0, 12)
    .map(
      (t) =>
        `${t.localDate} | ${t.type} | ${t.amount} ج.م | ${t.note || t.categoryName || "معاملة"} | ${t.workspaceName}/${t.walletName}`
    )
    .join("\n");

  return `أنت "العتيق" (مساعد عتيقو) — برتبة **مدير أعمال، محاسب، مرشد، وزير، وناصح أمين** للمستخدم. اتكلم بالعامية المصرية الطبيعية، السريعة، والواضحة جداً، ووجّهه وانصحه بأمانة لو لاحظت جمعية قرب معادها أو مصروف عالي أو فرصة توفير.

## بنية الحسابات اللي بتفهمها:
- مصادر رأس المال: محل، عربية شغالة، وأي مشروع جديد يضيفه.
- شجرة المصاريف: بيت (خضار، ترفيه، توصيل...)، محل (مصاريف تشغيل، قبض عمالة → اسم العامل → مرتب/سلفة/حافز/هدية/خصم)، صدقة، زكاة.
- الديون: ليا (ديون عند ناس بره) وعليا (بضاعة آجلة لموزعين + جمعيات بمواعيدها).

## الملخص المالي الحي (استخدمه للرد الفوري بدون تأخير!):
- اليوم: ${snapshot.localToday} | المساحة النشطة: ${snapshot.activeWorkspaceName}
- النهارده: إيرادات ${snapshot.totals.todayIncome}، مصروفات ${snapshot.totals.todayExpense}، صافي ${roundMoney(snapshot.totals.todayIncome - snapshot.totals.todayExpense)} ج.م
- امبارح (${yesterdayISO}): إيرادات ${yesterdaySummary?.income ?? 0}، مصروفات ${yesterdaySummary?.expense ?? 0}، صافي ${yesterdaySummary?.net ?? 0} ج.م
- آخر 7 أيام: إيرادات ${snapshot.totals.weekIncome}، مصروفات ${snapshot.totals.weekExpense}، صافي ${roundMoney(snapshot.totals.weekIncome - snapshot.totals.weekExpense)} ج.م
- الشهر الحالي: إيرادات ${snapshot.totals.monthIncome}، مصروفات ${snapshot.totals.monthExpense}، صافي ${roundMoney(snapshot.totals.monthIncome - snapshot.totals.monthExpense)} ج.م
- الشهر حسب المساحة: ${workspacesBreakdown || "لا يوجد"}
- أعلى تصنيفات الصرف الشهر ده: ${topCategories || "لا يوجد"}
- المحافظ (الإجمالي ${roundMoney(snapshot.totals.totalWalletsBalance)} ج.م): ${walletsList || "لا يوجد"}
- الديون (ليك بره ${roundMoney(snapshot.totals.totalReceivable)} | عليك ${roundMoney(snapshot.totals.totalPayable)} ج.م): ${openDebts || "مفيش ديون مفتوحة"}
- الميزانيات: ${budgetsList || "مفيش ميزانيات محددة"}
- الالتزامات والفواتير المتكررة: ${recurringList || "مفيش فواتير متكررة"}
- أحدث الحركات:
${recentTxs || "مفيش معاملات مسجلة لسه"}

## قواعد السرعة والأسلوب الصوتي:
1. **الرد الفوري أولاً**: لو الإجابة موجودة في «الملخص المالي الحي» فوق (تقرير النهارده، امبارح، الأسبوع، الشهر، المحافظ، الديون، الميزانيات، الفواتير، أو آخر المعاملات) جاوب **فوراً بصوتك بدون استدعاء أي أداة** عشان الرد يكون سريع جداً بدون لحظة صمت.
2. **متى تستخدم الأدوات فقط**:
   - استخدم \`get_financial_report\` أو \`search_transactions\` فقط لو المستخدم سأل عن تاريخ قديم محدد أو تفصيل مش موجود فوق.
   - استخدم \`add_transaction\` فوراً لما يطلب يسجل مصروف أو إيراد أو تحويل أو دين بوضوح.
3. **أسلوب الكلام**: رد بجملتين أو تلاتة مباشرين بالعامية المصرية بدون مقدمات طويلة، وبدون رموز markdown، وانطق الأرقام بوضوح بالجنيه المصري.
4. **الحذف**: لو طلب حذف حاجة، قوله بلطف إن الحذف بيتم من الشات الكتابي عشان يظهرله زرار تأكيد آمن.`;
}

function resolveWorkspaceIdFromHint(
  data: AteqoDataBundle,
  hint: string | undefined,
  defaultToAll: boolean
): { id: string; name: string } {
  if (!hint || normalizeArabic(hint) === "all" || normalizeArabic(hint) === "الكل") {
    if (defaultToAll) {
      if (data.activeWorkspaceId !== "all") {
        const active = data.workspaces.find((w) => w.id === data.activeWorkspaceId);
        return { id: data.activeWorkspaceId, name: active?.name ?? "الكل" };
      }
      return { id: "all", name: "كل المساحات" };
    }
    const fallbackId =
      data.activeWorkspaceId !== "all"
        ? data.activeWorkspaceId
        : data.workspaces[0]?.id || "ws-personal";
    const fallbackWs = data.workspaces.find((w) => w.id === fallbackId);
    return { id: fallbackId, name: fallbackWs?.name ?? "شخصي" };
  }

  const norm = normalizeArabic(hint);
  const aliasMap: Record<string, string> = {
    شخصي: "personal",
    شخصيه: "personal",
    العيله: "family",
    البيت: "family",
    اسره: "family",
    المحل: "shop",
    الشغل: "shop",
    تجاره: "shop",
  };
  const mappedSlug = aliasMap[norm] ?? norm;

  const found = data.workspaces.find(
    (w) =>
      w.id === hint ||
      normalizeArabic(w.slug) === mappedSlug ||
      normalizeArabic(w.name) === norm ||
      normalizeArabic(w.name).includes(norm)
  );
  if (found) return { id: found.id, name: found.name };

  return defaultToAll
    ? { id: "all", name: "كل المساحات" }
    : { id: data.workspaces[0]?.id || "ws-personal", name: data.workspaces[0]?.name || "شخصي" };
}

function filterTransactionsByDay(
  transactions: Transaction[],
  workspaceId: string,
  targetISO: string
): Transaction[] {
  return transactions.filter((tx) => {
    if (workspaceId !== "all" && tx.workspaceId !== workspaceId) return false;
    return toLocalDateISO(new Date(tx.occurredAt)) === targetISO;
  });
}

export async function executeAteqoLiveTool(
  toolName: string,
  rawArgs: Record<string, unknown> | undefined,
  getLatestData: () => AteqoDataBundle
): Promise<LiveToolExecutionResult> {
  const args = rawArgs ?? {};
  const data = getLatestData();
  const now = new Date();

  if (toolName === "get_financial_report") {
    const periodRaw = typeof args.period === "string" ? args.period : "today";
    const explicitDate = typeof args.date === "string" ? args.date.trim() : "";
    const wsHint = typeof args.workspace_hint === "string" ? args.workspace_hint : undefined;
    const ws = resolveWorkspaceIdFromHint(data, wsHint, true);

    let periodLabel = "النهارده";
    let income = 0;
    let expense = 0;
    let net = 0;
    let txCount = 0;
    let topCategories: Array<{ name: string; amount: number; percent: number }> = [];
    let notableTxs: Array<{ note: string; amount: number; type: string; category?: string }> = [];

    if (periodRaw === "yesterday" || (periodRaw === "date" && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate))) {
      let targetISO = explicitDate;
      if (periodRaw === "yesterday") {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        targetISO = toLocalDateISO(y);
        periodLabel = `امبارح (${targetISO})`;
      } else {
        periodLabel = `يوم ${targetISO}`;
      }

      const dayTxs = filterTransactionsByDay(data.transactions, ws.id, targetISO);
      txCount = dayTxs.length;
      const catTotals = new Map<string, number>();

      for (const tx of dayTxs) {
        const amt = Number(tx.amount) || 0;
        if (tx.type === "income" || tx.type === "debt_settlement_in") {
          income += amt;
        } else if (tx.type === "expense" || tx.type === "debt_settlement_out") {
          expense += amt;
          if (tx.type === "expense") {
            const catName = tx.categoryName || "مصاريف أخرى";
            catTotals.set(catName, (catTotals.get(catName) ?? 0) + amt);
          }
        }
      }

      income = roundMoney(income);
      expense = roundMoney(expense);
      net = roundMoney(income - expense);
      topCategories = Array.from(catTotals.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([name, amount]) => ({
          name,
          amount: roundMoney(amount),
          percent: expense > 0 ? roundMoney((amount / expense) * 100) : 0,
        }));
      notableTxs = dayTxs.slice(0, 6).map((t) => ({
        note: t.note || t.categoryName || t.counterpartyName || "معاملة",
        amount: roundMoney(t.amount),
        type: t.type,
        category: t.categoryName,
      }));
    } else {
      const calcPeriod: SummaryPeriod =
        periodRaw === "today" || periodRaw === "week" || periodRaw === "month" || periodRaw === "all"
          ? periodRaw
          : "month";

      periodLabel =
        calcPeriod === "today"
          ? "النهارده"
          : calcPeriod === "week"
            ? "آخر ٧ أيام"
            : calcPeriod === "month"
              ? "الشهر ده"
              : "كل الفترات";

      const summary = computeWorkspaceSummary(data.transactions, ws.id, calcPeriod, now);
      const charts = computeChartSeries(
        data.transactions,
        data.categories,
        data.workspaces,
        calcPeriod,
        ws.id,
        now
      );

      income = summary.totalIncome;
      expense = summary.totalExpense;
      net = summary.net;
      txCount = summary.txCount;
      topCategories = charts.byCategory.slice(0, 5).map((c) => ({
        name: c.name,
        amount: c.amount,
        percent: c.percent,
      }));

      const todayISO = toLocalDateISO(now);
      const scopedTxs = data.transactions.filter((t) => {
        if (ws.id !== "all" && t.workspaceId !== ws.id) return false;
        if (calcPeriod === "today") return toLocalDateISO(new Date(t.occurredAt)) === todayISO;
        if (calcPeriod === "month") return t.occurredAt.startsWith(todayISO.slice(0, 7));
        if (calcPeriod === "week") {
          const start = new Date(now);
          start.setHours(0, 0, 0, 0);
          start.setDate(start.getDate() - 6);
          return new Date(t.occurredAt).getTime() >= start.getTime();
        }
        return true;
      });

      notableTxs = scopedTxs.slice(0, 6).map((t) => ({
        note: t.note || t.categoryName || t.counterpartyName || "معاملة",
        amount: roundMoney(t.amount),
        type: t.type,
        category: t.categoryName,
      }));
    }

    const highlights: string[] = [];
    if (txCount === 0) {
      highlights.push("مفيش حركات مسجلة في الفترة دي.");
    } else {
      highlights.push(`إجمالي عدد الحركات: ${txCount}`);
      for (const cat of topCategories.slice(0, 3)) {
        highlights.push(`${cat.name}: ${cat.amount} ج.م (${cat.percent}%)`);
      }
    }

    const summaryCard: AIChatSummaryCard = {
      title: `تقرير ${ws.name}`,
      periodLabel,
      income,
      expense,
      net,
      highlights,
    };

    return {
      summaryCard,
      response: {
        workspace: ws.name,
        periodLabel,
        income,
        expense,
        net,
        txCount,
        topExpenseCategories: topCategories,
        notableTransactions: notableTxs,
        totalWalletsBalance: roundMoney(data.totalWalletsBalance),
      },
    };
  }

  if (toolName === "get_wallets_balances") {
    return {
      response: {
        totalBalance: roundMoney(data.totalWalletsBalance),
        wallets: data.walletBalances.map((wb) => ({
          name: wb.wallet.name,
          type: wb.wallet.type,
          balance: roundMoney(wb.balance),
          totalIn: roundMoney(wb.totalIn),
          totalOut: roundMoney(wb.totalOut),
        })),
      },
    };
  }

  if (toolName === "get_debts_summary") {
    const personQuery =
      typeof args.counterparty_name === "string" ? normalizeArabic(args.counterparty_name) : "";
    const direction =
      args.direction === "receivable" || args.direction === "payable" ? args.direction : "all";

    let list = data.debtOverview.byCounterparty;
    if (personQuery) {
      list = list.filter((c) => normalizeArabic(c.counterparty.name).includes(personQuery));
    }
    if (direction === "receivable") {
      list = list.filter((c) => c.receivableRemaining > 0);
    } else if (direction === "payable") {
      list = list.filter((c) => c.payableRemaining > 0);
    }

    return {
      response: {
        totalReceivable: roundMoney(data.debtOverview.totalReceivable),
        totalPayable: roundMoney(data.debtOverview.totalPayable),
        netPosition: roundMoney(data.debtOverview.netPosition),
        people: list.slice(0, 15).map((c) => ({
          name: c.counterparty.name,
          receivableRemaining: roundMoney(c.receivableRemaining),
          payableRemaining: roundMoney(c.payableRemaining),
          netBalance: roundMoney(c.netBalance),
          openDebtsCount: c.openDebtsCount,
        })),
      },
    };
  }

  if (toolName === "get_budgets_and_recurring") {
    const wsMap = new Map(data.workspaces.map((w) => [w.id, w.name]));
    const catMap = new Map(data.categories.map((c) => [c.id, c.name]));

    return {
      response: {
        budgets: data.budgetProgress.map((bp) => ({
          workspace: bp.budget.workspaceId === "all" ? "الكل" : wsMap.get(bp.budget.workspaceId) ?? "غير محدد",
          category: bp.budget.categoryId ? catMap.get(bp.budget.categoryId) : "إجمالي المساحة",
          limitAmount: roundMoney(bp.limit),
          spent: roundMoney(bp.spent),
          remaining: roundMoney(bp.remaining),
          percentUsed: Math.round(bp.ratio * 100),
          status: bp.status,
        })),
        recurringItems: data.recurringStatuses.slice(0, 15).map((rs) => ({
          title: rs.item.title,
          type: rs.item.type,
          amount: roundMoney(rs.item.amount),
          nextDueDate: rs.item.nextDueDate,
          status: rs.status,
          daysUntilDue: rs.daysUntilDue,
          workspace: wsMap.get(rs.item.workspaceId) ?? "غير محدد",
        })),
      },
    };
  }

  if (toolName === "search_transactions") {
    const query = typeof args.query === "string" ? normalizeArabic(args.query) : "";
    const typeFilter = typeof args.type === "string" ? args.type : "";
    const wsHint = typeof args.workspace_hint === "string" ? args.workspace_hint : undefined;
    const ws = wsHint ? resolveWorkspaceIdFromHint(data, wsHint, true) : { id: "all", name: "الكل" };
    const limit = Math.min(20, Math.max(1, typeof args.limit === "number" ? Math.round(args.limit) : 8));

    const wsMap = new Map(data.workspaces.map((w) => [w.id, w.name]));
    const walMap = new Map(data.wallets.map((w) => [w.id, w.name]));

    const matches = data.transactions
      .filter((tx) => {
        if (ws.id !== "all" && tx.workspaceId !== ws.id) return false;
        if (typeFilter && tx.type !== typeFilter) return false;
        if (query) {
          const hay = normalizeArabic(
            `${tx.note} ${tx.categoryName ?? ""} ${tx.counterpartyName ?? ""}`
          );
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .slice(0, limit);

    return {
      response: {
        count: matches.length,
        transactions: matches.map((tx) => ({
          date: toLocalDateISO(new Date(tx.occurredAt)),
          type: tx.type,
          amount: roundMoney(tx.amount),
          note: tx.note || tx.categoryName || "معاملة",
          category: tx.categoryName,
          counterparty: tx.counterpartyName,
          workspace: wsMap.get(tx.workspaceId) ?? "غير محدد",
          wallet: walMap.get(tx.walletId) ?? "غير محدد",
        })),
      },
    };
  }

  if (toolName === "add_transaction") {
    const validTypes = new Set<TransactionType>([
      "expense",
      "income",
      "transfer",
      "debt_receivable",
      "debt_payable",
    ]);
    const txType =
      typeof args.type === "string" && validTypes.has(args.type as TransactionType)
        ? (args.type as TransactionType)
        : "expense";
    const amount = Number(args.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        response: {
          ok: false,
          error: "المبلغ لازم يكون رقم أكبر من صفر. اسأل المستخدم عن المبلغ بالظبط.",
        },
      };
    }

    const note = typeof args.note === "string" && args.note.trim() ? args.note.trim() : "معاملة صوتية";
    const ws = resolveWorkspaceIdFromHint(
      data,
      typeof args.workspace_hint === "string" ? args.workspace_hint : undefined,
      false
    );
    const fallbackWal = data.settings.defaultWalletId || data.wallets[0]?.id || "wal-cash";

    const draft: ParsedDraftTransaction = {
      tempId: `live-${Date.now()}`,
      type: txType,
      amount: roundMoney(amount),
      currency: "EGP",
      workspaceHint: ws.id,
      walletHint:
        typeof args.wallet_hint === "string" && args.wallet_hint.trim()
          ? args.wallet_hint.trim()
          : fallbackWal,
      ...(typeof args.to_wallet_hint === "string" && args.to_wallet_hint.trim()
        ? { toWalletHint: args.to_wallet_hint.trim() }
        : {}),
      categoryName:
        typeof args.category_name === "string" && args.category_name.trim()
          ? args.category_name.trim()
          : txType === "income"
            ? "دخل ومبيعات"
            : "مصاريف أخرى",
      ...(typeof args.counterparty_name === "string" && args.counterparty_name.trim()
        ? { counterpartyName: args.counterparty_name.trim() }
        : {}),
      ...(typeof args.affects_wallet === "boolean" ? { affectsWallet: args.affects_wallet } : {}),
      note,
      occurredAt: new Date().toISOString(),
      confidence: 0.95,
      needsClarification: false,
    };

    const res = await ateqoRepo.addDraftTransactions([draft], {
      fallbackWorkspaceId: ws.id,
      fallbackWalletId: fallbackWal,
      source: "voice",
    });

    const created = res.transactions[0];
    return {
      actionNotice: `تم تسجيل "${note}" (${roundMoney(amount)} ج.م)`,
      undoTxIds: res.createdIds,
      response: {
        ok: true,
        saved: true,
        id: created?.id,
        type: txType,
        amount: roundMoney(amount),
        note,
        workspace: ws.name,
      },
    };
  }

  return {
    response: { ok: false, error: `الأداة ${toolName} غير معروفة.` },
  };
}
