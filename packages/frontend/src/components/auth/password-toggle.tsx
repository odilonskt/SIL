import { Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";

export function PasswordToggle({
  shown,
  onToggle,
  showLabel,
  hideLabel,
}: Readonly<{
  shown: boolean;
  onToggle: () => void;
  showLabel: string;
  hideLabel: string;
}>): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={shown ? hideLabel : showLabel}
      aria-pressed={shown}
      className="absolute end-1 top-1/2 -translate-y-1/2 text-muted-foreground"
      onClick={onToggle}
    >
      {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </Button>
  );
}
