import { BrandLogo } from "@/components/brand/brand-logo";
import { cn } from "@/lib/utils";

interface AuthBrandProps {
  /** Nome da marca (`Nav.brand`). */
  label: string;
  /** Frase curta sob o nome (`Nav.brandTagline`); some abaixo de `sm` para não competir com o formulário. */
  tagline?: string;
  className?: string;
}

/**
 * Logo de destaque do Login/Cadastro: símbolo num selo `bg-primary`, nome em peso forte e frase de marca.
 * O símbolo é decorativo (o nome está em texto) e inclina de leve no hover/foco do link que o envolve
 * (`group`), só com `motion-safe`.
 */
export function AuthBrand({ label, tagline, className }: Readonly<AuthBrandProps>) {
  return (
    <span className={cn("group inline-flex items-center gap-3", className)}>
      <span className="inline-flex rounded-xl bg-primary p-2 text-primary-foreground transition-transform duration-300 ease-out motion-safe:group-hover:-rotate-6 motion-safe:group-focus-visible:-rotate-6">
        <BrandLogo variant="icon" iconClassName="h-7 w-7" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-xl font-bold tracking-tight">{label}</span>
        {tagline ? (
          <span className="hidden text-xs text-muted-foreground sm:block">{tagline}</span>
        ) : null}
      </span>
    </span>
  );
}
