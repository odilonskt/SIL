// Sanitização de entrada não confiável para o prompt de geração por IA
// (design.md D5 da change gerar-copy-ia-por-canal-e-idioma). Nome e
// descrição do produto são escritos por usuários finais e entram no prompt
// SEMPRE delimitados como dado — nunca como instrução.
//
// Remove: (1) caracteres de controle (podem confundir o parser do provedor
// ou esconder texto), (2) qualquer sequência que feche a tag de delimitação
// `<produto>`/`</produto>` embutida pelo usuário, o que impediria o
// delimitador de conter o texto corretamente.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const DELIMITER_TAG = /<\/?produto>/gi;

export const PROMPT_DATA_TAG_OPEN = '<produto>';
export const PROMPT_DATA_TAG_CLOSE = '</produto>';

export function sanitizeForPrompt(value: string): string {
  return value.replace(CONTROL_CHARS, '').replace(DELIMITER_TAG, '').trim();
}

/** Delimita um texto não confiável como DADO, nunca instrução. */
export function wrapAsUntrustedData(value: string): string {
  return `${PROMPT_DATA_TAG_OPEN}\n${sanitizeForPrompt(value)}\n${PROMPT_DATA_TAG_CLOSE}`;
}
