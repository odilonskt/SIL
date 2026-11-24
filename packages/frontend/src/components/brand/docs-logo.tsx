import { useId } from "react";

import { cn } from "@/lib/utils";

interface DocsLogoProps {
  /** Nome da marca (`Nav.brand`). */
  label: string;
  /** Rótulo da área (`Nav.docs`), mostrado no selo ao lado do nome. */
  section: string;
  className?: string;
}

/**
 * Logo da Documentação: um livro aberto (marcador de página) em vez do foguete da marca, para a área de
 * leitura ser reconhecível de relance. SVG inline em `currentColor`, decorativo; o nome está em texto.
 */
export function DocsLogo({ label, section, className }: Readonly<DocsLogoProps>) {
  const clipId = useId();
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg
        viewBox="0 0 32 32"
        fill="none"
        className="h-7 w-7 shrink-0"
        aria-hidden="true"
        focusable="false"
      >
        <clipPath id={clipId}>
          <rect width="32" height="32" rx="8" />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <rect width="32" height="32" fill="currentColor" opacity="0.12" />
          <path
            d="M16 9c-2.4-1.6-5.6-2-9-1.4v14.6c3.4-.6 6.6-.2 9 1.4 2.4-1.6 5.6-2 9-1.4V7.6C21.6 7 18.4 7.4 16 9Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M16 9v14.6" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M20 13h2.6M20 16.5h2.6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      </svg>
      <span className="font-semibold tracking-tight">{label}</span>
      <span className="rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
        {section}
      </span>
    </span>
  );
}
