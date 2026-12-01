"use client";

import type { ReactElement } from "react";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface HoverHintProps {
  /** Texto curto que explica o que o botão faz e o efeito dele. Abre com hover e com foco de teclado. */
  readonly text: string;
  readonly children: ReactElement;
}

/**
 * Dica ao passar o mouse (ou focar com teclado) num controle. O Radix liga a dica ao controle via aria-describedby,
 * então leitor de tela também a anuncia. Não use em controle desabilitado: ele não recebe o foco nem o hover.
 */
export function HoverHint({ text, children }: Readonly<HoverHintProps>): React.JSX.Element {
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs text-left leading-snug">
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
