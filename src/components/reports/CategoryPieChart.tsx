import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { CategoryChartDatum } from "@/db/calculations";
import { formatCurrency } from "@/utils/format";

export interface CategoryPieChartProps {
  data: CategoryChartDatum[];
}

const EDITORIAL_PALETTE = [
  "#147A5E",
  "#5C4FB3",
  "#C98212",
  "#BD3C4B",
  "#1B668E",
  "#B85928",
  "#367A4B",
  "#8A3F6B",
];

export function CategoryPieChart({ data }: CategoryPieChartProps) {
  const total = data.reduce((sum, item) => sum + item.amount, 0);

  if (data.length === 0 || total <= 0) {
    return (
      <div className="ateqo-card p-5">
        <h2 className="text-[15px] font-bold text-ink">توزيع المصاريف حسب التصنيف</h2>
        <div className="flex h-48 flex-col items-center justify-center text-center">
          <p className="text-[15px] font-medium text-ink">مفيش مصاريف مسجلة في الفترة دي</p>
          <p className="mt-1 text-[13px] text-ink-muted">
            أول ما تسجّل مصروف هيظهر هنا التوزيع تلقائياً
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ateqo-card p-5">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-bold text-ink">توزيع المصاريف حسب التصنيف</h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">إجمالي المصاريف في الفترة المختارة</p>
        </div>
        <span className="shrink-0 whitespace-nowrap text-lg font-bold text-ink tabular-nums">
          {formatCurrency(total)}
        </span>
      </div>

      <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-[200px_1fr]">
        <div className="h-56 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="amount"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={86}
                paddingAngle={2.5}
                stroke="#FFFFFF"
                strokeWidth={2}
              >
                {data.map((entry, idx) => (
                  <Cell
                    key={entry.categoryId}
                    fill={EDITORIAL_PALETTE[idx % EDITORIAL_PALETTE.length]}
                  />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E6E1D6",
                  borderRadius: "14px",
                  color: "#1A1916",
                  boxShadow: "0 10px 28px rgba(26,25,22,0.10)",
                  fontSize: "13px",
                  fontFamily: '"Alexandria", sans-serif',
                  direction: "rtl",
                }}
                formatter={(value: number | string) => [
                  formatCurrency(Number(value) || 0),
                  "المصروف",
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Arabic Legend with hairline dividers */}
        <div className="max-h-56 divide-y divide-border/70 overflow-y-auto pl-1">
          {data.map((item, idx) => {
            const swatch = EDITORIAL_PALETTE[idx % EDITORIAL_PALETTE.length];
            return (
              <div
                key={item.categoryId}
                className="flex items-center justify-between gap-2 py-2.5 text-[13px] first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: swatch }}
                  />
                  <span className="truncate font-semibold text-ink">{item.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                  <span className="font-bold text-ink">{formatCurrency(item.amount)}</span>
                  <span className="min-w-[2.5rem] text-left font-medium text-ink-muted">
                    {Math.round(item.percent)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default CategoryPieChart;
