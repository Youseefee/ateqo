import type {
  AIChatOperation,
  AIChatResponse,
  AIChatSnapshot,
  AIChatSummaryCard,
  AIParseContextPayload,
} from "../../shared/types.js";
import {
  extractEgyptianAmount,
  normalizeArabicDigits,
  parseEgyptianArabicFallback,
} from "./fallbackParser.js";

function shiftLocalDate(ymd: string, deltaDays: number): string {
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  return d.toISOString().slice(0, 10);
}

function buildContextFromSnapshot(snapshot: AIChatSnapshot): AIParseContextPayload {
  return {
    activeWorkspaceId: snapshot.activeWorkspaceId,
    activeWorkspaceName: snapshot.activeWorkspaceName,
    workspaces: snapshot.workspaces,
    wallets: snapshot.wallets.map((w) => ({ id: w.id, name: w.name, type: w.type })),
    categories: snapshot.categories,
    clientNowISO: snapshot.clientNowISO,
    timezone: snapshot.timezone,
  };
}

function findMentionedWorkspace(
  normalizedMsg: string,
  snapshot: AIChatSnapshot
): { id: string; name: string; slug: string } | undefined {
  for (const ws of snapshot.workspaces) {
    if (ws.name && normalizedMsg.includes(ws.name)) {
      return ws;
    }
  }
  if (/المحل|محل/.test(normalizedMsg)) {
    return snapshot.workspaces.find((w) => w.slug === "shop");
  }
  if (/العيلة|البيت|الأسرة/.test(normalizedMsg)) {
    return snapshot.workspaces.find((w) => w.slug === "family");
  }
  if (/شخصي|لنفسي/.test(normalizedMsg)) {
    return snapshot.workspaces.find((w) => w.slug === "personal");
  }
  return undefined;
}

function computeSummaryFromTransactions(
  snapshot: AIChatSnapshot,
  filterDate: string | null,
  minDate: string | null,
  workspaceId?: string
): { income: number; expense: number; net: number; highlights: string[]; count: number } {
  let income = 0;
  let expense = 0;
  const highlights: string[] = [];
  let count = 0;

  for (const tx of snapshot.recentTransactions) {
    if (workspaceId && tx.workspaceId !== workspaceId) continue;
    if (filterDate && tx.localDate !== filterDate) continue;
    if (minDate && tx.localDate < minDate) continue;

    count++;
    if (tx.type === "income" || tx.type === "debt_settlement_in") {
      income += tx.amount;
    } else if (
      tx.type === "expense" ||
      tx.type === "debt_settlement_out"
    ) {
      expense += tx.amount;
    }
    if (highlights.length < 4 && tx.note) {
      highlights.push(`${tx.note} (${tx.amount} ج.م)`);
    }
  }

  return { income, expense, net: income - expense, highlights, count };
}

/**
 * Deterministic Egyptian Arabic chatbot fallback when Gemini is unavailable or unconfigured.
 */
export function chatFallback(
  message: string,
  snapshot: AIChatSnapshot,
  modelLabel = "fallback-rules"
): AIChatResponse {
  const normalized = normalizeArabicDigits(message).trim();

  // 1. Delete requests -> always requiresConfirmation: true
  if (/(?:احذف|امسح|شيل|الغي|إلغاء)\s+/.test(normalized)) {
    // Delete debt?
    if (/دين|مديونية|آجل/.test(normalized)) {
      const matchedDebt = snapshot.debts.find(
        (d) =>
          normalized.includes(d.counterpartyName) ||
          (d.description && normalized.includes(d.description))
      );
      if (matchedDebt) {
        return {
          ok: true,
          mode: "fallback",
          model: modelLabel,
          reply: `لقيت دين ${matchedDebt.counterpartyName} بـ ${matchedDebt.remainingAmount} ج.م. أكد الحذف لو متأكد.`,
          operations: [
            {
              kind: "delete_debt",
              debtId: matchedDebt.id,
              reason: `طلب حذف دين ${matchedDebt.counterpartyName}`,
            },
          ],
          requiresConfirmation: true,
        };
      }
    }

    // Delete latest transaction
    if (/آخر\s*معامل[ةه]|اخر\s*معامل[ةه]|آخر\s*حاج[ةه]|اخر\s*حاج[ةه]|اللي\s*فاتت/.test(normalized)) {
      const latest = snapshot.recentTransactions[0];
      if (!latest) {
        return {
          ok: true,
          mode: "fallback",
          model: modelLabel,
          reply: "مفيش معاملات مسجلة حالياً عشان أحذفها.",
          operations: [],
          requiresConfirmation: false,
        };
      }
      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply: `دي آخر معاملة: "${latest.note || latest.categoryName || "معاملة"}" بـ ${latest.amount} ج.م (${latest.localDate}). أكد الحذف لو متأكد.`,
        operations: [
          {
            kind: "delete_transactions",
            targetIds: [latest.id],
            reason: "حذف آخر معاملة",
          },
        ],
        requiresConfirmation: true,
      };
    }

    // Search matching transaction by date/amount/keyword
    const targetAmount = extractEgyptianAmount(normalized);
    const yesterday = shiftLocalDate(snapshot.localToday, -1);
    const wantYesterday = /امبارح|إمبارح/.test(normalized);
    const wantToday = /النهارده|اليوم/.test(normalized);

    const candidates = snapshot.recentTransactions.filter((tx) => {
      if (wantYesterday && tx.localDate !== yesterday) return false;
      if (wantToday && tx.localDate !== snapshot.localToday) return false;
      if (targetAmount && tx.amount === targetAmount) return true;
      const keywords = [tx.note, tx.categoryName, tx.counterpartyName].filter(Boolean) as string[];
      return keywords.some((kw) => kw.split(/\s+/).some((w) => w.length >= 3 && normalized.includes(w)));
    });

    if (candidates.length > 0) {
      const chosen = candidates.slice(0, 3);
      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply: `لقيت ${chosen.length === 1 ? "معاملة مطابقة" : `${chosen.length} معاملات مطابقة`}. راجعهم وأكد الحذف.`,
        operations: [
          {
            kind: "delete_transactions",
            targetIds: chosen.map((t) => t.id),
            reason: "حذف المعاملة المطابقة لطلبك",
          },
        ],
        requiresConfirmation: true,
      };
    }

    return {
      ok: true,
      mode: "fallback",
      model: modelLabel,
      reply: "ملقيتش معاملة مطابقة للوصف ده في السجل الأخير. جرب تقول \"احذف آخر معاملة\" أو حدد المبلغ.",
      operations: [],
      requiresConfirmation: false,
    };
  }

  // 1.5. Budget / Spending limit requests (ليميت، حد صرف، ميزانية، سقف) -> NEVER add_transactions!
  if (/(?:ليميت|ليمت|ميزاني[ةه]|سقف|حد\s*(?:صرف|أقصى|اقصى|شهري)|limit|budget)/i.test(normalized)) {
    const limitAmount = extractEgyptianAmount(normalized);
    if (limitAmount && limitAmount > 0) {
      const ws = findMentionedWorkspace(normalized, snapshot);
      const wsSlug =
        ws?.slug ||
        (snapshot.activeWorkspaceId !== "all"
          ? snapshot.workspaces.find((w) => w.id === snapshot.activeWorkspaceId)?.slug || "personal"
          : "personal");
      const wsName =
        ws?.name ||
        snapshot.workspaces.find((w) => w.slug === wsSlug)?.name ||
        "الشخصي";

      const matchedCat = snapshot.categories.find(
        (c) => c.name && normalized.includes(c.name)
      );

      const ops: AIChatOperation[] = [
        {
          kind: "add_budget",
          workspaceHint: wsSlug,
          ...(matchedCat ? { categoryName: matchedCat.name } : {}),
          limitAmount,
        },
      ];

      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply: matchedCat
          ? `تمام، حطيتلك ليميت شهري لتصنيف "${matchedCat.name}" في ${wsName} بـ ${limitAmount} ج.م.`
          : `تمام، حطيتلك ليميت مصروفات شهري لمساحة ${wsName} بـ ${limitAmount} ج.م.`,
        operations: ops,
        requiresConfirmation: false,
      };
    }

    return {
      ok: true,
      mode: "fallback",
      model: modelLabel,
      reply: "حددلي المبلغ المطلوب للميزانية أو الليميت (مثلاً: ليميت العيلة 10000 جنيه في الشهر).",
      operations: [],
      requiresConfirmation: false,
    };
  }

  // 2. Debt queries
  if (/(?:ديون|الديون|عليه\s*فلوس|عليهم\s*فلوس|ليا\s*عند|ليّ\s*عند|عليا\s*كام|ليك\s*كام|مديونية)/.test(normalized)) {
    const openDebts = snapshot.debts.filter((d) => d.status !== "settled");
    const receivables = openDebts.filter((d) => d.direction === "receivable");
    const payables = openDebts.filter((d) => d.direction === "payable");

    const lines: string[] = [];
    if (receivables.length > 0) {
      const top = receivables
        .slice(0, 4)
        .map((d) => `${d.counterpartyName}: ${d.remainingAmount} ج.م`)
        .join("، ");
      lines.push(`ليك بره ${snapshot.totals.totalReceivable} ج.م (${top})`);
    } else {
      lines.push("مفيش فلوس ليك بره حالياً");
    }

    if (payables.length > 0) {
      const top = payables
        .slice(0, 4)
        .map((d) => `${d.counterpartyName}: ${d.remainingAmount} ج.م`)
        .join("، ");
      lines.push(`عليك لغيرك ${snapshot.totals.totalPayable} ج.م (${top})`);
    } else {
      lines.push("معليكش ديون لحد حالياً");
    }

    return {
      ok: true,
      mode: "fallback",
      model: modelLabel,
      reply: lines.join(" — ") + ".",
      operations: [],
      requiresConfirmation: false,
    };
  }

  // 3. Wallet balances query
  if (/(?:رصيد|المحافظ|معايا\s*كام|في\s*الدرج|في\s*البنك|في\s*فودافون|في\s*انستاباي)/.test(normalized) && !/(?:ضيف|سجل|دفعت|حولت|سحبت)/.test(normalized)) {
    const walletLines = snapshot.wallets
      .map((w) => `${w.name}: ${w.balance} ج.م`)
      .join(" | ");
    return {
      ok: true,
      mode: "fallback",
      model: modelLabel,
      reply: `إجمالي رصيد المحافظ ${snapshot.totals.totalWalletsBalance} ج.م (${walletLines}).`,
      operations: [],
      requiresConfirmation: false,
    };
  }

  // 4. Day / Period Summary queries
  if (/(?:ملخص|صرفت\s*كام|مصاريف|إيرادات|ايرادات|دخل|كسبت\s*كام|حساب\s*النهارده|حساب\s*امبارح|تقرير)/.test(normalized)) {
    const ws = findMentionedWorkspace(normalized, snapshot);
    const wsLabel = ws ? ` (${ws.name})` : "";

    const yesterday = shiftLocalDate(snapshot.localToday, -1);
    const twoDaysAgo = shiftLocalDate(snapshot.localToday, -2);

    if (/أول\s*(?:امبارح|إمبارح)/.test(normalized)) {
      const day = snapshot.dailySummaries.find((d) => d.date === twoDaysAgo);
      const stats = ws
        ? computeSummaryFromTransactions(snapshot, twoDaysAgo, null, ws.id)
        : day ?? { income: 0, expense: 0, net: 0, highlights: [], count: 0 };

      const summaryCard: AIChatSummaryCard = {
        title: `ملخص أول امبارح${wsLabel}`,
        periodLabel: day?.dayLabel || twoDaysAgo,
        income: stats.income,
        expense: stats.expense,
        net: stats.net,
        highlights: stats.highlights,
      };
      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply: `أول امبارح${wsLabel}: مصروفات ${stats.expense} ج.م وإيرادات ${stats.income} ج.م (الصافي ${stats.net} ج.م).`,
        summaryCard,
        operations: [],
        requiresConfirmation: false,
      };
    }

    if (/امبارح|إمبارح/.test(normalized)) {
      const day = snapshot.dailySummaries.find((d) => d.date === yesterday);
      const stats = ws
        ? computeSummaryFromTransactions(snapshot, yesterday, null, ws.id)
        : day ?? { income: 0, expense: 0, net: 0, highlights: [], count: 0 };

      const summaryCard: AIChatSummaryCard = {
        title: `ملخص امبارح${wsLabel}`,
        periodLabel: day?.dayLabel || yesterday,
        income: stats.income,
        expense: stats.expense,
        net: stats.net,
        highlights: stats.highlights,
      };
      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply: `امبارح${wsLabel}: مصروفات ${stats.expense} ج.م وإيرادات ${stats.income} ج.م (الصافي ${stats.net} ج.م).`,
        summaryCard,
        operations: [],
        requiresConfirmation: false,
      };
    }

    if (/الشهر|شهر/.test(normalized)) {
      const monthStart = `${snapshot.localToday.slice(0, 7)}-01`;
      const stats = ws
        ? computeSummaryFromTransactions(snapshot, null, monthStart, ws.id)
        : {
            income: snapshot.totals.monthIncome,
            expense: snapshot.totals.monthExpense,
            net: snapshot.totals.monthIncome - snapshot.totals.monthExpense,
            highlights: [],
          };
      const summaryCard: AIChatSummaryCard = {
        title: `ملخص الشهر${wsLabel}`,
        periodLabel: snapshot.localToday.slice(0, 7),
        income: stats.income,
        expense: stats.expense,
        net: stats.net,
        highlights: stats.highlights,
      };
      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply: `الشهر ده${wsLabel}: مصروفات ${stats.expense} ج.م وإيرادات ${stats.income} ج.م (الصافي ${stats.net} ج.م).`,
        summaryCard,
        operations: [],
        requiresConfirmation: false,
      };
    }

    if (/الأسبوع|الاسبوع|أسبوع|اسبوع/.test(normalized)) {
      const weekAgo = shiftLocalDate(snapshot.localToday, -6);
      const stats = ws
        ? computeSummaryFromTransactions(snapshot, null, weekAgo, ws.id)
        : {
            income: snapshot.totals.weekIncome,
            expense: snapshot.totals.weekExpense,
            net: snapshot.totals.weekIncome - snapshot.totals.weekExpense,
            highlights: [],
          };
      const summaryCard: AIChatSummaryCard = {
        title: `ملخص الأسبوع${wsLabel}`,
        periodLabel: "آخر 7 أيام",
        income: stats.income,
        expense: stats.expense,
        net: stats.net,
        highlights: stats.highlights,
      };
      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply: `الأسبوع ده${wsLabel}: مصروفات ${stats.expense} ج.م وإيرادات ${stats.income} ج.م (الصافي ${stats.net} ج.م).`,
        summaryCard,
        operations: [],
        requiresConfirmation: false,
      };
    }

    // Default: Today summary
    const todaySummary = snapshot.dailySummaries.find((d) => d.date === snapshot.localToday);
    const stats = ws
      ? computeSummaryFromTransactions(snapshot, snapshot.localToday, null, ws.id)
      : todaySummary ?? {
          income: snapshot.totals.todayIncome,
          expense: snapshot.totals.todayExpense,
          net: snapshot.totals.todayIncome - snapshot.totals.todayExpense,
          highlights: [],
        };

    const summaryCard: AIChatSummaryCard = {
      title: `ملخص النهارده${wsLabel}`,
      periodLabel: todaySummary?.dayLabel || snapshot.localToday,
      income: stats.income,
      expense: stats.expense,
      net: stats.net,
      highlights: stats.highlights,
    };
    return {
      ok: true,
      mode: "fallback",
      model: modelLabel,
      reply: `النهارده${wsLabel}: مصروفات ${stats.expense} ج.م وإيرادات ${stats.income} ج.م (الصافي ${stats.net} ج.م).`,
      summaryCard,
      operations: [],
      requiresConfirmation: false,
    };
  }

  // 5. Add transaction commands (require an explicit financial action verb so limit/config questions never become fake expenses)
  const hasAddIntent =
    /(?:ضيف|أضف|سجل|اكتب|دفعت|جبت|اشتريت|صرفت|بعت|قبضت|استلمت|حولت|سلفت|استلفت|خدت|أخدت|شحنت|ركبت)/.test(
      normalized
    );

  if (hasAddIntent) {
    const cleanedText = normalized.replace(/^(?:ضيف|أضف|سجل|اكتب)\s+/, "");
    const parsed = parseEgyptianArabicFallback(
      cleanedText,
      buildContextFromSnapshot(snapshot),
      modelLabel
    );
    const validDrafts = parsed.drafts.filter((d) => d.amount > 0);
    if (validDrafts.length > 0) {
      const ops: AIChatOperation[] = [{ kind: "add_transactions", drafts: validDrafts }];
      return {
        ok: true,
        mode: "fallback",
        model: modelLabel,
        reply:
          validDrafts.length === 1
            ? `تمام، ضفتلك "${validDrafts[0].note}" بـ ${validDrafts[0].amount} ج.م.`
            : `تمام، ضفتلك ${validDrafts.length} معاملات في السجل.`,
        operations: ops,
        requiresConfirmation: false,
      };
    }
  }

  // 6. Default helpful reply
  return {
    ok: true,
    mode: "fallback",
    model: modelLabel,
    reply:
      "أقدر أساعدك في ملخص النهارده أو امبارح، رصيد المحافظ، الديون، إضافة معاملة جديدة، أو حذف معاملة. قولي تحب تعمل إيه؟",
    operations: [],
    requiresConfirmation: false,
  };
}
