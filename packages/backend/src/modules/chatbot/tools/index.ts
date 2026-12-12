import type { ChatTool } from './chat-tool';

export * from './chat-tool';
export * from './tool-declaration';
export * from './tool-registry';

/**
 * Ferramentas implementadas. Vazio neste PR: as reais chegam com #856 (leitura) e #858 (propor e agir), uma por
 * arquivo em `chatbot/tools/`, e entram aqui. Enquanto vazio, o modelo não recebe `tools`.
 */
export const DEFAULT_CHAT_TOOLS: readonly ChatTool[] = [];
