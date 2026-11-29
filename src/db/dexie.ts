import Dexie, { type Table } from "dexie";
import type {
  AppSettings,
  Budget,
  Category,
  Counterparty,
  DebtRecord,
  DebtSettlement,
  QueuedVoiceItem,
  RecurringItem,
  Transaction,
  Wallet,
  Workspace,
} from "@shared/types";

export class AteqoDB extends Dexie {
  workspaces!: Table<Workspace, string>;
  wallets!: Table<Wallet, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  counterparties!: Table<Counterparty, string>;
  debts!: Table<DebtRecord, string>;
  debtSettlements!: Table<DebtSettlement, string>;
  budgets!: Table<Budget, string>;
  recurringItems!: Table<RecurringItem, string>;
  voiceQueue!: Table<QueuedVoiceItem, string>;
  settings!: Table<AppSettings, string>;

  constructor(name = "AteqoDB") {
    super(name);
    this.version(1).stores({
      workspaces: "id, slug, isDefault, archived",
      wallets: "id, type, isDefault, archived",
      categories: "id, kind, workspaceScope, isDefault",
      transactions:
        "id, type, workspaceId, walletId, toWalletId, categoryId, counterpartyId, debtId, occurredAt, [workspaceId+occurredAt]",
      counterparties: "id, name, workspaceId",
      debts: "id, workspaceId, counterpartyId, direction, status, dueDate, updatedAt",
      debtSettlements: "id, debtId, counterpartyId, walletId, settledAt",
      budgets: "id, month, workspaceId, categoryId, [month+workspaceId]",
      recurringItems: "id, workspaceId, isActive, nextDueDate",
      voiceQueue: "id, status, createdAt",
      settings: "id",
    });
  }
}

export const db = new AteqoDB();
