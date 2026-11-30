import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { WorkspaceChartDatum } from "@/db/calculations";
import { formatCurrency } from "@/utils/format";

export interface WorkspaceBarChartProps {
  data: WorkspaceChartDatum[];
}

export function WorkspaceBarChart({ data }: WorkspaceBarChartProps) {
  const hasAny = data.some((d) => d.income > 0 || d.expense > 0);

  if (!hasAny) {
    return (
      <div className="ateqo-card p-5">
        <h2 className="text-[15px] font-bold text-ink">مقارنة المساحات</h2>
        <div className="flex h-40 flex-col items-center justify-center text-center">
          <p className="text-[14px] font-medium text-ink-muted">مفيش بيانات للمقارنة</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ateqo-card p-4 sm:p-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-ink">مقارنة المساحات</h2>
        <div className="flex items-center gap-4 text-[13px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-income">
            <span className="h-2.5 w-2.5 rounded-full bg-income" />
            إيرادات
          </span>
          <span className="inline-flex items-center gap-1.5 text-expense">
            <span className="h-2.5 w-2.5 rounded-full bg-expense" />
            مصاريف
          </span>
        </div>
      </div>

      <div className="h-60 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" strokeOpacity={0.65} vertical={false} />
            <XAxis
              dataKey="name"
              stroke="var(--color-border)"
              tick={{
                fill: "var(--color-ink-muted)",
                fontSize: 13,
                fontFamily: '"Alexandria", sans-serif',
              }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              stroke="var(--color-border)"
              tick={{
                fill: "var(--color-ink-muted)",
                fontSize: 13,
                fontFamily: '"Satoshi", "Alexandria", sans-serif',
              }}
              axisLine={false}
              tickLine={false}
              width={56}
              tickFormatter={(v: number) =>
                formatCurrency(v, { compact: true, withCurrency: false })
              }
            />
            <Tooltip
              cursor={{ fill: "var(--color-surface-muted)", opacity: 0.45 }}
              contentStyle={{
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "14px",
                color: "var(--color-ink)",
                boxShadow: "0 12px 30px rgba(0,0,0,0.16)",
                fontSize: "13px",
                fontFamily: '"Alexandria", sans-serif',
                direction: "rtl",
              }}
              itemStyle={{ color: "var(--color-ink)" }}
              formatter={(value: number | string, name: string) => [
                formatCurrency(Number(value) || 0),
                name === "income" ? "إيرادات" : "مصاريف",
              ]}
            />
            <Bar
              dataKey="income"
              name="income"
              fill="#157A4B"
              radius={[8, 8, 0, 0]}
              maxBarSize={36}
            />
            <Bar
              dataKey="expense"
              name="expense"
              fill="#C23B48"
              radius={[8, 8, 0, 0]}
              maxBarSize={36}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default WorkspaceBarChart;
