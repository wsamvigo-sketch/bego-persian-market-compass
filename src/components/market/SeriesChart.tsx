import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatDate, formatTime } from "@/lib/format";
import type { RangeKey } from "@/lib/market/types";
import { cn } from "@/lib/utils";

export type ChartRow = { t: number } & Record<string, number>;
export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

/** Time-series chart used on detail, comparison and history pages. Colours follow the theme tokens. */
export function SeriesChart({
  data,
  series,
  range,
  formatValue,
  formatAxis,
  filled = false,
  className,
}: {
  data: ChartRow[];
  series: ChartSeries[];
  range: RangeKey;
  formatValue: (value: number) => string;
  formatAxis: (value: number) => string;
  filled?: boolean;
  className?: string;
}) {
  const gradientId = `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const tick = { fontSize: 11, fill: "var(--muted-foreground)" };
  const formatX = (t: number) => (range === "1d" ? formatTime(t) : formatDate(t));

  return (
    <div dir="ltr" className={cn("h-64 w-full sm:h-80", className)}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 0, left: 8, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={series[0]?.color ?? "var(--chart-1)"}
                stopOpacity={0.22}
              />
              <stop
                offset="100%"
                stopColor={series[0]?.color ?? "var(--chart-1)"}
                stopOpacity={0}
              />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={formatX}
            tick={tick}
            tickLine={false}
            axisLine={false}
            minTickGap={48}
          />
          <YAxis
            orientation="right"
            domain={["auto", "auto"]}
            width={68}
            tickFormatter={formatAxis}
            tick={tick}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as ChartRow | undefined;
              if (!active || !row) return null;
              return (
                <div
                  dir="rtl"
                  className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
                >
                  <div className="mb-1 text-muted-foreground">
                    {formatDate(row.t)}
                    {range === "1d" || range === "1w" ? `، ${formatTime(row.t)}` : ""}
                  </div>
                  {series.map((s) => (
                    <div key={s.key} className="flex items-center gap-2 py-0.5">
                      <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {series.length > 1 && <span>{s.label}</span>}
                      <span className="ms-auto font-semibold">{formatValue(row[s.key] ?? 0)}</span>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          {series.map((s, i) => (
            <Area
              key={s.key}
              dataKey={s.key}
              type="monotone"
              stroke={s.color}
              strokeWidth={2}
              fill={filled && i === 0 ? `url(#${gradientId})` : "transparent"}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 4 }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
