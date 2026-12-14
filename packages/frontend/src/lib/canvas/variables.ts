/**
 * Variáveis de template do canvas (issue #863, contrato em `docs/CANVAS_CONTRATO.md`).
 *
 * Um texto da arte pode ter `{{titulo}}`, `{{preco}}` e `{{loja}}`. O documento salvo guarda a variável, nunca o
 * valor: assim a arte continua certa quando o preço do produto muda. A troca abaixo é só para EXIBIR (prévia ao
 * vivo); o servidor faz a própria troca ao abrir ou exportar (BR-CANV-005).
 *
 * Distinto de `{x}` dos templates de conteúdo (BR-CONT-004).
 */

export const CANVAS_TEXT_VARIABLES = ["titulo", "preco", "loja"] as const;

export type CanvasTextVariable = (typeof CANVAS_TEXT_VARIABLES)[number];

/** Valores já prontos para exibir (o preço já vem formatado em pt-BR por quem chama). */
export type CanvasVariableValues = Partial<Record<CanvasTextVariable, string>>;

const VARIABLE_PATTERN = /\{\{([a-z]+)\}\}/g;

function isKnownVariable(name: string): name is CanvasTextVariable {
  return (CANVAS_TEXT_VARIABLES as readonly string[]).includes(name);
}

/**
 * Troca as variáveis conhecidas pelos valores do produto, só para exibir.
 *
 * - Variável desconhecida (`{{cor}}`) fica como está, como no back.
 * - Variável sem valor (dado do produto faltando ou vazio) também fica visível, para o usuário perceber
 *   que falta informação em vez de ver um espaço em branco.
 */
export function fillVariables(text: string, values: CanvasVariableValues): string {
  // Função no replace (e não texto): um valor com `$&` ou `$1` seria lido como padrão especial do replace.
  return text.replace(VARIABLE_PATTERN, (match: string, name: string) => {
    if (!isKnownVariable(name)) {
      return match;
    }
    const value = values[name]?.trim();
    // Não use `??`: ele deixaria passar o texto vazio (""), e a prévia mostraria um buraco.
    if (!value) {
      return match;
    }
    return value;
  });
}
