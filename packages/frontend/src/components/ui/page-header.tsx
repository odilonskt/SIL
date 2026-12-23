import * as React from "react";

import { cn } from "@/lib/utils";

/** Descrição curta e no máximo uma ação principal. Sem título: o h1 é do DashboardShell. */
export function PageHeader({
  description,
  action,
  className,
}: Readonly<{ description: React.ReactNode; action?: React.ReactNode; className?: string }>) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
      {action && <div className="shrink-0 *:w-full sm:*:w-auto">{action}</div>}
    </div>
  );
}
