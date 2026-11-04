import { type ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

interface MarqueeProps extends ComponentPropsWithoutRef<"div"> {
  className?: string;
  reverse?: boolean;
  pauseOnHover?: boolean;
  children: React.ReactNode;
  vertical?: boolean;
  repeat?: number;
  /**
   * Cópias extras `inert` (padrão seguro: sem foco, clique nem hover). Desligue só se o conteúdo não tiver nada
   * focável ou clicável e precisar reagir ao ponteiro; elas continuam `aria-hidden`.
   */
  inertCopies?: boolean;
}

/**
 * Faixa contínua (Magic UI), CSS puro. Duplica o conteúdo `repeat` vezes para o
 * loop. Só a primeira cópia é exposta a leitores de tela e à ordem de tab (as outras: `aria-hidden` e, por
 * padrão, `inert`). Em movimento reduzido a primeira cópia encolhe até a largura da faixa, quebra linha e
 * mostra cada item uma vez; as outras somem (`motion-reduce:hidden`) e nenhum item fica escondido por overflow.
 */
export function Marquee({
  className,
  reverse = false,
  pauseOnHover = false,
  children,
  vertical = false,
  repeat = 3,
  inertCopies = true,
  ...props
}: Readonly<MarqueeProps>) {
  return (
    <div
      {...props}
      className={cn(
        "group flex gap-(--gap) overflow-hidden p-2 [--duration:40s] [--gap:1.5rem] motion-reduce:overflow-visible",
        {
          "flex-row": !vertical,
          "flex-col": vertical,
        },
        className
      )}
    >
      {Array.from({ length: repeat }).map((_, i) => (
        <div
          key={i}
          aria-hidden={i === 0 ? undefined : true}
          {...(i === 0 || !inertCopies ? {} : { inert: true })}
          className={cn("flex shrink-0 justify-around gap-(--gap)", {
            // rtl: as cópias ancoram na direita, então o loop anda para o lado oposto (--marquee-dir no keyframe).
            // motion-reduce:shrink: sem ele o shrink-0 mantém a largura do conteúdo e o flex-wrap nunca quebra.
            "animate-marquee flex-row will-change-transform motion-reduce:will-change-auto motion-reduce:shrink motion-reduce:flex-wrap motion-reduce:justify-center rtl:[--marquee-dir:-1]":
              !vertical,
            "animate-marquee-vertical flex-col": vertical,
            "group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]":
              pauseOnHover,
            "[animation-direction:reverse]": reverse,
            "motion-reduce:hidden": i > 0,
          })}
        >
          {children}
        </div>
      ))}
    </div>
  );
}
