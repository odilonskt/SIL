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
        "flex items-center gap-2.5 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-card-foreground shadow-sm",
        className,
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
