import { z } from "zod";

export const TransactionTypeSchema = z.enum([
  "expense",
  "income",
  "transfer",
  "debt_receivable",
  "debt_payable",
  "debt_settlement_in",
  "debt_settlement_out",
]);

export const ParsedDraftTransactionSchema = z.object({
  tempId: z.string().min(1).optional(),
  type: TransactionTypeSchema,
  amount: z.number().nonnegative(),
  currency: z.literal("EGP").default("EGP"),
  workspaceHint: z.string().default("personal"),
  walletHint: z.string().default("cash"),
  toWalletHint: z.string().optional(),
  categoryName: z.string().default("أخرى"),
  counterpartyName: z.string().optional(),
  affectsWallet: z.boolean().optional(),
  note: z.string().default(""),
  occurredAt: z.string(),
  confidence: z.number().min(0).max(1).default(0.85),
  needsClarification: z.boolean().default(false),
  clarificationQuestion: z.string().optional(),
});

export const GeminiExtractionOutputSchema = z.object({
  transcript: z.string(),
  assistantReply: z.string(),
  drafts: z.array(ParsedDraftTransactionSchema),
});

export const AIParseContextSchema = z.object({
  activeWorkspaceId: z.string().optional(),
  activeWorkspaceName: z.string().optional(),
  workspaces: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        slug: z.string(),
      })
    )
    .default([]),
  wallets: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        type: z.string(),
      })
    )
    .default([]),
  categories: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        kind: z.enum(["expense", "income", "both"]),
      })
    )
    .default([]),
  clientNowISO: z.string().default(() => new Date().toISOString()),
  timezone: z.string().default("Africa/Cairo"),
});

export const TextParseRequestSchema = z.object({
  text: z.string().trim().min(1, "اكتب المعاملة الأول"),
  context: AIParseContextSchema.optional(),
});

export const AteqoBackupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  app: z.literal("ateqo"),
  data: z.object({
    workspaces: z.array(z.any()),
    wallets: z.array(z.any()),
    categories: z.array(z.any()),
    transactions: z.array(z.any()),
    counterparties: z.array(z.any()),
    debts: z.array(z.any()),
    debtSettlements: z.array(z.any()),
    budgets: z.array(z.any()),
    recurringItems: z.array(z.any()),
    settings: z.array(z.any()),
  }),
});

export const AIChatHistoryMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string(),
});

export const AIChatSummaryCardSchema = z.object({
  title: z.string(),
  periodLabel: z.string(),
  income: z.number(),
  expense: z.number(),
  net: z.number(),
  highlights: z.array(z.string()).default([]),
});

export const AIChatOperationSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("add_transactions"),
    drafts: z.array(ParsedDraftTransactionSchema),
  }),
  z.object({
    kind: z.literal("update_transaction"),
    transactionId: z.string().min(1),
    amount: z.number().positive().optional(),
    note: z.string().optional(),
    type: TransactionTypeSchema.optional(),
    workspaceHint: z.string().optional(),
    walletHint: z.string().optional(),
    categoryName: z.string().optional(),
    occurredAt: z.string().optional(),
  }),
  z.object({
    kind: z.literal("delete_transactions"),
    targetIds: z.array(z.string().min(1)),
    reason: z.string().default(""),
  }),
  z.object({
    kind: z.literal("delete_debt"),
    debtId: z.string().min(1),
    reason: z.string().default(""),
  }),
  z.object({
    kind: z.literal("settle_debt"),
    debtId: z.string().min(1),
    amount: z.number().positive(),
    walletHint: z.string().optional(),
    note: z.string().optional(),
  }),
  z.object({
    kind: z.literal("add_budget"),
    workspaceHint: z.string().default("personal"),
    categoryName: z.string().optional(),
    limitAmount: z.number().positive(),
  }),
  z.object({
    kind: z.literal("delete_budget"),
    budgetId: z.string().min(1),
    reason: z.string().default(""),
  }),
  z.object({
    kind: z.literal("add_recurring"),
    title: z.string().min(1),
    type: z.enum(["expense", "income"]).default("expense"),
    amount: z.number().positive(),
    workspaceHint: z.string().optional(),
    walletHint: z.string().optional(),
    categoryName: z.string().optional(),
    cadence: z.enum(["monthly", "weekly", "yearly"]).default("monthly"),
    dueDay: z.number().int().min(1).max(31).optional(),
    nextDueDate: z.string().optional(),
    notes: z.string().optional(),
  }),
  z.object({
    kind: z.literal("update_recurring"),
    recurringId: z.string().min(1),
    title: z.string().min(1).optional(),
    amount: z.number().positive().optional(),
    cadence: z.enum(["monthly", "weekly", "yearly"]).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
    nextDueDate: z.string().optional(),
    isActive: z.boolean().optional(),
    workspaceHint: z.string().optional(),
    walletHint: z.string().optional(),
  }),
  z.object({
    kind: z.literal("delete_recurring"),
    recurringId: z.string().min(1),
    reason: z.string().default(""),
  }),
  z.object({
    kind: z.literal("pay_recurring"),
    recurringId: z.string().min(1),
    walletHint: z.string().optional(),
  }),
  z.object({
    kind: z.literal("add_wallet"),
    name: z.string().min(1),
    walletType: z
      .enum(["cash", "drawer", "vodafone_cash", "instapay", "bank", "custom"])
      .optional(),
    openingBalance: z.number().optional(),
    color: z.string().optional(),
  }),
  z.object({
    kind: z.literal("update_wallet"),
    walletId: z.string().min(1),
    name: z.string().min(1).optional(),
    openingBalance: z.number().optional(),
  }),
  z.object({
    kind: z.literal("delete_wallet"),
    walletId: z.string().min(1),
    reason: z.string().default(""),
  }),
  z.object({
    kind: z.literal("add_workspace"),
    name: z.string().min(1),
    color: z.string().optional(),
  }),
  z.object({
    kind: z.literal("update_workspace"),
    workspaceId: z.string().min(1),
    name: z.string().min(1).optional(),
    color: z.string().optional(),
  }),
  z.object({
    kind: z.literal("delete_workspace"),
    workspaceId: z.string().min(1),
    reason: z.string().default(""),
  }),
  z.object({
    kind: z.literal("add_category"),
    name: z.string().min(1),
    categoryKind: z.enum(["expense", "income", "both"]).optional(),
    workspaceScope: z.enum(["all", "personal", "family", "shop"]).optional(),
    color: z.string().optional(),
  }),
  z.object({
    kind: z.literal("update_settings"),
    autoSaveVoice: z.boolean().optional(),
    activeWorkspaceHint: z.string().optional(),
    defaultWalletHint: z.string().optional(),
  }),
]);

export const GeminiChatOutputSchema = z.object({
  reply: z.string(),
  summaryCard: AIChatSummaryCardSchema.optional(),
  operations: z.array(AIChatOperationSchema).default([]),
  requiresConfirmation: z.boolean().default(false),
});

export const AIChatSnapshotSchema = z.object({
  clientNowISO: z.string(),
  localToday: z.string(),
  timezone: z.string().default("Africa/Cairo"),
  activeWorkspaceId: z.string().default("all"),
  activeWorkspaceName: z.string().default("الكل"),
  workspaces: z.array(z.object({ id: z.string(), name: z.string(), slug: z.string() })).default([]),
  wallets: z
    .array(z.object({ id: z.string(), name: z.string(), type: z.string(), balance: z.number() }))
    .default([]),
  categories: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        kind: z.enum(["expense", "income", "both"]),
      })
    )
    .default([]),
  totals: z.object({
    todayIncome: z.number(),
    todayExpense: z.number(),
    weekIncome: z.number(),
    weekExpense: z.number(),
    monthIncome: z.number(),
    monthExpense: z.number(),
    totalWalletsBalance: z.number(),
    totalReceivable: z.number(),
    totalPayable: z.number(),
  }),
  dailySummaries: z
    .array(
      z.object({
        date: z.string(),
        dayLabel: z.string(),
        income: z.number(),
        expense: z.number(),
        net: z.number(),
        txCount: z.number(),
        highlights: z.array(z.string()),
      })
    )
    .default([]),
  recentTransactions: z
    .array(
      z.object({
        id: z.string(),
        type: TransactionTypeSchema,
        amount: z.number(),
        workspaceId: z.string(),
        workspaceName: z.string(),
        walletId: z.string(),
        walletName: z.string(),
        toWalletName: z.string().optional(),
        categoryName: z.string().optional(),
        counterpartyName: z.string().optional(),
        note: z.string(),
        occurredAt: z.string(),
        localDate: z.string(),
      })
    )
    .default([]),
  debts: z
    .array(
      z.object({
        id: z.string(),
        counterpartyName: z.string(),
        direction: z.enum(["receivable", "payable"]),
        totalAmount: z.number(),
        paidAmount: z.number(),
        remainingAmount: z.number(),
        workspaceName: z.string(),
        description: z.string(),
        status: z.enum(["open", "partial", "settled"]),
      })
    )
    .default([]),
  budgets: z
    .array(
      z.object({
        id: z.string(),
        month: z.string(),
        workspaceName: z.string(),
        categoryName: z.string().optional(),
        limitAmount: z.number(),
        spent: z.number(),
        remaining: z.number(),
        status: z.enum(["ok", "warning", "exceeded"]),
      })
    )
    .default([]),
  recurringItems: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        type: z.enum(["expense", "income"]),
        amount: z.number(),
        nextDueDate: z.string(),
        workspaceName: z.string(),
        isActive: z.boolean(),
      })
    )
    .default([]),
});

export const ChatRequestSchema = z.object({
  message: z.string().trim().min(1, "اكتب سؤالك أو طلبك الأول"),
  history: z.array(AIChatHistoryMessageSchema).max(16).default([]),
  snapshot: AIChatSnapshotSchema,
});
