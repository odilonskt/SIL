/**
 * Hosts em que o CHAT pode ler a página de um produto (BR-CHAT-012). VAZIA DE PROPÓSITO: lista vazia recusa tudo.
 * Quem escolhe as lojas da primeira leitura é o dono (pergunta aberta 3 do proposal); não invente host aqui.
 *
 * Ela só RESTRINGE: o host também tem de estar em `PRODUCT_SCAN_HOSTS` (`marketplace/product-scan-hosts.ts`) e passar no
 * `acceptsTargetUrl` do provider da loja, então acrescentar um host que o scanner não conhece continua não lendo nada.
 * Hosts EXATOS, sem curinga nem sufixo.
 */
export const CHATBOT_PAGE_READ_HOSTS: readonly string[] = [];

/**
 * Versão do termo de risco da leitura de página registrada no aceite. O texto do termo é do dono e do advogado
 * (pergunta aberta 4): enquanto não houver, nada na interface oferece o aceite.
 */
export const PAGE_READ_TERM_VERSION = 'v0-rascunho';

/** Teto técnico (não comercial, a confirmar pelo dono) de leituras por usuário por dia, em cima do teto por loja do scanner. */
export const PAGE_READ_MAX_PER_USER_PER_DAY = 10;

/** Depois de um bloqueio do site (403/429/desafio), o host fica em paz por este tempo (BR-CHAT-012: para no 1º bloqueio). */
export const PAGE_READ_BLOCK_COOLDOWN_MS = 60 * 60_000;
