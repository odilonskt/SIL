"use client";

import { useTranslations } from "next-intl";
import { SiGoogle } from "react-icons/si";

import { buttonVariants } from "@/components/ui/button";
import { getOAuthUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

const providers = [{ provider: "google", label: "Google", Icon: SiGoogle }] as const;

/**
 * Links reais pro fluxo OAuth (redirect de página inteira via Passport no
 * backend) — não são chamadas de API, então são <a>, não onClick com axios.
 *
 * `layout="row"` (padrão): botão compacto, usado no Cadastro.
 * `layout="stacked"`: largura total com "Continuar com …" (Login).
 */
export function OAuthButtons({
  disabled,
  layout = "row",
  onStart,
}: Readonly<{ disabled?: boolean; layout?: "row" | "stacked"; onStart?: () => void }>) {
  const t = useTranslations("Auth.common");
  const stacked = layout === "stacked";
  return (
    <div className={stacked ? "grid gap-2" : "grid grid-cols-1 gap-3"}>
      {providers.map(({ provider, label, Icon }) => (
        <a
          key={provider}
          href={disabled ? undefined : getOAuthUrl(provider)}
          aria-disabled={disabled}
          onClick={onStart}
          className={cn(
            stacked
              ? cn(buttonVariants({ variant: "outline" }), "w-full gap-2")
              : "inline-flex h-11 items-center justify-center gap-2 rounded-md border border-input bg-background text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            disabled && "pointer-events-none opacity-50"
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span>{stacked ? t("continueWith", { provider: label }) : label}</span>
        </a>
      ))}
    </div>
  );
}
