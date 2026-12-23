"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** Arquivo próprio para o `recharts` ficar fora do JS inicial (importado com `next/dynamic`). */
export function ClicksChart({
  data,
  rtl,
  clicksLabel,
}: {
  readonly data: readonly { label: string; clicks: number }[];
  readonly rtl: boolean;
  readonly clicksLabel: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={192}>
      <AreaChart data={[...data]} accessibilityLayer={false}>
        <XAxis dataKey="label" reversed={rtl} tick={{ fontSize: 12 }} />
        <YAxis
          width={40}
          allowDecimals={false}
          orientation={rtl ? "right" : "left"}
          tick={{ fontSize: 12 }}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "var(--background)",
            border: "1px solid var(--border)",
            borderRadius: "8px",
            direction: rtl ? "rtl" : "ltr",
          }}
          formatter={(value) => [value, clicksLabel]}
        />
        <Area
          dataKey="clicks"
          stroke="var(--chart-1)"
          strokeWidth={3}
          fill="var(--chart-1)"
          fillOpacity={0.15}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
