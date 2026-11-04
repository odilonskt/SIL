"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useLocale } from "next-intl";

import { Button } from "@/components/ui/button";
import { getLocaleDirection, type Locale } from "@/i18n/config";
import { useMotionPreferences } from "@/lib/motion";

type Item = Readonly<{ id: string; node: ReactNode }>;

type Props = Readonly<{
  items: readonly Item[];
  label: string;
  prevLabel: string;
  nextLabel: string;
  /** Rótulo do botão pausar/retomar; o estado vai em aria-pressed. */
  pauseLabel: string;
}>;

const INTERVAL_MS = 4500;

// Posição na pilha: 0 frente, 1 meio, 2 fundo; acima disso some atrás do fundo.
const SLOTS = [
  { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1, z: 3 },
  { x: 14, y: 16, rotate: 2.5, scale: 0.95, opacity: 0.7, z: 2 },
  { x: 28, y: 32, rotate: 5, scale: 0.9, opacity: 0.4, z: 1 },
] as const;
const HIDDEN_SLOT = { ...SLOTS[2], opacity: 0, z: 0 };

/**
 * Pilha de cards que gira sozinha: a cada 4,5 s o da frente vai para o fundo. Só o da frente é acessível
 * (os de trás: aria-hidden + inert). WCAG 2.2.2: botão de pausa, pausa em hover e foco, setas manuais; com
 * prefers-reduced-motion não avança sozinha nem anima, e a navegação fica manual. Em RTL espelha x e rotação.
 */
export function OfferStack({ items, label, prevLabel, nextLabel, pauseLabel }: Props) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const { prefersReducedMotion: reducedPreference } = useMotionPreferences();
  // useReducedMotion já devolve a preferência real no 1º render do cliente, mas o servidor renderizou "sem
  // preferência": só vale depois de montar, senão a hidratação diverge (data-state, aria-live, estilo do 1º card).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const prefersReducedMotion = mounted && reducedPreference;
  const mirror = getLocaleDirection(useLocale() as Locale) === "rtl" ? -1 : 1;
  const count = items.length;
  const running = !paused && !hover && !focus && !prefersReducedMotion && count > 1;

  useEffect(() => {
    if (!running) {
      return;
    }
    const id = setInterval(() => setActive((a) => (a + 1) % count), INTERVAL_MS);
    return () => clearInterval(id);
  }, [running, count]);

  const go = (step: 1 | -1) => setActive((a) => (a + step + count) % count);
  const Icon = paused ? Play : Pause;

  return (
    <div
      role="region"
      aria-roledescription="carrossel"
      aria-label={label}
      data-state={running ? "running" : "stopped"}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setFocus(false);
        }
      }}
    >
      <ul
        aria-live={running ? "off" : "polite"}
        className="relative mx-auto h-[560px] w-full max-w-[360px] sm:h-[590px]"
      >
        {items.map((item, i) => {
          const pos = (i - active + count) % count;
          const slot = SLOTS[pos] ?? HIDDEN_SLOT;
          const front = pos === 0;
          const style: CSSProperties = {
            transform: `translate3d(${slot.x * mirror}px, ${slot.y}px, 0) rotate(${slot.rotate * mirror}deg) scale(${slot.scale})`,
            opacity: slot.opacity,
            zIndex: slot.z,
            transition: prefersReducedMotion
              ? "none"
              : "transform 700ms cubic-bezier(0.22, 1, 0.36, 1), opacity 700ms",
          };
          return (
            <li
              key={item.id}
              data-front={front}
              aria-hidden={front ? "false" : "true"}
              {...(front ? {} : { inert: true })}
              // De trás só a forma do card aparece (borda e fundo): o texto não vaza pelas bordas.
              className="absolute inset-x-0 top-0 h-[518px] sm:h-[548px] [&[data-front=false]_article>*]:invisible"
              style={style}
            >
              {item.node}
            </li>
          );
        })}
      </ul>

      <div className="mt-6 flex items-center justify-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={prevLabel}
          onClick={() => go(-1)}
        >
          <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </Button>
        {!prefersReducedMotion && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            <Icon className="me-2 h-4 w-4" aria-hidden="true" />
            {pauseLabel}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={nextLabel}
          onClick={() => go(1)}
        >
          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
