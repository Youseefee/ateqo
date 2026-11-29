import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES, DEFAULT_WALLETS, DEFAULT_WORKSPACES } from "@shared/defaults";
import { AteqoBackupSchema } from "@shared/schemas";
import type {
  Budget,
  Counterparty,
  DebtRecord,
  DebtSettlement,
  RecurringItem,
  Transaction,
  Wallet,
} from "@shared/types";
import {
  computeBudgetProgress,
  computeChartSeries,
  computeDebtSummaries,
  computeRecurringStatus,
  computeWalletBalances,
  computeWorkspaceSummary,
} from "../calculations";

const BASE_TIME = "2026-11-15T10:00:00.000Z";

function makeTx(partial: Partial<Transaction> & Pick<Transaction, "id" | "type" | "amount">): Transaction {
  return {
    currency: "EGP",
    workspaceId: "ws-personal",
    walletId: "wal-cash",
    note: "معاملة اختبار",
    source: "manual",
    occurredAt: BASE_TIME,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    ...partial,
  };
}

describe("computeWalletBalances", () => {
  it("calculates opening balance, income, expense, transfers, debts, and settlements accurately", () => {
    const wallets: Wallet[] = [
      { ...DEFAULT_WALLETS[0], id: "wal-cash", openingBalance: 1000 },
      { ...DEFAULT_WALLETS[1], id: "wal-drawer", openingBalance: 2000 },
      { ...DEFAULT_WALLETS[3], id: "wal-instapay", openingBalance: 500 },
    ];

    const transactions: Transaction[] = [
      // +800 income to cash -> 1800
      makeTx({ id: "t1", type: "income", amount: 800, walletId: "wal-cash" }),
      // -250 expense from cash -> 1550
      makeTx({ id: "t2", type: "expense", amount: 250, walletId: "wal-cash" }),
      // Transfer 500 from drawer -> instapay (drawer: 1500, instapay: 1000)
      makeTx({
        id: "t3",
        type: "transfer",
        amount: 500,
        walletId: "wal-drawer",
        toWalletId: "wal-instapay",
      }),
      // Credit goods receivable (affectsWallet: false) -> drawer unchanged (1500)
      makeTx({
        id: "t4",
        type: "debt_receivable",
        amount: 1200,
        walletId: "wal-drawer",
        affectsWallet: false,
      }),
      // Cash loan receivable (affectsWallet: true) -> cash -300 -> 1250
      makeTx({
        id: "t5",
        type: "debt_receivable",
        amount: 300,
        walletId: "wal-cash",
        affectsWallet: true,
      }),
      // Debt settlement received into drawer +400 -> drawer 1900
      makeTx({
        id: "t6",
        type: "debt_settlement_in",
        amount: 400,
        walletId: "wal-drawer",
      }),
      // Debt settlement paid out from instapay -200 -> instapay 800
      makeTx({
        id: "t7",
        type: "debt_settlement_out",
        amount: 200,
        walletId: "wal-instapay",
      }),
    ];

    const balances = computeWalletBalances(wallets, transactions);
    const byId = Object.fromEntries(balances.map((b) => [b.wallet.id, b]));

    expect(byId["wal-cash"].balance).toBe(1250);
    expect(byId["wal-drawer"].balance).toBe(1900);
    expect(byId["wal-instapay"].balance).toBe(800);
  });
});

describe("computeWorkspaceSummary", () => {
  const txs: Transaction[] = [
    makeTx({ id: "1", type: "income", amount: 5000, workspaceId: "ws-shop", occurredAt: "2026-11-10T09:00:00.000Z" }),
    makeTx({ id: "2", type: "expense", amount: 1200, workspaceId: "ws-shop", occurredAt: "2026-11-12T09:00:00.000Z" }),
    makeTx({ id: "3", type: "expense", amount: 300, workspaceId: "ws-family", occurredAt: "2026-11-15T09:00:00.000Z" }),
    makeTx({ id: "4", type: "expense", amount: 900, workspaceId: "ws-personal", occurredAt: "2026-10-05T09:00:00.000Z" }),
  ];

  it("computes unified monthly summary across all workspaces", () => {
    const summary = computeWorkspaceSummary(txs, "all", "2026-11");
    expect(summary.totalIncome).toBe(5000);
    expect(summary.totalExpense).toBe(1500);
    expect(summary.net).toBe(3500);
    expect(summary.txCount).toBe(3);
  });

  it("filters accurately by a single workspace", () => {
    const shopSummary = computeWorkspaceSummary(txs, "ws-shop", "2026-11");
    expect(shopSummary.totalIncome).toBe(5000);
    expect(shopSummary.totalExpense).toBe(1200);
    expect(shopSummary.net).toBe(3800);
    expect(shopSummary.txCount).toBe(2);
  });
});

describe("computeDebtSummaries", () => {
  it("computes receivable, payable, net balance, and counterparty statement", () => {
    const counterparties: Counterparty[] = [
      { id: "cp-1", name: "الحاج سعيد", workspaceId: "ws-shop", createdAt: BASE_TIME, updatedAt: BASE_TIME },
      { id: "cp-2", name: "المورد علي", workspaceId: "ws-shop", createdAt: BASE_TIME, updatedAt: BASE_TIME },
    ];

    const debts: DebtRecord[] = [
      {
        id: "d1",
        workspaceId: "ws-shop",
        counterpartyId: "cp-1",
        counterpartyName: "الحاج سعيد",
        direction: "receivable",
        totalAmount: 1000,
        paidAmount: 400,
        remainingAmount: 600,
        currency: "EGP",
        description: "بضاعة آجل",
        status: "partial",
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-10T10:00:00.000Z",
      },
      {
        id: "d2",
        workspaceId: "ws-shop",
        counterpartyId: "cp-2",
        counterpartyName: "المورد علي",
        direction: "payable",
        totalAmount: 1500,
        paidAmount: 0,
        remainingAmount: 1500,
        currency: "EGP",
        description: "فاتورة توريد",
        status: "open",
        createdAt: "2026-11-05T10:00:00.000Z",
        updatedAt: "2026-11-05T10:00:00.000Z",
      },
    ];

    const settlements: DebtSettlement[] = [
      {
        id: "s1",
        debtId: "d1",
        workspaceId: "ws-shop",
        counterpartyId: "cp-1",
        walletId: "wal-drawer",
        amount: 400,
        note: "دفعة أولى",
        settledAt: "2026-11-10T10:00:00.000Z",
      },
    ];

    const overview = computeDebtSummaries(counterparties, debts, settlements, "all");
    expect(overview.totalReceivable).toBe(600);
    expect(overview.totalPayable).toBe(1500);
    expect(overview.netPosition).toBe(-900);

    const said = overview.byCounterparty.find((c) => c.counterparty.id === "cp-1");
    expect(said?.receivableRemaining).toBe(600);
    expect(said?.netBalance).toBe(600);
    expect(said?.statement).toHaveLength(2);
    expect(said?.statement[0].kind).toBe("settlement"); // most recent first
  });
});

describe("computeBudgetProgress", () => {
  it("classifies ok, warning (>=80%), and exceeded (>=100%) thresholds", () => {
    const budgets: Budget[] = [
      {
        id: "b1",
        month: "2026-11",
        workspaceId: "ws-family",
        categoryId: "cat-groceries",
        limitAmount: 1000,
        warningThreshold: 0.8,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
      },
      {
        id: "b2",
        month: "2026-11",
        workspaceId: "ws-personal",
        categoryId: "cat-coffee",
        limitAmount: 500,
        warningThreshold: 0.8,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
      },
      {
        id: "b3",
        month: "2026-11",
        workspaceId: "ws-shop",
        limitAmount: 2000,
        warningThreshold: 0.8,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
      },
    ];

    const txs: Transaction[] = [
      makeTx({ id: "t1", type: "expense", amount: 400, workspaceId: "ws-family", categoryId: "cat-groceries" }),
      makeTx({ id: "t2", type: "expense", amount: 420, workspaceId: "ws-personal", categoryId: "cat-coffee" }),
      makeTx({ id: "t3", type: "expense", amount: 2150, workspaceId: "ws-shop", categoryId: "cat-goods" }),
    ];

    const progress = computeBudgetProgress(budgets, txs, "2026-11");
    const byId = Object.fromEntries(progress.map((p) => [p.budget.id, p]));

    expect(byId["b1"].status).toBe("ok");
    expect(byId["b1"].ratio).toBe(0.4);
    expect(byId["b2"].status).toBe("warning");
    expect(byId["b2"].ratio).toBe(0.84);
    expect(byId["b3"].status).toBe("exceeded");
    expect(byId["b3"].remaining).toBe(-150);
  });
});

describe("computeRecurringStatus", () => {
  it("flags overdue, due (<=3 days), upcoming, and paused items in priority order", () => {
    const now = new Date(2026, 10, 15); // 2026-11-15
    const items: RecurringItem[] = [
      {
        id: "r-upcoming",
        title: "قسط",
        type: "expense",
        amount: 1000,
        workspaceId: "ws-personal",
        walletId: "wal-cash",
        categoryId: "cat-installments",
        cadence: "monthly",
        dueDay: 25,
        nextDueDate: "2026-11-25",
        isActive: true,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
      },
      {
        id: "r-overdue",
        title: "نت",
        type: "expense",
        amount: 300,
        workspaceId: "ws-family",
        walletId: "wal-vodafone",
        categoryId: "cat-bills",
        cadence: "monthly",
        dueDay: 12,
        nextDueDate: "2026-11-12",
        isActive: true,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
      },
      {
        id: "r-due",
        title: "إيجار",
        type: "expense",
        amount: 3500,
        workspaceId: "ws-shop",
        walletId: "wal-drawer",
        categoryId: "cat-rent",
        cadence: "monthly",
        dueDay: 17,
        nextDueDate: "2026-11-17",
        isActive: true,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
      },
      {
        id: "r-paused",
        title: "اشتراك متوقف",
        type: "expense",
        amount: 100,
        workspaceId: "ws-personal",
        walletId: "wal-cash",
        categoryId: "cat-installments",
        cadence: "monthly",
        dueDay: 10,
        nextDueDate: "2026-11-10",
        isActive: false,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
      },
    ];

    const result = computeRecurringStatus(items, now);
    expect(result.map((r) => r.status)).toEqual(["overdue", "due", "upcoming", "paused"]);
    expect(result[0].daysUntilDue).toBe(-3);
    expect(result[1].daysUntilDue).toBe(2);
    expect(result[2].daysUntilDue).toBe(10);
  });
});

describe("computeChartSeries", () => {
  it("builds category breakdown, workspace comparison, and daily cashflow", () => {
    const txs: Transaction[] = [
      makeTx({ id: "c1", type: "expense", amount: 600, workspaceId: "ws-family", categoryId: "cat-groceries", occurredAt: "2026-11-10T10:00:00.000Z" }),
      makeTx({ id: "c2", type: "expense", amount: 400, workspaceId: "ws-personal", categoryId: "cat-food", occurredAt: "2026-11-10T15:00:00.000Z" }),
      makeTx({ id: "c3", type: "income", amount: 2500, workspaceId: "ws-shop", categoryId: "cat-sales", occurredAt: "2026-11-11T12:00:00.000Z" }),
    ];

    const charts = computeChartSeries(txs, DEFAULT_CATEGORIES, DEFAULT_WORKSPACES, "2026-11", "all");
    expect(charts.byCategory).toHaveLength(2);
    expect(charts.byCategory[0].amount).toBe(600);
    expect(charts.byCategory[0].percent).toBe(60);
    expect(charts.dailyCashflow).toHaveLength(2);
    expect(charts.dailyCashflow[0].expense).toBe(1000);
    expect(charts.dailyCashflow[1].income).toBe(2500);
  });
});

describe("AteqoBackupSchema validation", () => {
  it("accepts a valid v1 backup payload and rejects invalid payloads", () => {
    const valid = AteqoBackupSchema.safeParse({
      version: 1,
      exportedAt: BASE_TIME,
      app: "ateqo",
      data: {
        workspaces: DEFAULT_WORKSPACES,
        wallets: DEFAULT_WALLETS,
        categories: DEFAULT_CATEGORIES,
        transactions: [],
        counterparties: [],
        debts: [],
        debtSettlements: [],
        budgets: [],
        recurringItems: [],
        settings: [],
      },
    });
    expect(valid.success).toBe(true);

    const invalid = AteqoBackupSchema.safeParse({
      version: 99,
      app: "other-app",
      data: {},
    });
    expect(invalid.success).toBe(false);
  });
});
