import { z } from 'zod';
import type { ChatSource, ChatToolName } from '../contract';

/**
 * Contexto de servidor de uma execução. O `userId` vem só da sessão (BR-CHAT-003): nenhuma ferramenta
 * o declara nos params e o modelo nunca o fornece.
 */
export interface ChatToolContext {
  readonly userId: string;
}

interface ChatToolBase {
  /** Nome da allowlist do contrato (`CHAT_TOOLS`); o registry recusa qualquer outro. */
  name: ChatToolName;
  /** Descrição curta mostrada ao modelo. */
  description: string;
  /**
   * Peso de custo relativo (inteiro >= 1) da ferramenta. O núcleo só o repassa ao `ChatUsageRecorder`;
   * cota por plano (BR-CHAT-008, aberta) e preço ficam fora deste núcleo.
   */
  costWeight: number;
  /**
   * `true` para ferramenta que chama serviço de terceiro com a credencial do usuário (ex.: busca Shopee). O agente
   * limita essas chamadas por execução (`CHAT_MAX_EXTERNAL_TOOL_CALLS_PER_RUN`, BR-CHAT-009); `costWeight` só é logado.
   */
  external?: boolean;
  /** Deve ser estrito e igual ao `params` do contrato; nunca declara userId, e-mail ou segredo. */
  params: z.ZodObject;
}

/** `read` e `propose`: executa e devolve um resultado validado por `output`. Toda query leva `where: { userId }`. */
export interface ReadChatTool extends ChatToolBase {
  effect: 'read' | 'propose';
  output: z.ZodType;
  execute(ctx: ChatToolContext, params: Record<string, unknown>): Promise<unknown>;
  /**
   * Opcional (BR-CHAT-015): fontes que o servidor anexa à resposta. Recebe a saída já validada (o que o modelo viu)
   * e o resultado bruto do `execute` (para campos que o modelo não vê, como `imageUrl`). Nunca vem de texto do modelo.
   * O agente valida cada fonte contra `chatSourceSchema`, deduplica e limita a 20; uma exceção aqui é engolida.
   */
  toSources?(output: unknown, raw: unknown): ChatSource[];
}

/** `act`: não tem `execute`. O núcleo só cria uma ação pendente; a confirmação é do usuário (BR-CHAT-004, #886). */
export interface ActChatTool extends ChatToolBase {
  effect: 'act';
}

export type ChatTool = ReadChatTool | ActChatTool;

export function isActTool(tool: ChatTool): tool is ActChatTool {
  return tool.effect === 'act';
}
