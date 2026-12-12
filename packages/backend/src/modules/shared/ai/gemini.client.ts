import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Cliente HTTP do Gemini (generateContent), compartilhado pela copy (`AiContentService`) e pelo chat.
 * Fonte: https://aistudio.google.com/docs/function-calling.md?generate-content=true e
 * https://aistudio.google.com/docs/thinking.md?generate-content=true (lidas em 2026-12-11).
 *
 * Só faz a chamada e devolve o que veio. Não valida o conteúdo, não decide custo e nunca loga a chave nem o corpo.
 */

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

/** Teto rígido de tentativas extras. A doc manda retentar só transitórios (429, 408, 5xx) com backoff e limite. */
export const GEMINI_MAX_EXTRA_ATTEMPTS = 1;
const RETRY_BASE_DELAY_MS = 500;
const RETRYABLE_STATUS = (status: number) => status === 429 || status === 408 || status >= 500;

/**
 * Uma part de `contents`. As parts do modelo voltam ao histórico exatamente como vieram (inclusive
 * `thoughtSignature`, obrigatório em function calling), por isso o tipo é aberto.
 */
export interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
  [key: string]: unknown;
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
}

export interface GeminiRequest {
  model: string;
  apiKey: string;
  systemInstruction?: string;
  contents: GeminiContent[];
  /** Vazio ou ausente: o campo `tools` é omitido do corpo. */
  functionDeclarations?: GeminiFunctionDeclaration[];
  maxOutputTokens: number;
  /** Timeout de cada tentativa HTTP. */
  timeoutMs: number;
  /**
   * Orçamento de tempo de TODAS as tentativas somadas (inclui o backoff). Sem isso cada tentativa tem o seu
   * `timeoutMs` e a retentativa pode passar do tempo do chamador (BR-CHAT-009). Só o chat informa.
   */
  totalTimeoutMs?: number;
  /** Opt-in. Sem isso, nenhuma retentativa (retentativa é cobrada). Só o chat liga. */
  retry?: boolean;
  /**
   * Cancelamento do chamador (ex.: o cliente do chat desconectou). Combinado com o timeout de cada tentativa
   * por `AbortSignal.any`. Abortar nunca é retentado e vira `GeminiError('aborted')`.
   */
  signal?: AbortSignal;
}

export interface GeminiUsage {
  inputTokens: number;
  /** Candidatos + thinking (thinking é cobrado como saída e vem fora de `candidatesTokenCount`). */
  outputTokens: number;
  /** `toolUsePromptTokenCount`: entrada cobrada por uso de ferramenta. */
  toolUseTokens: number;
}

export interface GeminiResponse {
  parts: GeminiPart[];
  finishReason?: string;
  blockReason?: string;
  /** Soma das respostas recebidas (uma tentativa que falha em HTTP não traz uso). */
  usage: GeminiUsage;
  /** Chamadas HTTP feitas (1 ou 2 com retry). */
  attempts: number;
}

export type GeminiErrorKind =
  'no_api_key' | 'http' | 'timeout' | 'network' | 'invalid_body' | 'aborted';

/** Erro sem corpo nem mensagem do provedor: só o tipo e o status HTTP. */
export class GeminiError extends Error {
  constructor(
    readonly kind: GeminiErrorKind,
    readonly status: number | undefined,
    readonly attempts: number,
  ) {
    super(kind === 'http' ? `gemini http ${status}` : `gemini ${kind}`);
    this.name = 'GeminiError';
  }
}

export interface GeminiDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  /** Relógio em ms (injetável nos testes). */
  now?: () => number;
}

const defaultDeps: GeminiDeps = {
  // Resolve `fetch` a cada chamada (não na importação): testes trocam `global.fetch`.
  fetch: (url, init) => fetch(url, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
};

interface RawResponse {
  candidates?: { finishReason?: string; content?: { parts?: GeminiPart[] } }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    toolUsePromptTokenCount?: number;
  };
}

function isTimeout(err: unknown): boolean {
  return err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
}

function buildBody(req: GeminiRequest): string {
  const body: Record<string, unknown> = {};
  if (req.systemInstruction !== undefined) {
    body.systemInstruction = { parts: [{ text: req.systemInstruction }] };
  }
  body.contents = req.contents;
  if (req.functionDeclarations && req.functionDeclarations.length > 0) {
    body.tools = [{ functionDeclarations: req.functionDeclarations }];
  }
  body.generationConfig = { maxOutputTokens: req.maxOutputTokens };
  return JSON.stringify(body);
}

/**
 * Chama `generateContent`. A chave vai no cabeçalho, nunca na URL. Com `retry`, no máximo
 * `GEMINI_MAX_EXTRA_ATTEMPTS` tentativa extra, só em 429, 408, 5xx ou timeout, com backoff e jitter;
 * 400, 402, 403 e 404 nunca são retentados. `req.signal` aborta a chamada e a espera do backoff, sem retentativa.
 */
export async function callGemini(
  req: GeminiRequest,
  deps: GeminiDeps = defaultDeps,
): Promise<GeminiResponse> {
  if (!req.apiKey) throw new GeminiError('no_api_key', undefined, 0);
  if (req.signal?.aborted) throw new GeminiError('aborted', undefined, 0);

  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(req.model)}:generateContent`;
  const body = buildBody(req);
  const maxAttempts = 1 + (req.retry ? GEMINI_MAX_EXTRA_ATTEMPTS : 0);
  const usage: GeminiUsage = { inputTokens: 0, outputTokens: 0, toolUseTokens: 0 };
  const now = deps.now ?? Date.now;
  const deadline = req.totalTimeoutMs === undefined ? undefined : now() + req.totalTimeoutMs;

  for (let attempt = 1; ; attempt++) {
    let failure: GeminiError;
    // Com prazo total, a tentativa nunca passa do que resta dele.
    const attemptTimeoutMs =
      deadline === undefined
        ? req.timeoutMs
        : Math.max(1, Math.min(req.timeoutMs, deadline - now()));
    try {
      const res = await deps.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': req.apiKey },
        signal: req.signal
          ? AbortSignal.any([AbortSignal.timeout(attemptTimeoutMs), req.signal])
          : AbortSignal.timeout(attemptTimeoutMs),
        body,
      });
      if (res.ok) {
        const data = (await res.json()) as RawResponse;
        const meta = data.usageMetadata;
        usage.inputTokens += meta?.promptTokenCount ?? 0;
        usage.outputTokens += (meta?.candidatesTokenCount ?? 0) + (meta?.thoughtsTokenCount ?? 0);
        usage.toolUseTokens += meta?.toolUsePromptTokenCount ?? 0;
        const candidate = data.candidates?.[0];
        return {
          parts: candidate?.content?.parts ?? [],
          finishReason: candidate?.finishReason,
          blockReason: data.promptFeedback?.blockReason,
          usage,
          attempts: attempt,
        };
      }
      failure = new GeminiError('http', res.status, attempt);
    } catch (err) {
      // Cancelamento do chamador vem antes de qualquer outra leitura: não é falha do provedor e nunca é retentado.
      if (req.signal?.aborted) throw new GeminiError('aborted', undefined, attempt);
      if (err instanceof SyntaxError) failure = new GeminiError('invalid_body', undefined, attempt);
      else failure = new GeminiError(isTimeout(err) ? 'timeout' : 'network', undefined, attempt);
    }

    const retryable =
      failure.kind === 'timeout' || (failure.kind === 'http' && RETRYABLE_STATUS(failure.status!));
    if (!retryable || attempt >= maxAttempts) throw failure;

    // Backoff exponencial com jitter (doc: troubleshooting); com 1 retentativa vira ~0,5 a 1 s.
    const backoffMs = RETRY_BASE_DELAY_MS * 2 ** (attempt - 1) * (1 + deps.random());
    // Sem tempo para o backoff mais uma tentativa útil: falha agora em vez de estourar o prazo total.
    if (deadline !== undefined && deadline - now() <= backoffMs) throw failure;
    await deps.sleep(backoffMs);
    if (req.signal?.aborted) throw new GeminiError('aborted', undefined, attempt);
  }
}

/** Porta do cliente, para o loop do agente aceitar um fake nos testes. */
export interface GeminiGenerator {
  generate(
    req: Omit<GeminiRequest, 'apiKey' | 'model'> & { model?: string },
  ): Promise<GeminiResponse>;
}

/** Cliente com chave e modelo vindos da configuração. */
@Injectable()
export class GeminiClient implements GeminiGenerator {
  constructor(private readonly config: ConfigService) {}

  generate(
    req: Omit<GeminiRequest, 'apiKey' | 'model'> & { model?: string },
  ): Promise<GeminiResponse> {
    return callGemini({
      ...req,
      apiKey: this.config.get<string>('GEMINI_API_KEY') ?? '',
      model: req.model ?? this.config.get<string>('GEMINI_CONTENT_MODEL', 'gemini-3.5-flash-lite'),
    });
  }
}
