import {
  Area,
  AreaChart,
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

export function CashflowAreaChart({ data }: CashflowAreaChartProps) {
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

  return (
    <div className="ateqo-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-bold text-ink">حركة التدفق المالي اليومي</h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">مقارنة الداخل والخارج على مدار الأيام</p>
        </div>
        <div className="flex items-center gap-4 text-[13px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-income">
            <span className="h-2.5 w-2.5 rounded-full bg-income" />
            الداخل
          </span>
          <span className="inline-flex items-center gap-1.5 text-expense">
            <span className="h-2.5 w-2.5 rounded-full bg-expense" />
            الخارج
          </span>
        </div>
      </div>

      <div className="h-64 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
            <defs>
              <linearGradient id="ateqoIncomeGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#157A4B" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#157A4B" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="ateqoExpenseGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#C23B48" stopOpacity={0.18} />
                <stop offset="95%" stopColor="#C23B48" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E9E4DA" vertical={false} />
            <XAxis
              dataKey="label"
              stroke="#E9E4DA"
              tick={{
                fill: "#5E5A52",
                fontSize: 13,
                fontFamily: '"IBM Plex Sans Arabic", sans-serif',
              }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              stroke="#E9E4DA"
              tick={{
                fill: "#5E5A52",
                fontSize: 13,
                fontFamily: '"IBM Plex Sans Arabic", sans-serif',
              }}
              axisLine={false}
              tickLine={false}
              width={56}
              tickFormatter={(v: number) =>
                formatCurrency(v, { compact: true, withCurrency: false })
              }
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#FFFFFF",
                border: "1px solid #E6E1D6",
                borderRadius: "14px",
                color: "#1A1916",
                boxShadow: "0 10px 28px rgba(26,25,22,0.10)",
                fontSize: "13px",
                fontFamily: '"IBM Plex Sans Arabic", sans-serif',
                direction: "rtl",
              }}
              formatter={(value: number | string, name: string) => [
                formatCurrency(Number(value) || 0),
                name === "income" ? "الداخل (إيرادات)" : "الخارج (مصاريف)",
              ]}
            />
            <Area
              type="monotone"
              dataKey="income"
              name="income"
              stroke="#157A4B"
              strokeWidth={2.25}
              fillOpacity={1}
              fill="url(#ateqoIncomeGrad)"
            />
            <Area
              type="monotone"
              dataKey="expense"
              name="expense"
              stroke="#C23B48"
              strokeWidth={2.25}
              fillOpacity={1}
              fill="url(#ateqoExpenseGrad)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default CashflowAreaChart;
