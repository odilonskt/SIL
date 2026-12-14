import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CANVAS_AI_MAX_OUTPUT_TOKENS, CANVAS_AI_UNAVAILABLE_MESSAGE } from './canvas.constants';

export interface CanvasAiResponse {
  text: string;
  /** Só `STOP` é saída inteira: MAX_TOKENS corta o JSON no meio e SAFETY não entrega o pedido. */
  complete: boolean;
}

/**
 * Única porta de saída para o Gemini no canvas. Existe separada do serviço para os testes trocarem por um mock
 * (nunca se chama o provedor real em teste) e para ficar um só lugar com a chave, o timeout e o custo.
 * Reaproveita as variáveis já declaradas em env.schema.ts (GEMINI_API_KEY, GEMINI_CONTENT_MODEL, AI_TIMEOUT_MS).
 */
@Injectable()
export class CanvasAiProvider {
  private readonly logger = new Logger(CanvasAiProvider.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async generate(systemPrompt: string, userPrompt: string): Promise<CanvasAiResponse> {
    const apiKey = this.config.get<string>('GEMINI_API_KEY');
    if (!apiKey) {
      this.logger.error('Sugestão de arte por IA indisponível: chave do provedor não configurada');
      throw new BadRequestException(CANVAS_AI_UNAVAILABLE_MESSAGE);
    }

    try {
      // A chave vai no cabeçalho, não na URL. Sem retentativa: ela seria cobrada e seguraria a requisição.
      const model = this.config.get<string>('GEMINI_CONTENT_MODEL', 'gemini-3.5-flash-lite');
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(this.config.get<number>('AI_TIMEOUT_MS', 20000)),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              maxOutputTokens: CANVAS_AI_MAX_OUTPUT_TOKENS,
              responseMimeType: 'application/json',
            },
          }),
        },
      );
      if (!res.ok) throw new Error(`gemini http ${res.status}`);
      const data = (await res.json()) as {
        candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          thoughtsTokenCount?: number;
        };
      };
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      if (!text) throw new Error('resposta vazia do provedor');

      await this.recordCost(
        model,
        data.usageMetadata?.promptTokenCount ?? 0,
        // Thinking é cobrado como saída e vem fora de candidatesTokenCount.
        (data.usageMetadata?.candidatesTokenCount ?? 0) +
          (data.usageMetadata?.thoughtsTokenCount ?? 0),
      );
      return { text, complete: data.candidates?.[0]?.finishReason === 'STOP' };
    } catch (err) {
      // Nunca repassa corpo nem mensagem do provedor ao usuário: só o nome do erro vai para o log.
      this.logger.error(
        `Falha ao chamar o provedor de IA do canvas: ${err instanceof Error ? err.name : typeof err}`,
      );
      throw new BadRequestException(CANVAS_AI_UNAVAILABLE_MESSAGE);
    }
  }

  // Custo agregado do painel admin. Falha aqui nunca derruba a geração.
  private async recordCost(
    model: string,
    promptTokens: number,
    outputTokens: number,
  ): Promise<void> {
    try {
      await this.prisma.aiUsage.create({ data: { model, promptTokens, outputTokens } });
    } catch (err) {
      this.logger.warn(
        `Falha ao registrar custo de IA do canvas (erro=${err instanceof Error ? err.name : typeof err})`,
      );
    }
  }
}
