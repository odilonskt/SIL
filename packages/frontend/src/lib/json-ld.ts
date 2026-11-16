/**
 * Serializa JSON-LD para dentro de <script type="application/ld+json">. O "<" vira a sequência \u003c (barra + u003c):
 * um texto com "</script>" nunca fecha a tag. Atenção: "\u003c" sem a barra dupla no código-fonte seria o próprio "<".
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}
