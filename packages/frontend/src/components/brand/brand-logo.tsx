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
 * Único ponto de uso da logo (SIL). O SVG é inline para herdar `currentColor`
 * (tema claro/escuro). Fonte: public/logos/sil/sil-icon.svg. O nome do produto não faz parte do desenho.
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
        <path d="M41 14c3 6 3 13 0 20" stroke="black" strokeWidth="2" strokeLinecap="round" />
        <path d="M47 27c5-.5 10 .5 14 3" stroke="black" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="37" cy="22" r="2.4" fill="black" />
        <path d="M22 27c8 3 12 10 10 21" stroke="black" strokeWidth="2" strokeLinecap="round" />
      </mask>
      <g fill="currentColor" mask={`url(#${maskId})`} transform="rotate(-8 32 32)">
        <path d="M28 12c10-2 15 4 15 13 0 10-6 19-16 25l-8 9-4-2 4-10C12 39 15 19 28 12Z" />
        <path d="M40 15c9-5 20-1 22 11-4 3-12 4-22 3Z" />
      </g>
      <path d="M12 57q18-6 38 0" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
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
