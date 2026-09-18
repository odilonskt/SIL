import Anthropic from '@anthropic-ai/sdk';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../shared/prisma/prisma.service';
import { formatBRL } from './utils/render-template';

const MODEL = 'claude-opus-5';
const MAX_OUTPUT_TOKENS = 512;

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
  private client: Anthropic | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private getClient(): Anthropic {
    if (this.client) return this.client;

    const apiKey = this.config.get<string>('ANTHROPIC_API_KEY');
    if (!apiKey) {
      throw new BadRequestException(
        'Geração de texto por IA ainda não está configurada nesta instância (ANTHROPIC_API_KEY ausente)',
      );
    }
    this.client = new Anthropic({ apiKey });
    return this.client;
  }

  async generatePersuasiveCopy(productId: string): Promise<{ content: string }> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: PRODUCT_SELECT,
    });

    if (!product || product.status !== 'APPROVED') {
      throw new NotFoundException('Produto não encontrado');
    }

    const client = this.getClient();

    // PRODUCT_FACTS: só dado real do banco. O prompt proíbe explicitamente
    // o modelo de inventar preço, desconto, disponibilidade ou avaliação —
    // ele só pode reescrever de forma persuasiva os fatos abaixo.
    const facts = [
      `Nome: ${product.name}`,
      `Descrição: ${product.description}`,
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

    return { content };
  }
}
