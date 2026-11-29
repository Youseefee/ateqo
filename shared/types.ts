export type CurrencyCode = "EGP";

export type BuiltinWorkspaceSlug = "personal" | "family" | "shop";

export interface Workspace {
  id: string;
  name: string;
  slug: BuiltinWorkspaceSlug | string;
  icon: string;
  color: string;
  isDefault: boolean;
  isCapitalProject?: boolean;
  capitalAmount?: number;
  archived?: boolean;
  createdAt: string;
}

export type WalletType =
  | "cash"
  | "drawer"
  | "vodafone_cash"
  | "instapay"
  | "bank"
  | "custom";

export interface Wallet {
  id: string;
  name: string;
  type: WalletType;
  openingBalance: number;
  currency: CurrencyCode;
  icon: string;
  color: string;
  isDefault: boolean;
  archived?: boolean;
  createdAt: string;
}

export type CategoryKind = "expense" | "income" | "both";

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  kind: CategoryKind;
  workspaceScope: "all" | BuiltinWorkspaceSlug | string;
  parentId?: string;
  isDefault: boolean;
}

export type PayrollKind = "salary" | "advance" | "bonus" | "gift" | "deduction";
export type IncomeSourceKind = "profit" | "debt_return" | "project";

export type TransactionType =
  | "expense"
  | "income"
  | "transfer"
  | "debt_receivable"
  | "debt_payable"
  | "debt_settlement_in"
  | "debt_settlement_out";

export type EntrySource = "voice" | "text" | "receipt" | "manual" | "recurring" | "settlement";

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  currency: CurrencyCode;
  workspaceId: string;
  walletId: string;
  toWalletId?: string; // required when type === "transfer"
  categoryId?: string;
  categoryName?: string;
  categoryPath?: string;
  workerName?: string;
  payrollKind?: PayrollKind;
  incomeSource?: IncomeSourceKind;
  counterpartyId?: string;
  counterpartyName?: string;
  debtId?: string;
  affectsWallet?: boolean; // for debt_receivable/debt_payable: false = credit/goods, true = cash lent/borrowed
  note: string;
  transcript?: string;
  source: EntrySource;
  occurredAt: string; // ISO datetime
  createdAt: string;
  updatedAt: string;
}

export interface Counterparty {
  id: string;
  name: string;
  phone?: string;
  workspaceId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type DebtDirection = "receivable" | "payable";
export type DebtStatus = "open" | "partial" | "settled";

export interface DebtRecord {
  id: string;
  workspaceId: string;
  counterpartyId: string;
  counterpartyName: string;
  direction: DebtDirection; // receivable = "ليّ عند...", payable = "عليّ لـ..."
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  currency: CurrencyCode;
  description: string;
  status: DebtStatus;
  dueDate?: string; // ISO date YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

export interface DebtSettlement {
  id: string;
  debtId: string;
  workspaceId: string;
  counterpartyId: string;
  walletId: string;
  amount: number;
  note?: string;
  settledAt: string;
  transactionId?: string;
}

export interface Budget {
  id: string;
  month: string; // YYYY-MM
  workspaceId: string; // "all" or specific workspaceId
  categoryId?: string; // undefined => whole-workspace monthly budget
  limitAmount: number;
  warningThreshold: number; // default 0.8 (80%)
  createdAt: string;
  updatedAt: string;
}

export type RecurringCadence = "monthly" | "weekly" | "yearly";

export type RecurringKind = "bill" | "gameya";

export interface RecurringItem {
  id: string;
  title: string;
  kind?: RecurringKind;
  type: "expense" | "income";
  amount: number;
  workspaceId: string;
  walletId: string;
  categoryId: string;
  cadence: RecurringCadence;
  dueDay: number; // 1..31
  nextDueDate: string; // YYYY-MM-DD
  lastPaidAt?: string;
  totalInstallments?: number;
  paidInstallments?: number;
  payoutMonth?: string;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type VoiceQueueStatus = "queued" | "processing" | "failed";

export interface QueuedVoiceItem {
  id: string;
  audioBlob: Blob;
  mimeType: string;
  durationMs: number;
  workspaceId: string;
  createdAt: string;
  status: VoiceQueueStatus;
  error?: string;
}

export interface AppSettings {
  id: "singleton";
  activeWorkspaceId: string; // "all" or workspace.id
  defaultWalletId: string;
  autoSaveVoice: boolean; // default false => review/edit card first
  currency: CurrencyCode;
  updatedAt: string;
}

/** AI extraction draft item returned by /api/ai/voice or /api/ai/text */
export interface ParsedDraftTransaction {
  tempId: string;
  type: TransactionType;
  amount: number;
  currency: CurrencyCode;
  workspaceHint: string; // workspace id or slug ("personal" | "family" | "shop" | custom name)
  walletHint: string; // wallet id, type, or Arabic name
  toWalletHint?: string; // for transfers
  categoryName: string;
  counterpartyName?: string;
  affectsWallet?: boolean;
  note: string;
  occurredAt: string; // ISO datetime
  confidence: number; // 0..1
  needsClarification: boolean;
  clarificationQuestion?: string;
}

export interface AIParseResponse {
  ok: true;
  mode: "gemini" | "fallback";
  model: string;
  transcript: string;
  assistantReply: string;
  drafts: ParsedDraftTransaction[];
}

export interface AIParseContextPayload {
  activeWorkspaceId?: string;
  activeWorkspaceName?: string;
  workspaces: Array<{ id: string; name: string; slug: string }>;
  wallets: Array<{ id: string; name: string; type: string }>;
  categories: Array<{ id: string; name: string; kind: CategoryKind }>;
  clientNowISO: string;
  timezone?: string;
}

export interface AteqoBackupPayload {
  version: 1;
  exportedAt: string;
  app: "ateqo";
  data: {
    workspaces: Workspace[];
    wallets: Wallet[];
    categories: Category[];
    transactions: Transaction[];
    counterparties: Counterparty[];
    debts: DebtRecord[];
    debtSettlements: DebtSettlement[];
    budgets: Budget[];
    recurringItems: RecurringItem[];
    settings: AppSettings[];
  };
}

export interface AIChatHistoryMessage {
  role: "user" | "assistant";
  text: string;
}

export interface AIChatSnapshotTransaction {
  id: string;
  type: TransactionType;
  amount: number;
  workspaceId: string;
  workspaceName: string;
  walletId: string;
  walletName: string;
  toWalletName?: string;
  categoryName?: string;
  counterpartyName?: string;
  note: string;
  occurredAt: string;
  localDate: string; // YYYY-MM-DD
}

export interface AIChatDailySummary {
  date: string; // YYYY-MM-DD
  dayLabel: string;
  income: number;
  expense: number;
  net: number;
  txCount: number;
  highlights: string[];
}

export interface AIChatSnapshot {
  clientNowISO: string;
  localToday: string; // YYYY-MM-DD
  timezone: string;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  workspaces: Array<{ id: string; name: string; slug: string }>;
  wallets: Array<{ id: string; name: string; type: string; balance: number }>;
  categories: Array<{ id: string; name: string; kind: CategoryKind }>;
  totals: {
    todayIncome: number;
    todayExpense: number;
    weekIncome: number;
    weekExpense: number;
    monthIncome: number;
    monthExpense: number;
    totalWalletsBalance: number;
    totalReceivable: number;
    totalPayable: number;
  };
  dailySummaries: AIChatDailySummary[];
  recentTransactions: AIChatSnapshotTransaction[];
  debts: Array<{
    id: string;
    counterpartyName: string;
    direction: DebtDirection;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
    workspaceName: string;
    description: string;
    status: DebtStatus;
  }>;
  budgets: Array<{
    id: string;
    month: string;
    workspaceName: string;
    categoryName?: string;
    limitAmount: number;
    spent: number;
    remaining: number;
    status: "ok" | "warning" | "exceeded";
  }>;
  recurringItems: Array<{
    id: string;
    title: string;
    type: "expense" | "income";
    amount: number;
    nextDueDate: string;
    workspaceName: string;
    isActive: boolean;
  }>;
}

export interface AIChatSummaryCard {
  title: string;
  periodLabel: string;
  income: number;
  expense: number;
  net: number;
  highlights: string[];
}

export type AIChatOperation =
  | {
      kind: "add_transactions";
      drafts: ParsedDraftTransaction[];
    }
  | {
      kind: "update_transaction";
      transactionId: string;
      amount?: number;
      note?: string;
      type?: TransactionType;
      workspaceHint?: string;
      walletHint?: string;
      categoryName?: string;
      occurredAt?: string;
    }
  | {
      kind: "delete_transactions";
      targetIds: string[];
      reason: string;
    }
  | {
      kind: "delete_debt";
      debtId: string;
      reason: string;
    }
  | {
      kind: "settle_debt";
      debtId: string;
      amount: number;
      walletHint?: string;
      note?: string;
    }
  | {
      kind: "add_budget";
      workspaceHint: string;
      categoryName?: string;
      limitAmount: number;
    }
  | {
      kind: "delete_budget";
      budgetId: string;
      reason: string;
    }
  | {
      kind: "add_recurring";
      title: string;
      type: "expense" | "income";
      amount: number;
      workspaceHint?: string;
      walletHint?: string;
      categoryName?: string;
      cadence?: RecurringCadence;
      dueDay?: number;
      nextDueDate?: string;
      notes?: string;
    }
  | {
      kind: "update_recurring";
      recurringId: string;
      title?: string;
      amount?: number;
      cadence?: RecurringCadence;
      dueDay?: number;
      nextDueDate?: string;
      isActive?: boolean;
      workspaceHint?: string;
      walletHint?: string;
    }
  | {
      kind: "delete_recurring";
      recurringId: string;
      reason: string;
    }
  | {
      kind: "pay_recurring";
      recurringId: string;
      walletHint?: string;
    }
  | {
      kind: "add_wallet";
      name: string;
      walletType?: WalletType;
      openingBalance?: number;
      color?: string;
    }
  | {
      kind: "update_wallet";
      walletId: string;
      name?: string;
      openingBalance?: number;
    }
  | {
      kind: "delete_wallet";
      walletId: string;
      reason: string;
    }
  | {
      kind: "add_workspace";
      name: string;
      color?: string;
    }
  | {
      kind: "update_workspace";
      workspaceId: string;
      name?: string;
      color?: string;
    }
  | {
      kind: "delete_workspace";
      workspaceId: string;
      reason: string;
    }
  | {
      kind: "add_category";
      name: string;
      categoryKind?: CategoryKind;
      workspaceScope?: "all" | BuiltinWorkspaceSlug;
      color?: string;
    }
  | {
      kind: "update_settings";
      autoSaveVoice?: boolean;
      activeWorkspaceHint?: string;
      defaultWalletHint?: string;
    };

export interface AIChatResponse {
  ok: true;
  mode: "gemini" | "fallback";
  model: string;
  reply: string;
  summaryCard?: AIChatSummaryCard;
  operations: AIChatOperation[];
  requiresConfirmation: boolean;
}

export interface AILiveTokenResponse {
  ok: true;
  token: string;
  model: string;
  apiVersion: "v1alpha" | "v1beta";
  expiresAt: string;
}
