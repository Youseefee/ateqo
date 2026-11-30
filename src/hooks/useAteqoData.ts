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
import { useAteqoBaseData } from "@/context/AteqoDataContext";
import {
  computeBudgetProgress,
  computeChartSeries,
  computeDebtSummaries,
  computeRecurringStatus,
  computeWorkspaceSummary,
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
  includeCharts?: boolean;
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

const EMPTY_CHARTS: ChartSeriesBundle = {
  byCategory: [],
  byWorkspace: [],
  dailyCashflow: [],
};

export function useAteqoData(options: UseAteqoDataOptions = {}): AteqoDataBundle {
  const base = useAteqoBaseData();
  if (!base) {
    throw new Error("useAteqoData must be used inside AteqoDataProvider");
  }

  const {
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
  } = base;

  const hasWorkspaceOverride =
    options.workspaceOverride !== undefined &&
    options.workspaceOverride !== defaultActiveWorkspaceId;

  const activeWorkspaceId = useMemo(() => {
    if (!hasWorkspaceOverride) return defaultActiveWorkspaceId;
    const rawId = options.workspaceOverride!;
    return rawId === "all" ||
      workspaces.length === 0 ||
      workspaces.some((w) => w.id === rawId)
      ? rawId
      : "all";
  }, [hasWorkspaceOverride, options.workspaceOverride, defaultActiveWorkspaceId, workspaces]);

  const period = options.period ?? "month";
  const month = options.month ?? defaultMonthKey;
  const includeCharts = Boolean(options.includeCharts);

  const scopedTransactions = useMemo(() => {
    if (activeWorkspaceId === defaultActiveWorkspaceId) return defaultScopedTransactions;
    return activeWorkspaceId === "all"
      ? transactions
      : transactions.filter((t) => t.workspaceId === activeWorkspaceId);
  }, [activeWorkspaceId, defaultActiveWorkspaceId, defaultScopedTransactions, transactions]);

  const summary = useMemo(() => {
    if (activeWorkspaceId === defaultActiveWorkspaceId && period === "month") {
      return defaultMonthSummary;
    }
    return computeWorkspaceSummary(transactions, activeWorkspaceId, period);
  }, [activeWorkspaceId, defaultActiveWorkspaceId, period, defaultMonthSummary, transactions]);

  const debtOverview = useMemo(() => {
    if (activeWorkspaceId === defaultActiveWorkspaceId) return defaultDebtOverview;
    return computeDebtSummaries(counterparties, debts, debtSettlements, activeWorkspaceId);
  }, [
    activeWorkspaceId,
    defaultActiveWorkspaceId,
    defaultDebtOverview,
    counterparties,
    debts,
    debtSettlements,
  ]);

  const budgetProgress = useMemo(() => {
    if (activeWorkspaceId === defaultActiveWorkspaceId && month === defaultMonthKey) {
      return defaultBudgetProgress;
    }
    const allProgress = computeBudgetProgress(budgets, transactions, month);
    return activeWorkspaceId === "all"
      ? allProgress
      : allProgress.filter(
          (bp) => bp.budget.workspaceId === "all" || bp.budget.workspaceId === activeWorkspaceId
        );
  }, [
    activeWorkspaceId,
    defaultActiveWorkspaceId,
    month,
    defaultMonthKey,
    defaultBudgetProgress,
    budgets,
    transactions,
  ]);

  const recurringStatuses = useMemo(() => {
    if (activeWorkspaceId === defaultActiveWorkspaceId) return defaultRecurringStatuses;
    const allStatuses = computeRecurringStatus(recurringItems);
    return activeWorkspaceId === "all"
      ? allStatuses
      : allStatuses.filter((rs) => rs.item.workspaceId === activeWorkspaceId);
  }, [activeWorkspaceId, defaultActiveWorkspaceId, defaultRecurringStatuses, recurringItems]);

  const charts = useMemo(() => {
    if (!includeCharts) return EMPTY_CHARTS;
    return computeChartSeries(transactions, categories, workspaces, period, activeWorkspaceId);
  }, [includeCharts, transactions, categories, workspaces, period, activeWorkspaceId]);

  return useMemo(
    () => ({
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
    ]
  );
}
