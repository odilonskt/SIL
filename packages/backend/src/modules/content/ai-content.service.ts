import Anthropic from '@anthropic-ai/sdk';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { formatBRL } from './utils/render-template';

const MODEL = 'claude-opus-5';
const MAX_OUTPUT_TOKENS = 512;
const AI_TIMEOUT_MS = 20000;
const MAX_NAME_CHARS = 500;
const MAX_DESCRIPTION_CHARS = 2000;

const PRODUCT_SELECT = {
  id: true,
  name: true,
  description: true,
  price: true,
  originalPrice: true,
  status: true,
} as const;

@Injectable()
export class AiContentService {
  private readonly logger = new Logger(AiContentService.name);
  private client: Anthropic | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly planAccess: PlanAccessService,
  ) {}

  private getClient(): Anthropic {
    if (this.client) return this.client;

    const apiKey = this.config.get<string>('ANTHROPIC_API_KEY');
    if (!apiKey) {
      this.logger.error('Geração por IA indisponível: chave do provedor não configurada');
      throw new BadRequestException('Serviço de geração indisponível no momento');
    }
    // maxRetries 0: retentativa é cobrada e prolongaria a trava do usuário.
    this.client = new Anthropic({ apiKey, timeout: AI_TIMEOUT_MS, maxRetries: 0 });
    return this.client;
  }

  // shortcut: trava em memória (1 geração simultânea por usuário por instância) contra
  // estouro de cota por requisições paralelas; com várias instâncias o estouro é de no
  // máximo uma geração por instância. Subir para lock no Redis se isso importar.
  private readonly inFlight = new Set<string>();

  async generatePersuasiveCopy(userId: string, productId: string): Promise<{ content: string }> {
    if (this.inFlight.has(userId)) {
      throw new HttpException(
        'Já existe uma geração por IA em andamento. Aguarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.inFlight.add(userId);
    try {
      return await this.generate(userId, productId);
    } finally {
      this.inFlight.delete(userId);
    }
  }

  private async generate(userId: string, productId: string): Promise<{ content: string }> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: PRODUCT_SELECT,
    });

    if (!product || product.status !== 'APPROVED') {
      throw new NotFoundException('Produto não encontrado');
    }

    const client = this.getClient();
    await this.planAccess.assertCanGenerateAi(userId);

    // PRODUCT_FACTS: só dado real do banco. O prompt proíbe explicitamente
    // o modelo de inventar preço, desconto, disponibilidade ou avaliação —
    // ele só pode reescrever de forma persuasiva os fatos abaixo.
    const facts = [
      `Nome: ${product.name.slice(0, MAX_NAME_CHARS)}`,
      `Descrição: ${product.description.slice(0, MAX_DESCRIPTION_CHARS)}`,
      product.price !== null ? `Preço: ${formatBRL(product.price)}` : null,
      product.originalPrice !== null ? `Preço original: ${formatBRL(product.originalPrice)}` : null,
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: 'low' },
      system:
        'Você escreve textos promocionais curtos e persuasivos pra divulgação de produtos em redes sociais (Telegram, WhatsApp, Instagram). ' +
        'Use APENAS os fatos fornecidos pelo usuário — nunca invente preço, desconto, disponibilidade em estoque, nota ou avaliação que não tenha sido informada. ' +
        'Escreva em português do Brasil, texto simples sem markdown (sem **negrito**, sem #, sem links inventados), no máximo 4 frases curtas, com 1 ou 2 emojis relevantes no máximo.',
      messages: [
        {
          role: 'user',
          content: `Fatos do produto:\n${facts}\n\nEscreva o texto promocional.`,
        },
      ],
    });

    const content = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim();

    if (!content) {
      throw new BadRequestException('Não foi possível gerar o texto. Tente novamente.');
    }

    // cached=false: o cache (limitar-ia-conteudo) chamará recordAiGeneration(..., true).
    // A geração já foi paga: falha ao registrar não pode virar 500 nem descartar o texto.
    try {
      await this.planAccess.recordAiGeneration(userId, product.id, false);
    } catch (err) {
      this.logger.error(
        `Falha ao registrar geração por IA (userId=${userId}, erro=${err instanceof Error ? err.name : typeof err})`,
      );
    }

    return { content };
  }
}
