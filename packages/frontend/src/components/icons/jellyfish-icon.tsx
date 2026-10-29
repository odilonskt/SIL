import type { SVGProps } from "react";

/**
 * Ícone de logo da marca (tucano, de public/logos/sil/sil-icon.svg). O nome
 * JellyfishIcon é legado: mantido para não alterar os importadores.
 */
export function JellyfishIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <mask id="sil-cut">
        <rect width="64" height="64" fill="#fff" />
        <path d="M41 14c3 6 3 13 0 20" stroke="#000" strokeWidth={2} strokeLinecap="round" />
        <path d="M47 27c5-.5 10 .5 14 3" stroke="#000" strokeWidth={1.6} strokeLinecap="round" />
        <circle cx="37" cy="22" r="2.4" fill="#000" />
        <path d="M22 27c8 3 12 10 10 21" stroke="#000" strokeWidth={2} strokeLinecap="round" />
      </mask>
      <g fill="currentColor" mask="url(#sil-cut)" transform="rotate(-8 32 32)">
        <path d="M28 12c10-2 15 4 15 13 0 10-6 19-16 25l-8 9-4-2 4-10C12 39 15 19 28 12Z" />
        <path d="M40 15c9-5 20-1 22 11-4 3-12 4-22 3Z" />
      </g>
      <path d="M12 57q18-6 38 0" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}
