import type {
  Budget,
  Category,
  Counterparty,
  DebtRecord,
  DebtSettlement,
  RecurringItem,
  Transaction,
  Wallet,
  Workspace,
} from "@shared/types";

export interface WalletBalanceView {
  wallet: Wallet;
  balance: number;
  totalIn: number;
  totalOut: number;
}

export type SummaryPeriod = "all" | "today" | "week" | "month" | string; // string supports "YYYY-MM"

export interface WorkspaceSummary {
  workspaceId: string;
  period: SummaryPeriod;
  totalIncome: number;
  totalExpense: number;
  net: number;
  txCount: number;
}

export interface CounterpartyStatementEntry {
  id: string;
  date: string;
  kind: "debt_created" | "settlement";
  direction: "receivable" | "payable";
  amount: number;
  workspaceId: string;
  description: string;
  walletId?: string;
  debtId: string;
}

export interface CounterpartyDebtSummary {
  counterparty: Counterparty;
  receivableRemaining: number; // ليّ عنده
  payableRemaining: number; // عليّ له
  netBalance: number; // > 0 means ليّ عنده, < 0 means عليّ له
  openDebtsCount: number;
  debts: DebtRecord[];
  statement: CounterpartyStatementEntry[];
}

export interface DebtOverview {
  totalReceivable: number;
  totalPayable: number;
  netPosition: number;
  byCounterparty: CounterpartyDebtSummary[];
}

export type BudgetStatus = "ok" | "warning" | "exceeded";

export interface BudgetProgressView {
  budget: Budget;
  spent: number;
  limit: number;
  remaining: number;
  ratio: number; // 0..N
  status: BudgetStatus;
}

export type RecurringDueStatus = "overdue" | "due" | "upcoming" | "paused";

export interface RecurringStatusView {
  item: RecurringItem;
  status: RecurringDueStatus;
  daysUntilDue: number;
}

export interface CategoryChartDatum {
  categoryId: string;
  name: string;
  color: string;
  amount: number;
  percent: number;
}

export interface WorkspaceChartDatum {
  workspaceId: string;
  name: string;
  color: string;
  income: number;
  expense: number;
  net: number;
}

export interface CashflowPoint {
  date: string; // YYYY-MM-DD
  label: string;
  income: number;
  expense: number;
  net: number;
}

export interface ChartSeriesBundle {
  byCategory: CategoryChartDatum[];
  byWorkspace: WorkspaceChartDatum[];
  dailyCashflow: CashflowPoint[];
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function matchesPeriod(occurredAt: string, period: SummaryPeriod, now = new Date()): boolean {
  if (period === "all") return true;
  const datePart = occurredAt.slice(0, 10);
  if (/^\d{4}-\d{2}$/.test(period)) {
    return occurredAt.startsWith(period);
  }
  const todayISO = toLocalDateISO(now);
  if (period === "today") {
    return datePart === todayISO;
  }
  if (period === "month") {
    return occurredAt.startsWith(todayISO.slice(0, 7));
  }
  if (period === "week") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 6);
    const txTime = new Date(occurredAt).getTime();
    return Number.isFinite(txTime) && txTime >= start.getTime();
  }
  return true;
}

export function toLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function toMonthKey(date: Date = new Date()): string {
  return toLocalDateISO(date).slice(0, 7);
}

/**
 * Computes live per-wallet balances using the exact architecture formula:
 * balance(w) = openingBalance
 *   + income + debt_settlement_in
 *   - expense - debt_settlement_out
 *   - transfer(out) + transfer(in)
 *   - debt_receivable (when affectsWallet === true)
 *   + debt_payable (when affectsWallet === true)
 */
export function computeWalletBalances(
  wallets: Wallet[],
  transactions: Transaction[]
): WalletBalanceView[] {
  const totals = new Map<string, { totalIn: number; totalOut: number }>();
  for (const w of wallets) {
    totals.set(w.id, { totalIn: 0, totalOut: 0 });
  }

  for (const tx of transactions) {
    const amount = Number(tx.amount) || 0;
    if (amount <= 0) continue;

    const primary = totals.get(tx.walletId);
    switch (tx.type) {
      case "income":
      case "debt_settlement_in":
        if (primary) primary.totalIn += amount;
        break;
      case "expense":
      case "debt_settlement_out":
        if (primary) primary.totalOut += amount;
        break;
      case "transfer":
        if (primary) primary.totalOut += amount;
        if (tx.toWalletId) {
          const target = totals.get(tx.toWalletId);
          if (target) target.totalIn += amount;
        }
        break;
      case "debt_receivable":
        if (tx.affectsWallet && primary) {
          primary.totalOut += amount;
        }
        break;
      case "debt_payable":
        if (tx.affectsWallet && primary) {
          primary.totalIn += amount;
        }
        break;
    }
  }

  return wallets.map((wallet) => {
    const agg = totals.get(wallet.id) ?? { totalIn: 0, totalOut: 0 };
    const totalIn = roundMoney(agg.totalIn);
    const totalOut = roundMoney(agg.totalOut);
    const balance = roundMoney((Number(wallet.openingBalance) || 0) + totalIn - totalOut);
    return { wallet, balance, totalIn, totalOut };
  });
}

export function computeWorkspaceSummary(
  transactions: Transaction[],
  workspaceId: string | "all" = "all",
  period: SummaryPeriod = "month",
  now: Date = new Date()
): WorkspaceSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let txCount = 0;

  for (const tx of transactions) {
    if (workspaceId !== "all" && tx.workspaceId !== workspaceId) continue;
    if (!matchesPeriod(tx.occurredAt, period, now)) continue;

    txCount += 1;
    const amount = Number(tx.amount) || 0;
    if (tx.type === "income" || tx.type === "debt_settlement_in") {
      totalIncome += amount;
    } else if (tx.type === "expense" || tx.type === "debt_settlement_out") {
      totalExpense += amount;
    }
  }

  totalIncome = roundMoney(totalIncome);
  totalExpense = roundMoney(totalExpense);
  return {
    workspaceId,
    period,
    totalIncome,
    totalExpense,
    net: roundMoney(totalIncome - totalExpense),
    txCount,
  };
}

export function computeDebtSummaries(
  counterparties: Counterparty[],
  debts: DebtRecord[],
  settlements: DebtSettlement[],
  workspaceId: string | "all" = "all"
): DebtOverview {
  const filteredDebts =
    workspaceId === "all" ? debts : debts.filter((d) => d.workspaceId === workspaceId);
  const debtMap = new Map<string, DebtRecord>(filteredDebts.map((d) => [d.id, d]));

  const filteredSettlements = settlements.filter((s) => debtMap.has(s.debtId));

  // Include counterparties referenced by debts even if counterparty list missed one
  const cpMap = new Map<string, Counterparty>(counterparties.map((c) => [c.id, c]));
  for (const d of filteredDebts) {
    if (!cpMap.has(d.counterpartyId)) {
      cpMap.set(d.counterpartyId, {
        id: d.counterpartyId,
        name: d.counterpartyName,
        workspaceId: d.workspaceId,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      });
    }
  }

  let totalReceivable = 0;
  let totalPayable = 0;
  const byCounterparty: CounterpartyDebtSummary[] = [];

  for (const cp of cpMap.values()) {
    const cpDebts = filteredDebts.filter((d) => d.counterpartyId === cp.id);
    if (cpDebts.length === 0) continue;

    let receivableRemaining = 0;
    let payableRemaining = 0;
    let openDebtsCount = 0;
    const statement: CounterpartyStatementEntry[] = [];

    for (const d of cpDebts) {
      const rem = Math.max(0, roundMoney(d.remainingAmount));
      if (d.status !== "settled" && rem > 0) {
        openDebtsCount += 1;
      }
      if (d.direction === "receivable") {
        receivableRemaining += rem;
      } else {
        payableRemaining += rem;
      }

      statement.push({
        id: `debt-${d.id}`,
        date: d.createdAt,
        kind: "debt_created",
        direction: d.direction,
        amount: roundMoney(d.totalAmount),
        workspaceId: d.workspaceId,
        description: d.description || (d.direction === "receivable" ? "مبلغ مستحق ليّ" : "مبلغ مستحق عليّ"),
        debtId: d.id,
      });
    }

    const cpSettlements = filteredSettlements.filter((s) => s.counterpartyId === cp.id);
    for (const s of cpSettlements) {
      const parentDebt = debtMap.get(s.debtId);
      if (!parentDebt) continue;
      statement.push({
        id: `settle-${s.id}`,
        date: s.settledAt,
        kind: "settlement",
        direction: parentDebt.direction,
        amount: roundMoney(s.amount),
        workspaceId: s.workspaceId,
        description: s.note || "سداد دفعة",
        walletId: s.walletId,
        debtId: s.debtId,
      });
    }

    statement.sort((a, b) => b.date.localeCompare(a.date));

    receivableRemaining = roundMoney(receivableRemaining);
    payableRemaining = roundMoney(payableRemaining);
    totalReceivable += receivableRemaining;
    totalPayable += payableRemaining;

    byCounterparty.push({
      counterparty: cp,
      receivableRemaining,
      payableRemaining,
      netBalance: roundMoney(receivableRemaining - payableRemaining),
      openDebtsCount,
      debts: cpDebts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      statement,
    });
  }

  byCounterparty.sort(
    (a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance) || b.openDebtsCount - a.openDebtsCount
  );

  totalReceivable = roundMoney(totalReceivable);
  totalPayable = roundMoney(totalPayable);

  return {
    totalReceivable,
    totalPayable,
    netPosition: roundMoney(totalReceivable - totalPayable),
    byCounterparty,
  };
}

export function computeBudgetProgress(
  budgets: Budget[],
  transactions: Transaction[],
  month: string
): BudgetProgressView[] {
  const monthExpenses = transactions.filter(
    (tx) => tx.type === "expense" && tx.occurredAt.startsWith(month)
  );

  return budgets
    .filter((b) => b.month === month)
    .map((budget) => {
      let spent = 0;
      for (const tx of monthExpenses) {
        if (budget.workspaceId !== "all" && tx.workspaceId !== budget.workspaceId) continue;
        if (budget.categoryId && tx.categoryId !== budget.categoryId) continue;
        spent += Number(tx.amount) || 0;
      }

      spent = roundMoney(spent);
      const limit = Math.max(0, roundMoney(budget.limitAmount));
      const ratio = limit > 0 ? roundMoney(spent / limit) : spent > 0 ? 1 : 0;
      const threshold = budget.warningThreshold > 0 ? budget.warningThreshold : 0.8;

      let status: BudgetStatus = "ok";
      if (limit > 0 && spent >= limit) {
        status = "exceeded";
      } else if (limit > 0 && ratio >= threshold) {
        status = "warning";
      }

      return {
        budget,
        spent,
        limit,
        remaining: roundMoney(limit - spent),
        ratio,
        status,
      };
    });
}

export function computeRecurringStatus(
  items: RecurringItem[],
  now: Date = new Date()
): RecurringStatusView[] {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const MS_PER_DAY = 86_400_000;

  return items
    .map((item) => {
      const [y, m, d] = item.nextDueDate.split("-").map(Number);
      const dueMidnight = new Date(y, (m || 1) - 1, d || 1).getTime();
      const daysUntilDue = Math.round((dueMidnight - todayMidnight) / MS_PER_DAY);

      let status: RecurringDueStatus;
      if (!item.isActive) {
        status = "paused";
      } else if (daysUntilDue < 0) {
        status = "overdue";
      } else if (daysUntilDue <= 3) {
        status = "due";
      } else {
        status = "upcoming";
      }

      return { item, status, daysUntilDue };
    })
    .sort((a, b) => {
      const order: Record<RecurringDueStatus, number> = {
        overdue: 0,
        due: 1,
        upcoming: 2,
        paused: 3,
      };
      return order[a.status] - order[b.status] || a.daysUntilDue - b.daysUntilDue;
    });
}

export function computeChartSeries(
  transactions: Transaction[],
  categories: Category[],
  workspaces: Workspace[],
  period: SummaryPeriod = "month",
  workspaceFilter: string | "all" = "all",
  now: Date = new Date()
): ChartSeriesBundle {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const wsMap = new Map(workspaces.map((w) => [w.id, w]));

  const periodTxs = transactions.filter((tx) => matchesPeriod(tx.occurredAt, period, now));
  const scopedTxs =
    workspaceFilter === "all"
      ? periodTxs
      : periodTxs.filter((tx) => tx.workspaceId === workspaceFilter);

  // 1. Category breakdown (expenses)
  const catTotals = new Map<string, { name: string; color: string; amount: number }>();
  let totalScopedExpense = 0;

  for (const tx of scopedTxs) {
    if (tx.type !== "expense") continue;
    const amount = Number(tx.amount) || 0;
    if (amount <= 0) continue;
    totalScopedExpense += amount;

    const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
    const key = cat?.id ?? tx.categoryName ?? "other";
    const existing = catTotals.get(key) ?? {
      name: cat?.name ?? tx.categoryName ?? "مصاريف أخرى",
      color: cat?.color ?? "#94A3B8",
      amount: 0,
    };
    existing.amount += amount;
    catTotals.set(key, existing);
  }

  const byCategory: CategoryChartDatum[] = Array.from(catTotals.entries())
    .map(([categoryId, info]) => ({
      categoryId,
      name: info.name,
      color: info.color,
      amount: roundMoney(info.amount),
      percent: totalScopedExpense > 0 ? roundMoney((info.amount / totalScopedExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // 2. Workspace comparison (always across all workspaces in the period)
  const wsTotals = new Map<string, { income: number; expense: number }>();
  for (const w of workspaces) {
    if (!w.archived) wsTotals.set(w.id, { income: 0, expense: 0 });
  }
  for (const tx of periodTxs) {
    const entry = wsTotals.get(tx.workspaceId) ?? { income: 0, expense: 0 };
    const amount = Number(tx.amount) || 0;
    if (tx.type === "income" || tx.type === "debt_settlement_in") {
      entry.income += amount;
    } else if (tx.type === "expense" || tx.type === "debt_settlement_out") {
      entry.expense += amount;
    }
    wsTotals.set(tx.workspaceId, entry);
  }

  const byWorkspace: WorkspaceChartDatum[] = Array.from(wsTotals.entries()).map(
    ([wsId, agg]) => {
      const ws = wsMap.get(wsId);
      const income = roundMoney(agg.income);
      const expense = roundMoney(agg.expense);
      return {
        workspaceId: wsId,
        name: ws?.name ?? wsId,
        color: ws?.color ?? "#16423C",
        income,
        expense,
        net: roundMoney(income - expense),
      };
    }
  );

  // 3. Daily cashflow trend
  const dailyMap = new Map<string, { income: number; expense: number }>();
  for (const tx of scopedTxs) {
    const day = tx.occurredAt.slice(0, 10);
    const entry = dailyMap.get(day) ?? { income: 0, expense: 0 };
    const amount = Number(tx.amount) || 0;
    if (tx.type === "income" || tx.type === "debt_settlement_in") {
      entry.income += amount;
    } else if (tx.type === "expense" || tx.type === "debt_settlement_out") {
      entry.expense += amount;
    }
    dailyMap.set(day, entry);
  }

  const dailyCashflow: CashflowPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, agg]) => {
      const income = roundMoney(agg.income);
      const expense = roundMoney(agg.expense);
      const [, m, d] = date.split("-");
      return {
        date,
        label: `${d}/${m}`,
        income,
        expense,
        net: roundMoney(income - expense),
      };
    });

  return { byCategory, byWorkspace, dailyCashflow };
}
