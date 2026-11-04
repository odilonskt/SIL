import { type ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

interface MarqueeProps extends ComponentPropsWithoutRef<"div"> {
  className?: string;
  reverse?: boolean;
  pauseOnHover?: boolean;
  children: React.ReactNode;
  vertical?: boolean;
  repeat?: number;
}

/**
 * Faixa contínua (Magic UI), CSS puro. Duplica o conteúdo `repeat` vezes para o
 * loop. Só a primeira cópia é exposta a leitores de tela e à ordem de tab (`inert`). Em movimento reduzido
 * a primeira cópia quebra linha e mostra cada item uma vez; as outras somem
 * (`motion-reduce:hidden`) e nenhum item fica escondido por overflow.
 */
export function Marquee({
  className,
  reverse = false,
  pauseOnHover = false,
  children,
  vertical = false,
  repeat = 3,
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
          {...(i === 0 ? {} : { inert: true })}
          className={cn("flex shrink-0 justify-around gap-(--gap)", {
            "animate-marquee flex-row motion-reduce:flex-wrap motion-reduce:justify-center":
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
