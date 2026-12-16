import { useTranslations } from "next-intl";

import type { CanvasDocument } from "@/lib/canvas/document";

/**
 * Prévia da arte: cada camada em % do documento, então escala sozinha de 360px a telas grandes.
 * Decorativa para leitor de tela (a edição acontece nos campos ao lado); imagens aparecem como bloco
 * rotulado porque o arquivo vem por URL assinada, não pelo documento.
 */
export function CanvasPreview({
  document,
  selectedId,
}: Readonly<{ document: CanvasDocument; selectedId: string | null }>) {
  const t = useTranslations("Canvas");
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-full max-w-md overflow-hidden rounded-lg border bg-white"
      style={{
        aspectRatio: `${document.width} / ${document.height}`,
        containerType: "inline-size",
      }}
    >
      {[...document.layers]
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((layer) => {
          const box = {
            left: pct(layer.x, document.width),
            top: pct(layer.y, document.height),
            width: pct(layer.width, document.width),
            height: pct(layer.height, document.height),
            opacity: layer.opacity,
            transform: `rotate(${layer.rotation}deg)`,
            zIndex: layer.zIndex,
          };
          const ring = layer.id === selectedId ? "outline outline-2 outline-primary" : "";
          if (layer.type === "image" || layer.type === "logo") {
            return (
              <div
                key={layer.id}
                style={box}
                className={`absolute flex items-center justify-center bg-muted text-[3cqw] text-muted-foreground ${ring}`}
              >
                {t(layer.type === "logo" ? "layerLogo" : "layerImage")}
              </div>
            );
          }
          const isBadge = layer.type === "price_badge";
          return (
            <div
              key={layer.id}
              style={{
                ...box,
                fontFamily: layer.fontFamily,
                // Tamanho em px do documento convertido para a largura da prévia.
                fontSize: `${(layer.fontSize / document.width) * 100}cqw`,
                color: isBadge ? layer.textColor : layer.color,
                backgroundColor: isBadge ? layer.backgroundColor : undefined,
                textAlign: isBadge ? "center" : layer.align,
              }}
              className={`absolute overflow-hidden whitespace-pre-wrap break-words leading-tight ${ring}`}
            >
              {layer.text}
            </div>
          );
        })}
    </div>
  );
}
