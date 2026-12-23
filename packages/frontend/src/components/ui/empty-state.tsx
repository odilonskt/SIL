import * as React from "react";

import type { LucideIcon } from "lucide-react";

import { AnimatedIcon } from "@/components/ui/animated-icon";
import { Card, CardContent, CardTitle } from "@/components/ui/card";

/** Estado vazio: explica a tela e, se houver, oferece a primeira ação. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  as,
  className,
}: Readonly<{
  icon: LucideIcon;
  title: React.ReactNode;
  description: React.ReactNode;
  action?: React.ReactNode;
  as?: "h2" | "h3";
  className?: string;
}>) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-col items-center gap-2 pt-card text-center">
        <AnimatedIcon icon={icon} className="size-8 text-muted-foreground" />
        <CardTitle as={as} className="leading-snug">
          {title}
        </CardTitle>
        <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
        {action && <div className="mt-2 w-full *:w-full sm:w-auto sm:*:w-auto">{action}</div>}
      </CardContent>
    </Card>
  );
}
