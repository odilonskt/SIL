import { cn } from "@/lib/utils";
import type { IconType } from "react-icons";
import type { LucideIcon } from "lucide-react";

interface IntegrationBadgeProps {
  icon: IconType | LucideIcon;
  label: string;
  className?: string;
}

export function IntegrationBadge({
  icon: Icon,
  label,
  className,
}: IntegrationBadgeProps) {
  return (
    <div
      className={cn(
        "flex w-40 flex-col items-center gap-3 rounded-2xl border border-border bg-card px-4 py-5 text-center shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md",
        className,
      )}
    >
      <Icon className="h-8 w-8 text-foreground" aria-hidden="true" />
      <span className="text-sm font-medium text-card-foreground">
        {label}
      </span>
    </div>
  );
}
