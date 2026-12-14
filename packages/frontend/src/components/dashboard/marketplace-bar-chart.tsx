"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface MarketplaceBarDatum {
  readonly marketplace: string;
  readonly cliques: number;
}

interface MarketplaceBarChartProps {
  readonly data: readonly MarketplaceBarDatum[];
  readonly clicksLabel: string;
}

/**
 * Barras de cliques por marketplace. Fica num arquivo próprio para o `recharts` sair do JS inicial do
 * painel: `MarketplaceBreakdown` importa este componente com `next/dynamic`.
 */
export function MarketplaceBarChart({
  data,
  clicksLabel,
}: MarketplaceBarChartProps): React.JSX.Element {
  return (
    <ResponsiveContainer width="100%" height={192}>
      <BarChart data={[...data]}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--muted)" />
        <XAxis dataKey="marketplace" tick={{ fontSize: 12 }} interval="preserveStartEnd" />
        <YAxis width={40} allowDecimals={false} tick={{ fontSize: 12 }} />
        <Tooltip
          contentStyle={{
            backgroundColor: "var(--background)",
            border: "1px solid var(--border)",
            borderRadius: "8px",
          }}
          formatter={(value) => [value, clicksLabel]}
        />
        <Bar dataKey="cliques" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
