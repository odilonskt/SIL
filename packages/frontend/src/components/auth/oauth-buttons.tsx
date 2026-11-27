import { SiFacebook, SiGoogle } from "react-icons/si";

import { buttonVariants } from "@/components/ui/button";
import { getOAuthUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Ícone oficial de 4 quadrados da Microsoft (não disponível no simple-icons). */
function MicrosoftIcon({ className }: Readonly<{ className?: string }>) {
  return (
    <svg className={className} viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

const providers = [
  { provider: "google", label: "Google", Icon: SiGoogle },
  { provider: "microsoft", label: "Microsoft", Icon: MicrosoftIcon },
  { provider: "meta", label: "Meta", Icon: SiFacebook },
] as const;

/**
 * Links reais pro fluxo OAuth (redirect de página inteira via Passport no
 * backend) — não são chamadas de API, então são <a>, não onClick com axios.
 *
 * `layout="row"` (padrão): grade de 3 colunas, usada no Cadastro.
 * `layout="stacked"`: botões `outline` de largura total, um por linha (Login).
 */
export function OAuthButtons({
  disabled,
  layout = "row",
}: Readonly<{
  disabled?: boolean;
  layout?: "row" | "stacked";
}>) {
  const stacked = layout === "stacked";
  return (
    <div className={stacked ? "grid gap-2" : "grid grid-cols-3 gap-3"}>
      {providers.map(({ provider, label, Icon }) => (
        <a
          key={provider}
          href={disabled ? undefined : getOAuthUrl(provider)}
          aria-disabled={disabled}
          className={cn(
            stacked
              ? cn(buttonVariants({ variant: "outline" }), "w-full gap-2")
              : "inline-flex h-11 items-center justify-center gap-2 rounded-md border border-input bg-background text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            disabled && "pointer-events-none opacity-50"
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          {stacked ? (
            <span>Continuar com {label}</span>
          ) : (
            <span className="sr-only sm:not-sr-only">{label}</span>
          )}
        </a>
      ))}
    </div>
  );
}
