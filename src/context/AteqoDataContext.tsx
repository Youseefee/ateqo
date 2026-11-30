import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { DEFAULT_SETTINGS } from "@shared/defaults";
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
import {
  computeBudgetProgress,
  computeDebtSummaries,
  computeRecurringStatus,
  computeWalletBalances,
  computeWorkspaceSummary,
  toMonthKey,
  type BudgetProgressView,
  type DebtOverview,
  type RecurringStatusView,
  type WalletBalanceView,
  type WorkspaceSummary,
} from "@/db/calculations";
import { db } from "@/db/dexie";
import { ensureDatabaseSeeded } from "@/db/seed";

export interface AteqoBaseData {
  ready: boolean;
  error: string | null;
  workspaces: Workspace[];
  wallets: Wallet[];
  walletBalances: WalletBalanceView[];
  totalWalletsBalance: number;
  categories: Category[];
  transactions: Transaction[];
  counterparties: Counterparty[];
  debts: DebtRecord[];
  debtSettlements: DebtSettlement[];
  budgets: Budget[];
  recurringItems: RecurringItem[];
  voiceQueue: QueuedVoiceItem[];
  settings: AppSettings;
  defaultActiveWorkspaceId: string;
  defaultScopedTransactions: Transaction[];
  defaultMonthSummary: WorkspaceSummary;
  defaultDebtOverview: DebtOverview;
  defaultMonthKey: string;
  defaultBudgetProgress: BudgetProgressView[];
  defaultRecurringStatuses: RecurringStatusView[];
}

const AteqoDataContext = createContext<AteqoBaseData | null>(null);

const EMPTY_WORKSPACES: Workspace[] = [];
const EMPTY_WALLETS: Wallet[] = [];
const EMPTY_CATEGORIES: Category[] = [];
const EMPTY_TRANSACTIONS: Transaction[] = [];
const EMPTY_COUNTERPARTIES: Counterparty[] = [];
const EMPTY_DEBTS: DebtRecord[] = [];
const EMPTY_SETTLEMENTS: DebtSettlement[] = [];
const EMPTY_BUDGETS: Budget[] = [];
const EMPTY_RECURRING: RecurringItem[] = [];
const EMPTY_VOICE_QUEUE: QueuedVoiceItem[] = [];

export function AteqoDataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    ensureDatabaseSeeded()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "فشل تهيئة قاعدة البيانات المحلية");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const rawWorkspaces = useLiveQuery(() => db.workspaces.toArray(), [], EMPTY_WORKSPACES);
  const rawWallets = useLiveQuery(() => db.wallets.toArray(), [], EMPTY_WALLETS);
  const categories = useLiveQuery(() => db.categories.toArray(), [], EMPTY_CATEGORIES);
  const transactions = useLiveQuery(
    () => db.transactions.orderBy("occurredAt").reverse().toArray(),
    [],
    EMPTY_TRANSACTIONS
  );
  const counterparties = useLiveQuery(() => db.counterparties.toArray(), [], EMPTY_COUNTERPARTIES);
  const debts = useLiveQuery(
    () => db.debts.orderBy("updatedAt").reverse().toArray(),
    [],
    EMPTY_DEBTS
  );
  const debtSettlements = useLiveQuery(
    () => db.debtSettlements.orderBy("settledAt").reverse().toArray(),
    [],
    EMPTY_SETTLEMENTS
  );
  const budgets = useLiveQuery(() => db.budgets.toArray(), [], EMPTY_BUDGETS);
  const recurringItems = useLiveQuery(() => db.recurringItems.toArray(), [], EMPTY_RECURRING);
  const voiceQueue = useLiveQuery(
    () => db.voiceQueue.orderBy("createdAt").toArray(),
    [],
    EMPTY_VOICE_QUEUE
  );
  const rawSettings = useLiveQuery(() => db.settings.get("singleton"), [], undefined);
  const settings = rawSettings ?? DEFAULT_SETTINGS;

  const workspaces = useMemo(
    () => rawWorkspaces.filter((w) => !w.archived),
    [rawWorkspaces]
  );

  const wallets = useMemo(
    () => rawWallets.filter((w) => !w.archived),
    [rawWallets]
  );

  const defaultActiveWorkspaceId = useMemo(() => {
    const rawId = settings.activeWorkspaceId ?? "all";
    return rawId === "all" ||
      workspaces.length === 0 ||
      workspaces.some((w) => w.id === rawId)
      ? rawId
      : "all";
  }, [settings.activeWorkspaceId, workspaces]);

  const walletBalances = useMemo(
    () => computeWalletBalances(wallets, transactions),
    [wallets, transactions]
  );

  const totalWalletsBalance = useMemo(
    () =>
      Math.round(
        (walletBalances.reduce((sum, wb) => sum + wb.balance, 0) + Number.EPSILON) * 100
      ) / 100,
    [walletBalances]
  );

  const defaultScopedTransactions = useMemo(
    () =>
      defaultActiveWorkspaceId === "all"
        ? transactions
        : transactions.filter((t) => t.workspaceId === defaultActiveWorkspaceId),
    [transactions, defaultActiveWorkspaceId]
  );

  const defaultMonthKey = toMonthKey();

  const defaultMonthSummary = useMemo(
    () => computeWorkspaceSummary(transactions, defaultActiveWorkspaceId, "month"),
    [transactions, defaultActiveWorkspaceId]
  );

  const defaultDebtOverview = useMemo(
    () => computeDebtSummaries(counterparties, debts, debtSettlements, defaultActiveWorkspaceId),
    [counterparties, debts, debtSettlements, defaultActiveWorkspaceId]
  );

  const defaultBudgetProgress = useMemo(() => {
    const allProgress = computeBudgetProgress(budgets, transactions, defaultMonthKey);
    return defaultActiveWorkspaceId === "all"
      ? allProgress
      : allProgress.filter(
          (bp) =>
            bp.budget.workspaceId === "all" ||
            bp.budget.workspaceId === defaultActiveWorkspaceId
        );
  }, [budgets, transactions, defaultMonthKey, defaultActiveWorkspaceId]);

  const defaultRecurringStatuses = useMemo(() => {
    const allStatuses = computeRecurringStatus(recurringItems);
    return defaultActiveWorkspaceId === "all"
      ? allStatuses
      : allStatuses.filter((rs) => rs.item.workspaceId === defaultActiveWorkspaceId);
  }, [recurringItems, defaultActiveWorkspaceId]);

  const value = useMemo<AteqoBaseData>(
    () => ({
      ready,
      error,
      workspaces,
      wallets,
      walletBalances,
      totalWalletsBalance,
      categories,
      transactions,
      counterparties,
      debts,
      debtSettlements,
      budgets,
      recurringItems,
      voiceQueue,
      settings,
      defaultActiveWorkspaceId,
      defaultScopedTransactions,
      defaultMonthSummary,
      defaultDebtOverview,
      defaultMonthKey,
      defaultBudgetProgress,
      defaultRecurringStatuses,
    }),
    [
      ready,
      error,
      workspaces,
      wallets,
      walletBalances,
      totalWalletsBalance,
      categories,
      transactions,
      counterparties,
      debts,
      debtSettlements,
      budgets,
      recurringItems,
      voiceQueue,
      settings,
      defaultActiveWorkspaceId,
      defaultScopedTransactions,
      defaultMonthSummary,
      defaultDebtOverview,
      defaultMonthKey,
      defaultBudgetProgress,
      defaultRecurringStatuses,
    ]
  );

  return <AteqoDataContext.Provider value={value}>{children}</AteqoDataContext.Provider>;
}

export function useAteqoBaseData(): AteqoBaseData | null {
  return useContext(AteqoDataContext);
}
