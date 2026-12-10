"use client";

import { useState } from "react";

import { channelLogoSrc } from "@/components/brand/brand-logos";

const BOX = {
  16: "size-4 rounded-sm text-[0.625rem]",
  24: "size-6 rounded-md text-xs",
  32: "size-8 rounded-md text-sm",
  48: "size-12 rounded-md text-lg",
} as const;

/** Logo do canal ou `null` (mostra a inicial). O mapa fica em `components/brand/brand-logos.ts`. */
export function getChannelLogo(platform: string): string | null {
  return channelLogoSrc(platform);
}

interface BrandMarkProps {
  /** Nome da empresa. Com o nome escrito ao lado, o logo é decorativo; sozinho, o nome vira o texto acessível. */
  readonly name: string;
  /** Arquivo de public/logos; sem ele (ou se a imagem falhar) aparece a inicial. */
  readonly src?: string | null;
  readonly size?: keyof typeof BOX;
  /**
   * `true` (padrão) quando o nome aparece ao lado: o logo fica fora do leitor de tela. `false` quando o logo
   * aparece sozinho: ele é anunciado com o nome da empresa.
   */
  readonly decorative?: boolean;
  /** Versão monocromática e apagada, para itens desabilitados ou pausados. */
  readonly muted?: boolean;
}

/** Logo de tamanho fixo (sem salto de layout) com a inicial como alternativa. */
export function BrandMark({
  name,
  src = null,
  size = 32,
  decorative = true,
  muted = false,
}: Readonly<BrandMarkProps>) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = src !== null && src !== failedSrc;
  const a11y = decorative
    ? ({ "aria-hidden": true } as const)
    : ({ role: "img", "aria-label": name } as const);

  return (
    <span
      {...a11y}
      data-muted={muted || undefined}
      className={`flex shrink-0 items-center justify-center border border-border bg-background font-semibold text-muted-foreground ${BOX[size]} ${muted ? "opacity-60 grayscale" : ""}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- logos estáticos em public/
        <img
          src={src}
          alt=""
          loading="lazy"
          width={size}
          height={size}
          className={`max-h-full max-w-full object-contain ${size === 16 ? "p-0.5" : "p-1"}`}
          onError={() => setFailedSrc(src)}
        />
      ) : (
        name.charAt(0).toLocaleUpperCase()
      )}
    </span>
  );
}

/** Logo + nome lado a lado (listas, seletores e títulos de grupo). O nome é o texto acessível. */
export function BrandLabel({
  name,
  src = null,
  size = 24,
  muted = false,
}: Readonly<BrandMarkProps>) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <BrandMark name={name} src={src} size={size} muted={muted} />
      <span className="truncate">{name}</span>
    </span>
  );
}
