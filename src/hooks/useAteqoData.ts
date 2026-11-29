import { useEffect, useMemo, useState } from "react";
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
  computeChartSeries,
  computeDebtSummaries,
  computeRecurringStatus,
  computeWalletBalances,
  computeWorkspaceSummary,
  toMonthKey,
  type BudgetProgressView,
  type ChartSeriesBundle,
  type DebtOverview,
  type RecurringStatusView,
  type SummaryPeriod,
  type WalletBalanceView,
  type WorkspaceSummary,
} from "@/db/calculations";
import { db } from "@/db/dexie";
import { ensureDatabaseSeeded } from "@/db/seed";

export function useAteqoBootstrap(): { ready: boolean; error: string | null } {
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

  return { ready, error };
}

export function useWorkspaces(includeArchived = false): Workspace[] {
  const list = useLiveQuery(() => db.workspaces.toArray(), [], [] as Workspace[]);
  return useMemo(
    () => (includeArchived ? list : list.filter((w) => !w.archived)),
    [list, includeArchived]
  );
}

export function useWallets(includeArchived = false): Wallet[] {
  const list = useLiveQuery(() => db.wallets.toArray(), [], [] as Wallet[]);
  return useMemo(
    () => (includeArchived ? list : list.filter((w) => !w.archived)),
    [list, includeArchived]
  );
}

export function useCategories(): Category[] {
  return useLiveQuery(() => db.categories.toArray(), [], [] as Category[]);
}

export function useTransactions(): Transaction[] {
  return useLiveQuery(
    () => db.transactions.orderBy("occurredAt").reverse().toArray(),
    [],
    [] as Transaction[]
  );
}

export function useDebtsData(): {
  counterparties: Counterparty[];
  debts: DebtRecord[];
  debtSettlements: DebtSettlement[];
} {
  const counterparties = useLiveQuery(() => db.counterparties.toArray(), [], [] as Counterparty[]);
  const debts = useLiveQuery(
    () => db.debts.orderBy("updatedAt").reverse().toArray(),
    [],
    [] as DebtRecord[]
  );
  const debtSettlements = useLiveQuery(
    () => db.debtSettlements.orderBy("settledAt").reverse().toArray(),
    [],
    [] as DebtSettlement[]
  );
  return { counterparties, debts, debtSettlements };
}

export function useBudgets(): Budget[] {
  return useLiveQuery(() => db.budgets.toArray(), [], [] as Budget[]);
}

export function useRecurringItems(): RecurringItem[] {
  return useLiveQuery(() => db.recurringItems.toArray(), [], [] as RecurringItem[]);
}

export function useVoiceQueue(): QueuedVoiceItem[] {
  return useLiveQuery(
    () => db.voiceQueue.orderBy("createdAt").toArray(),
    [],
    [] as QueuedVoiceItem[]
  );
}

export function useAppSettings(): AppSettings {
  const settings = useLiveQuery(() => db.settings.get("singleton"), [], undefined);
  return settings ?? DEFAULT_SETTINGS;
}

export interface UseAteqoDataOptions {
  period?: SummaryPeriod;
  month?: string;
  workspaceOverride?: string | "all";
}

export interface AteqoDataBundle {
  ready: boolean;
  error: string | null;
  workspaces: Workspace[];
  wallets: Wallet[];
  walletBalances: WalletBalanceView[];
  totalWalletsBalance: number;
  categories: Category[];
  transactions: Transaction[];
  scopedTransactions: Transaction[];
  counterparties: Counterparty[];
  debts: DebtRecord[];
  debtSettlements: DebtSettlement[];
  budgets: Budget[];
  recurringItems: RecurringItem[];
  voiceQueue: QueuedVoiceItem[];
  settings: AppSettings;
  activeWorkspaceId: string;
  summary: WorkspaceSummary;
  debtOverview: DebtOverview;
  budgetProgress: BudgetProgressView[];
  recurringStatuses: RecurringStatusView[];
  charts: ChartSeriesBundle;
}

export function useAteqoData(options: UseAteqoDataOptions = {}): AteqoDataBundle {
  const { ready, error } = useAteqoBootstrap();
  const workspaces = useWorkspaces();
  const wallets = useWallets();
  const categories = useCategories();
  const transactions = useTransactions();
  const { counterparties, debts, debtSettlements } = useDebtsData();
  const budgets = useBudgets();
  const recurringItems = useRecurringItems();
  const voiceQueue = useVoiceQueue();
  const settings = useAppSettings();

  const rawWorkspaceId = options.workspaceOverride ?? settings.activeWorkspaceId ?? "all";
  const activeWorkspaceId =
    rawWorkspaceId === "all" ||
    workspaces.length === 0 ||
    workspaces.some((w) => w.id === rawWorkspaceId)
      ? rawWorkspaceId
      : "all";
  const period = options.period ?? "month";
  const month = options.month ?? toMonthKey();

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

  const scopedTransactions = useMemo(
    () =>
      activeWorkspaceId === "all"
        ? transactions
        : transactions.filter((t) => t.workspaceId === activeWorkspaceId),
    [transactions, activeWorkspaceId]
  );

  const summary = useMemo(
    () => computeWorkspaceSummary(transactions, activeWorkspaceId, period),
    [transactions, activeWorkspaceId, period]
  );

  const debtOverview = useMemo(
    () => computeDebtSummaries(counterparties, debts, debtSettlements, activeWorkspaceId),
    [counterparties, debts, debtSettlements, activeWorkspaceId]
  );

  const budgetProgress = useMemo(() => {
    const allProgress = computeBudgetProgress(budgets, transactions, month);
    return activeWorkspaceId === "all"
      ? allProgress
      : allProgress.filter(
          (bp) => bp.budget.workspaceId === "all" || bp.budget.workspaceId === activeWorkspaceId
        );
  }, [budgets, transactions, month, activeWorkspaceId]);

  const recurringStatuses = useMemo(() => {
    const allStatuses = computeRecurringStatus(recurringItems);
    return activeWorkspaceId === "all"
      ? allStatuses
      : allStatuses.filter((rs) => rs.item.workspaceId === activeWorkspaceId);
  }, [recurringItems, activeWorkspaceId]);

  const charts = useMemo(
    () => computeChartSeries(transactions, categories, workspaces, period, activeWorkspaceId),
    [transactions, categories, workspaces, period, activeWorkspaceId]
  );

  return {
    ready,
    error,
    workspaces,
    wallets,
    walletBalances,
    totalWalletsBalance,
    categories,
    transactions,
    scopedTransactions,
    counterparties,
    debts,
    debtSettlements,
    budgets,
    recurringItems,
    voiceQueue,
    settings,
    activeWorkspaceId,
    summary,
    debtOverview,
    budgetProgress,
    recurringStatuses,
    charts,
  };
}
