"use client";

import { forwardRef, useRef } from "react";

import { SiInstagram, SiTelegram, SiWhatsapp } from "react-icons/si";

import { JellyfishIcon } from "@/components/icons/jellyfish-icon";
import { AnimatedBeam } from "@/components/magicui/animated-beam";
import { cn } from "@/lib/utils";

const Node = forwardRef<
  HTMLDivElement,
  // React.ReactNode already includes `undefined`; sonarjs doesn't resolve
  // that here, so this is a false positive (see components/ui/chart.tsx).
  // eslint-disable-next-line sonarjs/no-redundant-optional
  { className?: string; children?: React.ReactNode; label: string }
>(({ className, children, label }, ref) => (
  <div
    ref={ref}
    role="img"
    aria-label={label}
    className={cn(
      "z-10 flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card p-2.5 shadow-sm",
      className
    )}
  >
    {children}
  </div>
));
Node.displayName = "Node";

const DEFAULT_CAPTION =
  "Links gerados a partir das marketplaces são publicados automaticamente nos canais das suas automações.";

/**
 * Ilustra o caminho que um link de afiliado percorre: das marketplaces
 * suportadas, pelo FeedBack Pro, até os canais onde as automações publicam —
 * puramente decorativo (a legenda já descreve o mesmo em texto). Reutilizado
 * na landing (mostrando o fluxo pra quem ainda não usa a ferramenta) e na
 * página de Links de Afiliado (pra quem já usa).
 */
export function IntegrationFlowDiagram({ caption }: Readonly<{ caption?: string }>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hubRef = useRef<HTMLDivElement>(null);
  const mlRef = useRef<HTMLDivElement>(null);
  const amazonRef = useRef<HTMLDivElement>(null);
  const telegramRef = useRef<HTMLDivElement>(null);
  const whatsappRef = useRef<HTMLDivElement>(null);
  const instagramRef = useRef<HTMLDivElement>(null);

  return (
    <figure className="rounded-2xl border border-border bg-card p-card">
      <div
        ref={containerRef}
        className="relative flex h-56 w-full items-center justify-between overflow-hidden px-card"
      >
        <div className="z-10 flex flex-col justify-center gap-6">
          <Node ref={mlRef} label="Mercado Livre">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo estático em public/, sem otimização necessária */}
            <img
              src="/logos/marketplaces/mercado-livre.svg"
              alt=""
              className="h-full w-full object-contain"
            />
          </Node>
          <Node ref={amazonRef} label="Amazon">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo estático em public/, sem otimização necessária */}
            <img
              src="/logos/marketplaces/amazon.svg"
              alt=""
              className="h-full w-full object-contain"
            />
          </Node>
        </div>

        <Node
          ref={hubRef}
          label="FeedBack Pro"
          className="h-16 w-16 border-primary/30 bg-primary/10"
        >
          <JellyfishIcon className="h-7 w-7 text-primary" aria-hidden="true" />
        </Node>

        <div className="z-10 flex flex-col justify-center gap-6">
          <Node ref={telegramRef} label="Telegram">
            <SiTelegram className="h-full w-full" style={{ color: "#26A5E4" }} aria-hidden="true" />
          </Node>
          <Node ref={whatsappRef} label="WhatsApp">
            <SiWhatsapp className="h-full w-full" style={{ color: "#25D366" }} aria-hidden="true" />
          </Node>
          <Node ref={instagramRef} label="Instagram">
            <SiInstagram
              className="h-full w-full"
              style={{ color: "#FF0069" }}
              aria-hidden="true"
            />
          </Node>
        </div>

        <AnimatedBeam containerRef={containerRef} fromRef={mlRef} toRef={hubRef} duration={3.5} />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={amazonRef}
          toRef={hubRef}
          duration={3.5}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={hubRef}
          toRef={telegramRef}
          duration={3.5}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={hubRef}
          toRef={whatsappRef}
          duration={3.5}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={hubRef}
          toRef={instagramRef}
          duration={3.5}
        />
      </div>
      <figcaption className="mt-2 text-center text-sm text-muted-foreground">
        {caption ?? DEFAULT_CAPTION}
      </figcaption>
    </figure>
  );
}
