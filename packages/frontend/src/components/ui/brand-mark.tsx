"use client";

import { useState } from "react";

const BOX = {
  24: "size-6 text-xs",
  32: "size-8 text-sm",
  48: "size-12 text-lg",
} as const;

/**
 * Logos dos canais que existem em public/logos/channels; os demais (WhatsApp, Instagram, X, TikTok Shop...)
 * ainda não têm arquivo e mostram a inicial. Os logos dos marketplaces ficam em `getMarketplaceLogo`.
 */
const CHANNEL_LOGOS: Readonly<Record<string, string>> = {
  TELEGRAM: "/logos/channels/telegram.svg",
  DISCORD: "/logos/channels/discord.svg",
};

export function getChannelLogo(platform: string): string | null {
  return CHANNEL_LOGOS[platform] ?? null;
}

interface BrandMarkProps {
  /** Nome da empresa, sempre escrito ao lado: o logo é só reconhecimento visual, nunca a única informação. */
  readonly name: string;
  /** Arquivo de public/logos; sem ele (ou se a imagem falhar) aparece a inicial. */
  readonly src?: string | null;
  readonly size?: keyof typeof BOX;
}

/** Logo de tamanho fixo (sem salto de layout) com a inicial como alternativa. Decorativo: alt vazio. */
export function BrandMark({ name, src = null, size = 32 }: Readonly<BrandMarkProps>) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = src !== null && src !== failedSrc;

  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-md border border-border bg-background font-semibold text-muted-foreground ${BOX[size]}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- logos estáticos em public/
        <img
          src={src}
          alt=""
          loading="lazy"
          width={size}
          height={size}
          className="max-h-full max-w-full object-contain p-1"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        name.charAt(0).toLocaleUpperCase()
      )}
    </span>
  );
}

/** Logo + nome lado a lado (listas, seletores e títulos de grupo). O nome é o texto acessível. */
export function BrandLabel({ name, src = null, size = 24 }: Readonly<BrandMarkProps>) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <BrandMark name={name} src={src} size={size} />
      <span className="truncate">{name}</span>
    </span>
  );
}
