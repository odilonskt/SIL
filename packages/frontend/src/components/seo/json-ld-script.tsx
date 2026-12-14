import { jsonLdScript } from "@/lib/json-ld";

/**
 * Único ponto que emite JSON-LD: toda página que publica dados estruturados usa
 * este componente, e o escape de `jsonLdScript` vale para todas.
 * É um dos dois arquivos com exceção à regra `react/no-danger` (o outro é `ui/chart.tsx`).
 */
export function JsonLdScript({ data }: Readonly<{ data: object }>): React.ReactElement {
  return (
    <script
      type="application/ld+json"
      // Seguro: `jsonLdScript` escapa <, >, &, U+2028 e U+2029 (ver src/lib/json-ld.ts).
      dangerouslySetInnerHTML={{ __html: jsonLdScript(data) }}
    />
  );
}
