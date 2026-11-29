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
        <h2 className="text-[15px] font-bold text-ink">مقارنة المساحات (إيراد مقابل مصروف)</h2>
        <div className="flex h-48 flex-col items-center justify-center text-center">
          <p className="text-[15px] font-medium text-ink">لا توجد حركات كافية للمقارنة</p>
          <p className="mt-1 text-[13px] text-ink-muted">
            سجّل معاملات في شخصي أو العيلة أو المحل
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ateqo-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-bold text-ink">مقارنة المساحات</h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            الإيرادات مقابل المصاريف في كل مساحة
          </p>
        </div>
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
            <CartesianGrid strokeDasharray="3 3" stroke="#E9E4DA" vertical={false} />
            <XAxis
              dataKey="name"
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
              cursor={{ fill: "rgba(22, 66, 60, 0.05)" }}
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
