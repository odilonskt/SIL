import type { ChatToolName } from '../contract';

/**
 * Ação `act` aguardando a confirmação do usuário (BR-CHAT-004). A persistência e a confirmação são do #886;
 * este núcleo só conhece a porta. Classe abstrata = token de injeção do Nest.
 */
export abstract class PendingActionStore {
  /** Devolve o `actionId` (uuid). `userId` é o da sessão, nunca o do modelo. */
  abstract create(
    userId: string,
    tool: ChatToolName,
    params: Record<string, unknown>,
  ): Promise<string>;
}

/** Uso de um passo (uma chamada ao modelo, incluindo a retentativa do cliente). Sem texto de prompt nem de resposta. */
export interface ChatUsageRecord {
  userId: string;
  conversationId?: string;
  promptVersion: string;
  /** 1-based. */
  step: number;
  /** Chamadas HTTP feitas neste passo (1, ou 2 com retentativa). */
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  toolUseTokens: number;
  /** Estimativa em centavos (ver `estimateCostCents`); não é cobrança. */
  estimatedCostCents: number;
  /** Soma dos pesos de custo das ferramentas pedidas neste passo. */
  toolCostWeight: number;
}

/** Recebe o uso por passo. Não grava `AiGeneration` (consumiria a cota de copy; BR-CHAT-008 segue aberta). */
export abstract class ChatUsageRecorder {
  abstract record(usage: ChatUsageRecord): Promise<void>;
}

/** Decide se o usuário pode iniciar uma execução. Lança para recusar; o núcleo converte em evento `error`. */
export abstract class ChatQuotaGuard {
  abstract assertCanChat(userId: string): Promise<void>;
}
