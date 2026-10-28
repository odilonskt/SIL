import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Skip link: o primeiro elemento focalizável da página, visível só com foco.
 * Sem hooks nem "use client", para que componentes de servidor o renderizem;
 * o texto já vem traduzido de quem chama (children).
 *
 * O alvo precisa existir na mesma página, para o foco ir até ele ao ativar:
 *   <main id="conteudo-principal" tabIndex={-1} className="focus:outline-none">
 */
export function SkipLink({ className, ...props }: Readonly<Omit<ComponentProps<"a">, "href">>) {
  return (
    <a
      href="#conteudo-principal"
      className={cn(
        // sr-only some com o link sem tirá-lo da árvore de acessibilidade; no foco ele
        // vira absolute (fora do fluxo, sem deslocar layout) no canto inicial.
        "sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50",
        "focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground",
        "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background",
        className
      )}
      {...props}
    />
  );
}
