import { describe, expect, it } from "vitest";
import type { AteqoDataBundle } from "@/hooks/useAteqoData";
import {
  base64Pcm16ToFloat32,
  float32ToPcm16,
  int16ToBase64,
} from "@/services/geminiLiveClient";
import { executeAteqoLiveTool } from "@/services/geminiLiveTools";

function makeMockData(): AteqoDataBundle {
  const nowISO = new Date().toISOString();
  return {
    ready: true,
    error: null,
    workspaces: [
      {
        id: "ws-personal",
        name: "شخصي",
        slug: "personal",
        icon: "User",
        color: "#16423C",
        isDefault: true,
        createdAt: nowISO,
      },
      {
        id: "ws-shop",
        name: "المحل",
        slug: "shop",
        icon: "Store",
        color: "#B87D28",
        isDefault: true,
        createdAt: nowISO,
      },
    ],
    wallets: [
      {
        id: "wal-cash",
        name: "كاش",
        type: "cash",
        openingBalance: 1000,
        currency: "EGP",
        icon: "Banknote",
        color: "#16423C",
        isDefault: true,
        createdAt: nowISO,
      },
      {
        id: "wal-drawer",
        name: "الدرج",
        type: "drawer",
        openingBalance: 2500,
        currency: "EGP",
        icon: "Inbox",
        color: "#B87D28",
        isDefault: false,
        createdAt: nowISO,
      },
    ],
    walletBalances: [
      {
        wallet: {
          id: "wal-cash",
          name: "كاش",
          type: "cash",
          openingBalance: 1000,
          currency: "EGP",
          icon: "Banknote",
          color: "#16423C",
          isDefault: true,
          createdAt: nowISO,
        },
        balance: 850,
        totalIn: 0,
        totalOut: 150,
      },
      {
        wallet: {
          id: "wal-drawer",
          name: "الدرج",
          type: "drawer",
          openingBalance: 2500,
          currency: "EGP",
          icon: "Inbox",
          color: "#B87D28",
          isDefault: false,
          createdAt: nowISO,
        },
        balance: 3700,
        totalIn: 1200,
        totalOut: 0,
      },
    ],
    totalWalletsBalance: 4550,
    categories: [
      {
        id: "cat-sales",
        name: "مبيعات المحل",
        icon: "TrendingUp",
        color: "#157A4B",
        kind: "income",
        workspaceScope: "shop",
        isDefault: true,
      },
      {
        id: "cat-bills",
        name: "فواتير وكهرباء",
        icon: "Zap",
        color: "#C23B48",
        kind: "expense",
        workspaceScope: "all",
        isDefault: true,
      },
    ],
    transactions: [
      {
        id: "tx-1",
        type: "income",
        amount: 1200,
        currency: "EGP",
        workspaceId: "ws-shop",
        walletId: "wal-drawer",
        categoryId: "cat-sales",
        categoryName: "مبيعات المحل",
        note: "مبيعات الصبح",
        source: "voice",
        occurredAt: nowISO,
        createdAt: nowISO,
        updatedAt: nowISO,
      },
      {
        id: "tx-2",
        type: "expense",
        amount: 150,
        currency: "EGP",
        workspaceId: "ws-personal",
        walletId: "wal-cash",
        categoryId: "cat-bills",
        categoryName: "فواتير وكهرباء",
        note: "فاتورة نت",
        source: "manual",
        occurredAt: nowISO,
        createdAt: nowISO,
        updatedAt: nowISO,
      },
    ],
    scopedTransactions: [],
    counterparties: [
      {
        id: "cp-1",
        name: "الحاج سعيد",
        createdAt: nowISO,
        updatedAt: nowISO,
      },
    ],
    debts: [],
    debtSettlements: [],
    budgets: [],
    recurringItems: [],
    voiceQueue: [],
    settings: {
      id: "singleton",
      activeWorkspaceId: "all",
      defaultWalletId: "wal-cash",
      autoSaveVoice: false,
      currency: "EGP",
      updatedAt: nowISO,
    },
    activeWorkspaceId: "all",
    summary: {
      workspaceId: "all",
      period: "month",
      totalIncome: 1200,
      totalExpense: 150,
      net: 1050,
      txCount: 2,
    },
    debtOverview: {
      totalReceivable: 500,
      totalPayable: 200,
      netPosition: 300,
      byCounterparty: [
        {
          counterparty: {
            id: "cp-1",
            name: "الحاج سعيد",
            createdAt: nowISO,
            updatedAt: nowISO,
          },
          receivableRemaining: 500,
          payableRemaining: 0,
          netBalance: 500,
          openDebtsCount: 1,
          debts: [],
          statement: [],
        },
      ],
    },
    budgetProgress: [],
    recurringStatuses: [],
    charts: { byCategory: [], byWorkspace: [], dailyCashflow: [] },
  };
}

describe("Gemini Live PCM audio conversion", () => {
  it("converts 16kHz Float32 to Int16 PCM and round-trips through base64", () => {
    const input = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const pcm16 = float32ToPcm16(input, 16_000);
    expect(pcm16.length).toBe(5);
    expect(pcm16[0]).toBe(0);
    expect(pcm16[3]).toBe(32767);
    expect(pcm16[4]).toBe(-32768);

    const encoded = int16ToBase64(pcm16);
    const decoded = base64Pcm16ToFloat32(encoded);
    expect(decoded.length).toBe(5);
    expect(decoded[1]).toBeCloseTo(0.5, 2);
    expect(decoded[2]).toBeCloseTo(-0.5, 2);
  });

  it("downsamples 48kHz audio cleanly to 16kHz (3:1 ratio)", () => {
    const input = new Float32Array(480).fill(0.25);
    const pcm16 = float32ToPcm16(input, 48_000);
    expect(pcm16.length).toBe(160);
    expect(pcm16[0]).toBeGreaterThan(8000);
    expect(pcm16[0]).toBeLessThan(8300);
  });
});

describe("Gemini Live financial tool execution", () => {
  it("computes today financial report and returns summaryCard", async () => {
    const data = makeMockData();
    const res = await executeAteqoLiveTool(
      "get_financial_report",
      { period: "today" },
      () => data
    );
    expect(res.summaryCard).toBeDefined();
    expect(res.summaryCard?.income).toBe(1200);
    expect(res.summaryCard?.expense).toBe(150);
    expect(res.summaryCard?.net).toBe(1050);
    expect(res.response.txCount).toBe(2);
  });

  it("filters financial report by workspace hint", async () => {
    const data = makeMockData();
    const res = await executeAteqoLiveTool(
      "get_financial_report",
      { period: "today", workspace_hint: "shop" },
      () => data
    );
    expect(res.summaryCard?.income).toBe(1200);
    expect(res.summaryCard?.expense).toBe(0);
    expect(res.response.workspace).toBe("المحل");
  });

  it("returns wallet balances and debts filtered by person", async () => {
    const data = makeMockData();
    const walletsRes = await executeAteqoLiveTool("get_wallets_balances", {}, () => data);
    expect(walletsRes.response.totalBalance).toBe(4550);

    const debtsRes = await executeAteqoLiveTool(
      "get_debts_summary",
      { counterparty_name: "سعيد" },
      () => data
    );
    expect(debtsRes.response.totalReceivable).toBe(500);
    const people = debtsRes.response.people as Array<{ name: string; receivableRemaining: number }>;
    expect(people).toHaveLength(1);
    expect(people[0].name).toBe("الحاج سعيد");
    expect(people[0].receivableRemaining).toBe(500);
  });
});
