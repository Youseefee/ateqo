import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ReceiptText, Tag } from "lucide-react";
import type { Category, Transaction, Wallet, Workspace } from "@shared/types";
import { TransactionRow } from "@/components/transactions/TransactionRow";
import { formatCurrency } from "@/utils/format";

export interface ExpenseCategoryGroup {
  categoryId: string;
  name: string;
  amount: number;
  percent: number;
  count: number;
  latestNote?: string;
  transactions: Transaction[];
}

export interface ExpenseCategoryCardsProps {
  transactions: Transaction[];
  categories: Category[];
  workspaces?: Workspace[];
  wallets?: Wallet[];
  title?: string;
  subtitle?: string;
  maxVisible?: number;
  onEditTransaction?: (tx: Transaction) => void;
  onDeleteTransaction?: (tx: Transaction) => void;
  onViewAll?: () => void;
}

interface CardTheme {
  from: string;
  to: string;
  accentText: string;
  badgeBg: string;
}

/**
 * Rich, warm-editorial category palette harmonized with Ateqo's cream canvas (#F6F4EF)
 * and deep forest teal (#16423C) identity.
 */
const CATEGORY_CARD_THEMES: CardTheme[] = [
  { from: "#147A5E", to: "#1C9B77", accentText: "#147A5E", badgeBg: "#E6F5F0" }, // Emerald Teal
  { from: "#5C4FB3", to: "#7466CF", accentText: "#5C4FB3", badgeBg: "#EFEBFB" }, // Editorial Indigo
  { from: "#C98212", to: "#E09B24", accentText: "#A6690B", badgeBg: "#FDF3DF" }, // Warm Ochre Gold
  { from: "#BD3C4B", to: "#D45261", accentText: "#BD3C4B", badgeBg: "#FCEBEE" }, // Terracotta Rose
  { from: "#1B668E", to: "#2680AE", accentText: "#1B668E", badgeBg: "#E8F3F8" }, // Ocean Slate
  { from: "#B85928", to: "#D16F3B", accentText: "#B85928", badgeBg: "#FBF0E8" }, // Burnt Copper
  { from: "#367A4B", to: "#47955F", accentText: "#367A4B", badgeBg: "#EAF5ED" }, // Forest Sage
  { from: "#8A3F6B", to: "#A55182", accentText: "#8A3F6B", badgeBg: "#F6EBF1" }, // Muted Plum
];

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function ExpenseCategoryCards({
  transactions,
  categories,
  workspaces = [],
  wallets = [],
  title = "المصروفات حسب القسم",
  subtitle,
  maxVisible,
  onEditTransaction,
  onDeleteTransaction,
  onViewAll,
}: ExpenseCategoryCardsProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const wsMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);
  const walMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const { groups, totalExpense } = useMemo(() => {
    const map = new Map<
      string,
      { name: string; amount: number; count: number; transactions: Transaction[] }
    >();
    let total = 0;

    for (const tx of transactions) {
      if (tx.type !== "expense") continue;
      const amt = Number(tx.amount) || 0;
      if (amt <= 0) continue;
      total += amt;

      const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
      const key = cat?.id ?? tx.categoryName ?? "other";
      const name = cat?.name ?? tx.categoryName ?? "مصاريف أخرى";
      const existing = map.get(key) ?? { name, amount: 0, count: 0, transactions: [] };
      existing.amount += amt;
      existing.count += 1;
      existing.transactions.push(tx);
      map.set(key, existing);
    }

    const sorted: ExpenseCategoryGroup[] = Array.from(map.entries())
      .map(([categoryId, info]) => {
        const amount = roundMoney(info.amount);
        const latestTx = info.transactions[0];
        return {
          categoryId,
          name: info.name,
          amount,
          percent: total > 0 ? roundMoney((amount / total) * 100) : 0,
          count: info.count,
          latestNote: latestTx?.note || undefined,
          transactions: info.transactions,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    return { groups: sorted, totalExpense: roundMoney(total) };
  }, [transactions, catMap]);

  if (groups.length === 0) {
    return null;
  }

  const visibleGroups =
    !showAll && maxVisible && groups.length > maxVisible
      ? groups.slice(0, maxVisible)
      : groups;

  return (
    <section aria-label={title} className="space-y-3">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="text-lg font-bold text-ink truncate">{title}</h2>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[14px] font-extrabold bg-expense-soft text-expense ateqo-num shrink-0">
            {formatCurrency(totalExpense)}
          </span>
        </div>

        {onViewAll ? (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:text-brand-hover ateqo-transition cursor-pointer shrink-0"
          >
            <span>التقارير</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        ) : subtitle ? (
          <span className="text-[13px] text-ink-muted shrink-0">{subtitle}</span>
        ) : null}
      </div>

      {/* Colored Category Cards Stack */}
      <div className="space-y-2.5">
        {visibleGroups.map((group, idx) => {
          const theme = CATEGORY_CARD_THEMES[idx % CATEGORY_CARD_THEMES.length];
          const isExpanded = expandedId === group.categoryId;
          const pctRounded = Math.max(1, Math.round(group.percent));

          return (
            <div key={group.categoryId} className="space-y-1.5">
              <button
                type="button"
                onClick={() => setExpandedId(isExpanded ? null : group.categoryId)}
                aria-expanded={isExpanded}
                style={{
                  background: `linear-gradient(135deg, ${theme.from} 0%, ${theme.to} 100%)`,
                }}
                className="group relative w-full overflow-hidden rounded-[22px] p-2.5 sm:p-3 text-right shadow-[0_8px_22px_rgba(26,25,22,0.10)] hover:shadow-[0_12px_28px_rgba(26,25,22,0.16)] ateqo-transition active:scale-[0.99] cursor-pointer"
              >
                {/* Subtle translucent geometric arrow/circle watermark */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 260 100"
                  fill="none"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.13]"
                >
                  <circle cx="48" cy="86" r="56" fill="#FFFFFF" />
                  <path
                    d="M115 95L162 28L206 95H115Z"
                    fill="#FFFFFF"
                    fillOpacity="0.65"
                  />
                </svg>

                <div className="relative flex items-center gap-2.5 sm:gap-3.5">
                  {/* Prominent Amount Box (adapts seamlessly in Light & Dark mode) */}
                  <div className="shrink-0 min-w-[104px] sm:min-w-[140px] rounded-[15px] bg-surface px-2.5 sm:px-3.5 py-2 sm:py-3 text-center shadow-[0_4px_14px_rgba(0,0,0,0.14)]">
                    <p className="text-lg sm:text-2xl font-extrabold text-ink ateqo-num leading-tight">
                      {formatCurrency(group.amount)}
                    </p>
                    <span
                      style={{
                        backgroundColor: theme.badgeBg,
                        color: theme.accentText,
                      }}
                      className="mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-extrabold ateqo-num whitespace-nowrap"
                    >
                      {pctRounded}% من الصرف
                    </span>
                  </div>

                  {/* Category Info & Mini Share Bar */}
                  <div className="min-w-0 flex-1 space-y-1.5 text-white">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Tag className="w-4 h-4 text-white/85 shrink-0" />
                      <h3 className="truncate text-[16px] sm:text-[17px] font-bold leading-snug text-white">
                        {group.name}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] sm:text-[13px] font-medium text-white/90">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <ReceiptText className="w-3.5 h-3.5 text-white/80 shrink-0" />
                        <span>
                          {group.count} {group.count === 1 ? "حركة" : group.count === 2 ? "حركتان" : group.count <= 10 ? "حركات" : "حركة"}
                        </span>
                      </span>

                      {group.latestNote && (
                        <span className="truncate max-w-[160px] sm:max-w-[220px] text-white/80">
                          · {group.latestNote}
                        </span>
                      )}
                    </div>

                    {/* Sleek translucent share bar */}
                    <div className="h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-white/25">
                      <div
                        className="h-full rounded-full bg-white/90 transition-[width] duration-500"
                        style={{ width: `${Math.min(100, Math.max(6, pctRounded))}%` }}
                      />
                    </div>
                  </div>

                  {/* Expand Chevron */}
                  <div className="shrink-0 flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white ateqo-transition group-hover:bg-white/25">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronLeft className="w-4 h-4" />
                    )}
                  </div>
                </div>
              </button>

              {/* Inline Expanded Transactions for this Category */}
              {isExpanded && (
                <div className="space-y-2 pt-1 pr-2 border-r-2 border-border-strong animate-ateqo-fade-up">
                  {group.transactions.slice(0, 8).map((tx) => (
                    <TransactionRow
                      key={tx.id}
                      transaction={tx}
                      workspace={wsMap.get(tx.workspaceId)}
                      wallet={walMap.get(tx.walletId)}
                      toWallet={tx.toWalletId ? walMap.get(tx.toWalletId) : undefined}
                      category={tx.categoryId ? catMap.get(tx.categoryId) : undefined}
                      onEdit={onEditTransaction}
                      onDelete={onDeleteTransaction}
                      showDate
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Show More / Less Toggle when capped */}
      {maxVisible && groups.length > maxVisible && (
        <button
          type="button"
          onClick={() => setShowAll((prev) => !prev)}
          className="w-full py-2.5 rounded-xl text-[13px] font-semibold bg-surface hover:bg-surface-muted text-ink-muted hover:text-ink border border-border ateqo-transition cursor-pointer"
        >
          {showAll
            ? "عرض أقل"
            : `عرض كل الأقسام (${groups.length - maxVisible} أقسام أخرى)`}
        </button>
      )}
    </section>
  );
}

export default ExpenseCategoryCards;
