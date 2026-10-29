const REDACTED = '[redacted]';

// shortcut: regex, não detecta segredo sem formato reconhecível; por isso o log nunca inclui objetos do erro.
const PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[\w.~+/=-]+/gi, `Bearer ${REDACTED}`],
  // `(?<![\w-])`: só começa em fronteira de token; sem isso, "eyJeyJeyJ..." relia o resto da entrada a cada
  // "eyJ" (O(n²), 200 mil caracteres ~6 s). JWT colado a um caractere de palavra deixa de ser mascarado.
  [/(?<![\w-])eyJ[\w-]*\.[\w-]+\.[\w-]+/g, REDACTED],
  // Chave (opcionalmente entre aspas, inclusive escapadas `\"`, como JSON dentro de string) + `=`/`:` + valor
  // puro, "..." ou '...' (ou `\"..\"`/`\'..\'`; aspa aberta sem fechar vai até o fim) e esquema Basic/Bearer.
  // Sem prefixo `\w*` (era O(n²) em palavra longa) e com alternativas mutuamente exclusivas, para não ter
  // backtracking catastrófico; as de aspa escapada vêm antes e sempre casam (terminador `\"`, `"` ou fim).
  [
    /((?:token|secret|password|authorization|api[_-]?key)(?:\\?["'])?\s*[=:]\s*)(?:(?:basic|bearer)\s+)?(?:\\"(?:[^"\\]|\\(?!"))*(?:\\"|"|$)|\\'(?:[^'\\]|\\(?!'))*(?:\\'|'|$)|"(?:[^"\\]|\\.)*(?:"|$)|'(?:[^'\\]|\\.)*(?:'|$)|[^\s,;&"']+)/gi,
    `$1${REDACTED}`,
  ],
  // Parte local limitada a 64 (RFC 5321): sem o limite, palavra longa sem `@` custava O(n²).
  [/[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)+/g, REDACTED],
];

/** Mascara tokens, JWT, pares chave=valor sensíveis e e-mails em texto que vai para o log. */
export function redactSensitive(text: string): string {
  return PATTERNS.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), text);
}
