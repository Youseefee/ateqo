import type {
  AIChatDailySummary,
  AIChatSnapshot,
  AIChatSnapshotTransaction,
} from "@shared/types";
import {
  computeWorkspaceSummary,
  toLocalDateISO,
} from "@/db/calculations";
import type { AteqoDataBundle } from "@/hooks/useAteqoData";

const DAY_LABEL_FORMATTER = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

function formatDayLabel(dateISO: string): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  if (!y || !m || !d) return dateISO;
  return DAY_LABEL_FORMATTER.format(new Date(y, m - 1, d));
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type ChatSnapshotSource = Pick<
  AteqoDataBundle,
  | "workspaces"
  | "wallets"
  | "walletBalances"
  | "categories"
  | "transactions"
  | "debts"
  | "budgetProgress"
  | "recurringStatuses"
  | "activeWorkspaceId"
  | "debtOverview"
  | "totalWalletsBalance"
>;

export function buildAIChatSnapshot(
  data: ChatSnapshotSource,
  now: Date = new Date()
): AIChatSnapshot {
  const {
    workspaces,
    wallets,
    walletBalances,
    categories,
    transactions,
    debts,
    budgetProgress,
    recurringStatuses,
    activeWorkspaceId,
    debtOverview,
    totalWalletsBalance,
  } = data;

  const workspaceMap = new Map(workspaces.map((w) => [w.id, w]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);

  const todaySummary = computeWorkspaceSummary(transactions, activeWorkspaceId, "today", now);
  const weekSummary = computeWorkspaceSummary(transactions, activeWorkspaceId, "week", now);
  const monthSummary = computeWorkspaceSummary(transactions, activeWorkspaceId, "month", now);

  // Build dailySummaries for active days in the last 45 days
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - 44);
  const cutoffISO = toLocalDateISO(cutoff);

  const dailyBuckets = new Map<
    string,
    { income: number; expense: number; txCount: number; highlights: string[] }
  >();

  for (const tx of transactions) {
    if (activeWorkspaceId !== "all" && tx.workspaceId !== activeWorkspaceId) {
      continue;
    }
    const localDate = toLocalDateISO(new Date(tx.occurredAt));
    if (localDate < cutoffISO) continue;

    let bucket = dailyBuckets.get(localDate);
    if (!bucket) {
      bucket = { income: 0, expense: 0, txCount: 0, highlights: [] };
      dailyBuckets.set(localDate, bucket);
    }

    bucket.txCount += 1;
    const amount = Number(tx.amount) || 0;
    if (tx.type === "income" || tx.type === "debt_settlement_in") {
      bucket.income += amount;
    } else if (tx.type === "expense" || tx.type === "debt_settlement_out") {
      bucket.expense += amount;
    }

    if (bucket.highlights.length < 3) {
      const label = tx.note || tx.categoryName || tx.counterpartyName || "معاملة";
      bucket.highlights.push(`${label} (${roundMoney(amount)} ج.م)`);
    }
  }

  const dailySummaries: AIChatDailySummary[] = Array.from(dailyBuckets.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, agg]) => {
      const income = roundMoney(agg.income);
      const expense = roundMoney(agg.expense);
      return {
        date,
        dayLabel: formatDayLabel(date),
        income,
        expense,
        net: roundMoney(income - expense),
        txCount: agg.txCount,
        highlights: agg.highlights,
      };
    });

  // Up to 150 most recent transactions
  const scopedTxs =
    activeWorkspaceId === "all"
      ? transactions
      : transactions.filter((t) => t.workspaceId === activeWorkspaceId);

  const recentTransactions: AIChatSnapshotTransaction[] = scopedTxs
    .slice(0, 150)
    .map((tx) => ({
      id: tx.id,
      type: tx.type,
      amount: tx.amount,
      workspaceId: tx.workspaceId,
      workspaceName: workspaceMap.get(tx.workspaceId)?.name ?? "غير محدد",
      walletId: tx.walletId,
      walletName: walletMap.get(tx.walletId)?.name ?? "غير محدد",
      toWalletName: tx.toWalletId ? walletMap.get(tx.toWalletId)?.name : undefined,
      categoryName: tx.categoryName,
      counterpartyName: tx.counterpartyName,
      note: tx.note,
      occurredAt: tx.occurredAt,
      localDate: toLocalDateISO(new Date(tx.occurredAt)),
    }));

  const scopedDebts =
    activeWorkspaceId === "all"
      ? debts
      : debts.filter((d) => d.workspaceId === activeWorkspaceId);

  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  return {
    clientNowISO: now.toISOString(),
    localToday: toLocalDateISO(now),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Cairo",
    activeWorkspaceId,
    activeWorkspaceName: activeWorkspace?.name ?? "الكل",
    workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug })),
    wallets: walletBalances.map(({ wallet, balance }) => ({
      id: wallet.id,
      name: wallet.name,
      type: wallet.type,
      balance,
    })),
    categories: categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
    totals: {
      todayIncome: todaySummary.totalIncome,
      todayExpense: todaySummary.totalExpense,
      weekIncome: weekSummary.totalIncome,
      weekExpense: weekSummary.totalExpense,
      monthIncome: monthSummary.totalIncome,
      monthExpense: monthSummary.totalExpense,
      totalWalletsBalance,
      totalReceivable: debtOverview.totalReceivable,
      totalPayable: debtOverview.totalPayable,
    },
    dailySummaries,
    recentTransactions,
    debts: scopedDebts.map((d) => ({
      id: d.id,
      counterpartyName: d.counterpartyName,
      direction: d.direction,
      totalAmount: d.totalAmount,
      paidAmount: d.paidAmount,
      remainingAmount: d.remainingAmount,
      workspaceName: workspaceMap.get(d.workspaceId)?.name ?? "غير محدد",
      description: d.description,
      status: d.status,
    })),
    budgets: budgetProgress.map((bp) => ({
      id: bp.budget.id,
      month: bp.budget.month,
      workspaceName:
        bp.budget.workspaceId === "all"
          ? "الكل"
          : workspaceMap.get(bp.budget.workspaceId)?.name ?? "غير محدد",
      categoryName: bp.budget.categoryId
        ? categoryMap.get(bp.budget.categoryId)?.name
        : undefined,
      limitAmount: bp.limit,
      spent: bp.spent,
      remaining: bp.remaining,
      status: bp.status,
    })),
    recurringItems: recurringStatuses.map(({ item }) => ({
      id: item.id,
      title: item.title,
      type: item.type,
      amount: item.amount,
      nextDueDate: item.nextDueDate,
      workspaceName: workspaceMap.get(item.workspaceId)?.name ?? "غير محدد",
      isActive: item.isActive,
    })),
  };
}
