import { SiGoogle } from "react-icons/si";

import { getOAuthUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

const providers = [{ provider: "google", label: "Google", Icon: SiGoogle }] as const;

/**
 * Links reais pro fluxo OAuth (redirect de página inteira via Passport no
 * backend) — não são chamadas de API, então são <a>, não onClick com axios.
 */
export function OAuthButtons({ disabled }: Readonly<{ disabled?: boolean }>) {
  return (
    <div className="grid grid-cols-1 gap-3">
      {providers.map(({ provider, label, Icon }) => (
        <a
          key={provider}
          href={disabled ? undefined : getOAuthUrl(provider)}
          aria-disabled={disabled}
          className={cn(
            "inline-flex h-11 items-center justify-center gap-2 rounded-md border border-input bg-background text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            disabled && "pointer-events-none opacity-50"
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span>{label}</span>
        </a>
      ))}
    </div>
  );
}
