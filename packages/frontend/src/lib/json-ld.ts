/**
 * Troca cada caractere perigoso dentro de um <script> pelo escape \uXXXX do JSON.
 * As chaves são os caracteres reais; os valores levam a barra invertida literal
 * ("\\u003c"), que o JSON lê de volta como "<" e o HTML não enxerga como tag.
 * `\u2028` e `\u2029` são válidos em JSON mas quebram linha em JavaScript antigo.
 */
const UNSAFE_IN_SCRIPT: Record<string, string> = {
  "<": "\\u003c",
  ">": "\\u003e",
  "&": "\\u0026",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

const UNSAFE_PATTERN = /[<>&\u2028\u2029]/g;

/**
 * Serializa dados estruturados para o corpo de um `<script type="application/ld+json">`.
 * Nenhum texto (i18n, produto ou usuário) consegue fechar a tag `<script>`, e
 * `JSON.parse` devolve os dados idênticos.
 */
export function jsonLdScript(data: object): string {
  return JSON.stringify(data).replace(UNSAFE_PATTERN, (char) => UNSAFE_IN_SCRIPT[char]);
}
