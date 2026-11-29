import { useMemo, useState } from "react";
import { BarChart3, TrendingDown, TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CashflowPoint } from "@/db/calculations";
import { formatCurrency } from "@/utils/format";

export interface CashflowAreaChartProps {
  data: CashflowPoint[];
}

type ViewMode = "bars" | "net";

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/**
 * Pads sparse datasets (1-4 active days) to a clean 7-day timeline ending on the latest
 * recorded day so the chart never renders a single lonely floating dot.
 */
function buildDisplaySeries(data: CashflowPoint[]): CashflowPoint[] {
  if (data.length >= 5) return data;
  if (data.length === 0) return [];

  const byDate = new Map(data.map((pt) => [pt.date, pt]));
  const lastDateStr = data[data.length - 1].date;
  const [y, m, d] = lastDateStr.split("-").map(Number);
  const anchor = new Date(y || new Date().getFullYear(), (m || 1) - 1, d || 1);

  const series: CashflowPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(anchor);
    dt.setDate(anchor.getDate() - offset);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    const iso = `${yyyy}-${mm}-${dd}`;
    const existing = byDate.get(iso);
    series.push(
      existing ?? {
        date: iso,
        label: `${dd}/${mm}`,
        income: 0,
        expense: 0,
        net: 0,
      }
    );
  }
  return series;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{
    name?: string;
    value?: number;
    payload?: CashflowPoint;
  }>;
}

function CashflowTooltip({ active, label, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div
      dir="rtl"
      className="rounded-2xl border border-border bg-surface px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.22)] space-y-1.5 text-[13px]"
    >
      <p className="font-bold text-ink border-b border-border/80 pb-1 tabular-nums">
        يوم {label}
      </p>
      <div className="flex items-center justify-between gap-5">
        <span className="text-ink-muted">الداخل</span>
        <span className="font-extrabold text-income ateqo-num">
          {formatCurrency(point.income)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-5">
        <span className="text-ink-muted">الخارج</span>
        <span className="font-extrabold text-expense ateqo-num">
          {formatCurrency(point.expense)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-5 border-t border-border/70 pt-1">
        <span className="font-semibold text-ink">الصافي</span>
        <span
          className={`font-extrabold ateqo-num ${
            point.net > 0 ? "text-income" : point.net < 0 ? "text-expense" : "text-ink-muted"
          }`}
        >
          {formatCurrency(point.net, { showSign: point.net !== 0 })}
        </span>
      </div>
    </div>
  );
}

export function CashflowAreaChart({ data }: CashflowAreaChartProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("bars");

  const stats = useMemo(() => {
    const totalIncome = roundMoney(data.reduce((s, p) => s + p.income, 0));
    const totalExpense = roundMoney(data.reduce((s, p) => s + p.expense, 0));
    const net = roundMoney(totalIncome - totalExpense);
    const totalFlow = totalIncome + totalExpense;
    const incomePct = totalFlow > 0 ? Math.round((totalIncome / totalFlow) * 100) : 0;
    const expensePct = totalFlow > 0 ? 100 - incomePct : 0;

    const peakExpenseDay = data.reduce<CashflowPoint | null>(
      (best, cur) => (!best || cur.expense > best.expense ? cur : best),
      null
    );
    const peakIncomeDay = data.reduce<CashflowPoint | null>(
      (best, cur) => (!best || cur.income > best.income ? cur : best),
      null
    );
    const activeExpenseDays = data.filter((p) => p.expense > 0).length;
    const avgDailyExpense =
      activeExpenseDays > 0 ? roundMoney(totalExpense / activeExpenseDays) : 0;

    return {
      totalIncome,
      totalExpense,
      net,
      incomePct,
      expensePct,
      peakExpenseDay,
      peakIncomeDay,
      avgDailyExpense,
    };
  }, [data]);

  const displayData = useMemo(() => buildDisplaySeries(data), [data]);

  if (data.length === 0) {
    return (
      <div className="ateqo-card p-5">
        <h2 className="text-[15px] font-bold text-ink">حركة التدفق المالي اليومي</h2>
        <div className="flex h-48 flex-col items-center justify-center text-center">
          <p className="text-[15px] font-medium text-ink">مفيش حركة مالية في الفترة المختارة</p>
          <p className="mt-1 text-[13px] text-ink-muted">هنا هتتابع الإيرادات والمصاريف يوم بيوم</p>
        </div>
      </div>
    );
  }

  const isUp = stats.net >= 0;

  return (
    <div className="ateqo-card p-5 space-y-5 animate-ateqo-card">
      {/* Header + View Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-ink">حركة التدفق المالي (طالع ولا نازل؟)</h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                isUp ? "bg-income-soft text-income" : "bg-expense-soft text-expense"
              }`}
            >
              {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              <span>{isUp ? "طالع ↑" : "نازل ↓"}</span>
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            مقارنة واضحة للداخل والخارج على مدار الأيام
          </p>
        </div>

        {/* Mode Toggle: Bars vs Net Curve */}
        <div className="inline-flex rounded-xl bg-surface-muted p-1 border border-border/70">
          <button
            type="button"
            onClick={() => setViewMode("bars")}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12px] font-bold ateqo-transition cursor-pointer ${
              viewMode === "bars"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>أعمدة يومية</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("net")}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12px] font-bold ateqo-transition cursor-pointer ${
              viewMode === "net"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>خط الصافي</span>
          </button>
        </div>
      </div>

      {/* Visual Balance Tug-of-War Gauge (Always looks rich even with 1 day of data!) */}
      <div className="rounded-2xl bg-surface-muted/65 border border-border/80 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[13px]">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-income" />
            <span className="font-semibold text-ink-muted">الداخل</span>
            <span className="text-base font-extrabold text-income ateqo-num">
              {formatCurrency(stats.totalIncome)}
            </span>
            <span className="text-[12px] font-bold text-income/85 ateqo-num">
              ({stats.incomePct}%)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[12px] font-bold text-expense/85 ateqo-num">
              ({stats.expensePct}%)
            </span>
            <span className="text-base font-extrabold text-expense ateqo-num">
              {formatCurrency(stats.totalExpense)}
            </span>
            <span className="font-semibold text-ink-muted">الخارج</span>
            <span className="h-2.5 w-2.5 rounded-full bg-expense" />
          </div>
        </div>

        <div className="h-3.5 w-full overflow-hidden rounded-full bg-surface flex gap-0.5 p-0.5 border border-border/60">
          {stats.incomePct > 0 && (
            <div
              style={{ width: `${stats.incomePct}%` }}
              className="h-full rounded-full bg-gradient-to-r from-[#147A5E] to-[#34D399] transition-[width] duration-500"
            />
          )}
          {stats.expensePct > 0 && (
            <div
              style={{ width: `${stats.expensePct}%` }}
              className="h-full rounded-full bg-gradient-to-r from-[#BD3C4B] to-[#FB7185] transition-[width] duration-500"
            />
          )}
        </div>
      </div>

      {/* Main Chart Area */}
      <div className="h-60 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          {viewMode === "bars" ? (
            <BarChart
              data={displayData}
              margin={{ top: 10, right: 8, left: 0, bottom: 4 }}
              barGap={6}
            >
              <defs>
                <linearGradient id="ateqoIncomeBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34D399" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#147A5E" stopOpacity={0.85} />
                </linearGradient>
                <linearGradient id="ateqoExpenseBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FB7185" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#BD3C4B" stopOpacity={0.85} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="4 4"
                stroke="var(--color-border)"
                strokeOpacity={0.5}
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{
                  fill: "var(--color-ink-muted)",
                  fontSize: 12,
                  fontFamily: '"Satoshi", "Alexandria", sans-serif',
                  fontWeight: 600,
                }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{
                  fill: "var(--color-ink-subtle)",
                  fontSize: 12,
                  fontFamily: '"Satoshi", "Alexandria", sans-serif',
                }}
                axisLine={false}
                tickLine={false}
                width={52}
                tickFormatter={(v: number) =>
                  formatCurrency(v, { compact: true, withCurrency: false })
                }
              />
              <Tooltip
                cursor={{ fill: "var(--color-surface-muted)", opacity: 0.45, radius: 10 }}
                content={<CashflowTooltip />}
              />
              <Bar
                dataKey="income"
                name="income"
                fill="url(#ateqoIncomeBarGrad)"
                radius={[10, 10, 4, 4]}
                maxBarSize={32}
              />
              <Bar
                dataKey="expense"
                name="expense"
                fill="url(#ateqoExpenseBarGrad)"
                radius={[10, 10, 4, 4]}
                maxBarSize={32}
              />
            </BarChart>
          ) : (
            <AreaChart
              data={displayData}
              margin={{ top: 10, right: 8, left: 0, bottom: 4 }}
            >
              <defs>
                <linearGradient id="ateqoNetAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={isUp ? "#34D399" : "#FB7185"}
                    stopOpacity={0.32}
                  />
                  <stop
                    offset="95%"
                    stopColor={isUp ? "#147A5E" : "#BD3C4B"}
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="4 4"
                stroke="var(--color-border)"
                strokeOpacity={0.5}
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{
                  fill: "var(--color-ink-muted)",
                  fontSize: 12,
                  fontFamily: '"Satoshi", "Alexandria", sans-serif',
                  fontWeight: 600,
                }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{
                  fill: "var(--color-ink-subtle)",
                  fontSize: 12,
                  fontFamily: '"Satoshi", "Alexandria", sans-serif',
                }}
                axisLine={false}
                tickLine={false}
                width={52}
                tickFormatter={(v: number) =>
                  formatCurrency(v, { compact: true, withCurrency: false })
                }
              />
              <Tooltip content={<CashflowTooltip />} />
              <Area
                type="monotone"
                dataKey="net"
                name="net"
                stroke={isUp ? "#34D399" : "#FB7185"}
                strokeWidth={3}
                fillOpacity={1}
                fill="url(#ateqoNetAreaGrad)"
                dot={{ r: 4.5, strokeWidth: 2, fill: "var(--color-surface)" }}
                activeDot={{ r: 6.5 }}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Bottom 3 Insight Chips */}
      <div className="grid grid-cols-3 gap-2.5 border-t border-border/80 pt-3.5 text-center">
        <div className="rounded-xl bg-surface-muted/55 p-2.5">
          <p className="text-[11px] font-semibold text-ink-muted">أعلى يوم دخل</p>
          <p className="mt-1 text-sm sm:text-base font-extrabold text-income ateqo-num">
            {stats.peakIncomeDay && stats.peakIncomeDay.income > 0
              ? formatCurrency(stats.peakIncomeDay.income)
              : "0 ج.م"}
          </p>
          {stats.peakIncomeDay && stats.peakIncomeDay.income > 0 && (
            <p className="text-[11px] text-ink-subtle tabular-nums">
              يوم {stats.peakIncomeDay.label}
            </p>
          )}
        </div>

        <div className="rounded-xl bg-surface-muted/55 p-2.5">
          <p className="text-[11px] font-semibold text-ink-muted">أعلى يوم صرف</p>
          <p className="mt-1 text-sm sm:text-base font-extrabold text-expense ateqo-num">
            {stats.peakExpenseDay && stats.peakExpenseDay.expense > 0
              ? formatCurrency(stats.peakExpenseDay.expense)
              : "0 ج.م"}
          </p>
          {stats.peakExpenseDay && stats.peakExpenseDay.expense > 0 && (
            <p className="text-[11px] text-ink-subtle tabular-nums">
              يوم {stats.peakExpenseDay.label}
            </p>
          )}
        </div>

        <div className="rounded-xl bg-surface-muted/55 p-2.5">
          <p className="text-[11px] font-semibold text-ink-muted">متوسط الصرف اليومي</p>
          <p className="mt-1 text-sm sm:text-base font-extrabold text-ink ateqo-num">
            {formatCurrency(stats.avgDailyExpense)}
          </p>
          <p className="text-[11px] text-ink-subtle">في أيام الصرف</p>
        </div>
      </div>
    </div>
  );
}

export default CashflowAreaChart;
