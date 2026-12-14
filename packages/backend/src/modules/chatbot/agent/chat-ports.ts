import type { ChatToolName } from '../contract';

/**
 * Ação `act` aguardando a confirmação do usuário (BR-CHAT-004). A persistência e a confirmação são do #886;
 * este núcleo só conhece a porta. Classe abstrata = token de injeção do Nest.
 */
export abstract class PendingActionStore {
  /**
   * Devolve o `actionId` (uuid). `userId` é o da sessão, nunca o do modelo. Recusa prevista (post alheio, horário
   * inválido, teto de pendentes) lança `PendingActionRefusedError`: a mensagem vai ao modelo como observação.
   */
  abstract create(
    userId: string,
    tool: ChatToolName,
    params: Record<string, unknown>,
    ctx?: PendingActionContext,
  ): Promise<string>;
}

/** Contexto de servidor da proposta (a conversa que originou a ação, para a trilha). */
export interface PendingActionContext {
  conversationId?: string;
}

/** Recusa esperada na proposta. `message` é pt-BR seguro (sem id, stack nem detalhe interno) e segue ao modelo. */
export class PendingActionRefusedError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PendingActionRefusedError';
  }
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

/**
 * Orçamento global diário do chat (`CHAT_GLOBAL_DAILY_COST_CENTS`, opcional): soma do custo estimado de todos os
 * usuários no dia. Porta do núcleo; o contador Redis que falha fechado é do backend (#880). Sem implementação
 * injetada, só vale o teto por execução (`AI_COST_CEILING_CENTS`).
 */
export abstract class ChatGlobalBudget {
  /** Lança se o orçamento do dia acabou ou não pôde ser lido (falha fechada: erro nega). */
  abstract assertAvailable(): Promise<void>;
  /**
   * Reserva `cents` (custo projetado do passo) ANTES de despachar o modelo, de forma atômica entre usuários: lança se
   * a reserva estouraria o orçamento ou se o contador não pôde ser lido (falha fechada).
   */
  abstract reserve(cents: number): Promise<ChatBudgetReservation>;
}

/** Reserva do passo: `settle` troca o projetado pelo custo real (chamar uma vez; falha aqui não derruba a execução). */
export interface ChatBudgetReservation {
  settle(actualCents: number): Promise<void>;
}

/** Totais de uma execução, para o serviço gravar na linha do assistente (BR-CHAT-010). Sem texto. */
export interface ChatRunSummary {
  /** `aborted` = o chamador cancelou (sem evento `error`); `error` = terminou com evento `error`. */
  outcome: 'completed' | 'error' | 'aborted';
  /** Só em `error`: o `code` do evento enviado. */
  errorCode?: string;
  /** Chamadas ao modelo (passos). */
  steps: number;
  /**
   * Chamadas HTTP despachadas, com a retentativa do cliente. Conta ao despachar: maior que 0 = o modelo pode ter
   * sido chamado (mesmo cancelado ou com falha do provedor), e o serviço não estorna a cota.
   */
  attempts: number;
  /** Entrada (inclui uso de ferramenta) somada na execução. */
  inputTokens: number;
  /** Saída + thinking somados na execução. */
  outputTokens: number;
  /** Soma estimada em centavos (ver `estimateCostCents`); não é cobrança. */
  estimatedCostCents: number;
}
