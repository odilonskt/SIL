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
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="white" />
        <path
          d="M33 13c14-5 29 3 29 18 0 3-3 4-5 2-5-5-13-6-24-4Z"
          fill="black"
          stroke="black"
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <circle cx="24" cy="23" r="6.5" fill="black" />
      </mask>
      <path
        d="M25 7c11 0 18 8 18 19 0 14-9 24-22 27l-11 6 2-11C7 43 5 35 5 27 5 16 14 7 25 7Z"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
      <path d="M33 13c14-5 29 3 29 18 0 3-3 4-5 2-5-5-13-6-24-4Z" fill="currentColor" />
      <circle cx="24" cy="23" r="3" fill="currentColor" />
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
