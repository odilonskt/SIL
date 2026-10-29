import { useId } from "react";

import { cn } from "@/lib/utils";

interface BrandLogoProps {
  /** `icon`: só o símbolo. `horizontal`: símbolo + nome em HTML (`label`). */
  variant?: "icon" | "horizontal";
  /** Nome da marca (`Nav.brand`). Na variante `horizontal` é o texto visível; no `icon` é o nome acessível. */
  label?: string;
  className?: string;
  /** Classes do símbolo (tamanho), p.ex. `h-7 w-7`. */
  iconClassName?: string;
}

/**
 * Único ponto de uso da logo (tucano). O SVG é inline para herdar `currentColor`
 * (tema claro/escuro) e as variáveis `--logo-accent` e `--logo-line` de globals.css.
 * Fonte: public/logos/tucano-icon.svg. O nome do produto não faz parte do desenho.
 */
export function BrandLogo({
  variant = "horizontal",
  label,
  className,
  iconClassName = "h-7 w-7",
}: Readonly<BrandLogoProps>) {
  const maskId = useId();
  // Com texto ao lado o símbolo é decorativo; sozinho, ele carrega o nome.
  const decorative = variant === "horizontal" || !label;

  const symbol = (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={cn("shrink-0", iconClassName)}
      {...(decorative
        ? { "aria-hidden": true, focusable: false }
        : { role: "img", "aria-label": label })}
    >
      <mask id={maskId}>
        <rect width="64" height="64" fill="white" />
        <circle cx="31.5" cy="30" r="6.5" fill="black" />
        <path d="M24 22q6-5 13-2" stroke="black" strokeWidth="3" strokeLinecap="round" />
      </mask>
      <circle cx="26" cy="36" r="21" fill="currentColor" mask={`url(#${maskId})`} />
      <circle cx="32.5" cy="30.5" r="3.4" fill="currentColor" />
      <path d="M38 22C50 17 63 21 63 31C63 41 50 47 38 45Z" fill="var(--logo-accent)" />
      <path
        d="M40 35c8 1 16-1 21-5"
        stroke="var(--logo-line)"
        strokeOpacity=".6"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );

  if (variant === "icon") {
    return <span className={cn("inline-flex", className)}>{symbol}</span>;
  }

  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      {symbol}
      <span>{label}</span>
    </span>
  );
}
