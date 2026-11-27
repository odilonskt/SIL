"use client";

import { useState } from "react";

const BOX = {
  24: "size-6 text-xs",
  32: "size-8 text-sm",
  48: "size-12 text-lg",
} as const;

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
