export interface BarListItem {
  readonly key: string;
  readonly label: string;
  readonly value: number;
}

/**
 * Lista de barras com texto (rótulo, valor e percentual): o dado fica legível sem a barra, que é decorativa.
 * Só tokens de cor (`bg-primary`, `bg-muted`).
 */
export function BarList({
  items,
  locale,
}: Readonly<{ items: readonly BarListItem[]; locale: string }>): React.JSX.Element {
  const total = items.reduce((acc, item) => acc + item.value, 0);
  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const percentage = total > 0 ? (item.value / total) * 100 : 0;
        return (
          <li key={item.key} className="space-y-1">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">{item.label}</span>
              <span className="text-end">
                <span className="font-semibold">{item.value.toLocaleString(locale)}</span>{" "}
                <span className="text-xs text-muted-foreground">{percentage.toFixed(1)}%</span>
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted" aria-hidden="true">
              <div className="h-2 rounded-full bg-primary" style={{ width: `${percentage}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
