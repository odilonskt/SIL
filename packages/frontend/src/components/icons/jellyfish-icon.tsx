import type { SVGProps } from "react";

/**
 * Ícone de logo da marca (água-viva), no mesmo estilo dos ícones do
 * lucide-react já usados no resto do app (stroke, viewBox 24x24).
 */
export function JellyfishIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M4 11a8 8 0 0 1 16 0c0 1-1 1.5-2 1.5H6c-1 0-2-.5-2-1.5Z" />
      <path d="M7 14c0 2-1 3-1 5" />
      <path d="M11 14c0 2 .5 3.5 0 6" />
      <path d="M14 14c0 2 1 3 .5 5.5" />
      <path d="M17 14c0 2 1 2.5 1.5 4.5" />
    </svg>
  );
}
