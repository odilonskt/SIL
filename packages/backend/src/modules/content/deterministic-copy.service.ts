import { Injectable } from '@nestjs/common';
import { ChannelSignatureService } from './channel-signature.service';
import { ContentPreviewService } from './content-preview.service';
import { AutoCopyDto } from './dto/auto-copy.dto';
import { AutoCopyResult, composeDeterministicCopy } from './utils/deterministic-copy';

/**
 * Montagem automática de texto por regras (sem LLM, sem cota): carrega os fatos do link do próprio usuário, a
 * plataforma do destino e a assinatura do canal, e entrega ao motor puro (utils/deterministic-copy.ts).
 * Só orquestra: a regra de negócio está no motor, e a carga de dados é a mesma da prévia de template.
 */
@Injectable()
export class DeterministicCopyService {
  constructor(
    private readonly preview: ContentPreviewService,
    private readonly signatures: ChannelSignatureService,
  ) {}

  async compose(userId: string, dto: AutoCopyDto): Promise<AutoCopyResult> {
    const platform = await this.preview.resolvePlatform(userId, dto);
    const facts = await this.preview.resolveFacts(userId, dto.affiliateLinkId);
    const signature = await this.signatures.resolveForTarget(userId, {
      connectionId: dto.connectionId,
      platform,
    });

    return composeDeterministicCopy({
      product: facts.product,
      coupon: facts.coupon,
      link: facts.link,
      marketplace: facts.marketplace,
      platform,
      signature,
      // Mesmo link, mesmo texto: a variante não muda entre chamadas.
      seed: dto.affiliateLinkId,
    });
  }
}
