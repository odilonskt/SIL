import { Injectable, Logger } from '@nestjs/common';
import { evaluateOffer } from '../domain/offer-evaluation';
import { composeOfferText } from '../domain/offer-message';
import {
  AffiliateLinkGateway,
  OfferFactsGateway,
  OfferPublisher,
  OfferRepository,
  PublishHeldError,
} from '../domain/monitor.ports';
import { Monitor, QueuedOfferRecord } from '../domain/monitor.types';

/**
 * - PUBLISHED: virou post (a publicação em si segue o fluxo normal: fila, cota, silêncio e teto do WhatsApp).
 * - DISCARDED: não serve (filtro, loja sem dados oficiais...): o motivo fica gravado e o ciclo tenta a próxima.
 * - HELD: o ritmo do canal pediu para esperar; a oferta fica na fila e nada conta como falha.
 * - FAILED: erro de infraestrutura ao publicar; conta para o disjuntor.
 */
export type ProcessOutcome = 'PUBLISHED' | 'DISCARDED' | 'HELD' | 'FAILED';

/**
 * Caso de uso "transformar uma oferta da fila em post". Os dados do produto vêm SEMPRE do provider oficial da loja
 * (nunca da página da loja, por isso não há CAPTCHA para contornar) e o link de afiliado, do caminho oficial do SIL.
 */
@Injectable()
export class OfferPublishingService {
  private readonly logger = new Logger(OfferPublishingService.name);

  constructor(
    private readonly facts: OfferFactsGateway,
    private readonly links: AffiliateLinkGateway,
    private readonly publisher: OfferPublisher,
    private readonly offers: OfferRepository,
  ) {}

  async process(monitor: Monitor, offer: QueuedOfferRecord, now: Date): Promise<ProcessOutcome> {
    try {
      return await this.run(monitor, offer, now);
    } catch (error) {
      if (error instanceof PublishHeldError) {
        return 'HELD';
      }
      // Só ids no log: nem URL, nem texto de terceiros.
      this.logger.warn(
        `monitor ${monitor.id}: falha na oferta ${offer.id}: ${error instanceof Error ? error.name : 'erro'}`,
      );
      return 'FAILED';
    }
  }

  private async run(
    monitor: Monitor,
    offer: QueuedOfferRecord,
    now: Date,
  ): Promise<ProcessOutcome> {
    const lookup = await this.facts.lookup(offer.url, monitor.userId);
    if (lookup.ok === false) {
      return this.discard(offer, lookup.reason);
    }

    const evaluation = evaluateOffer(lookup.facts, {
      stores: monitor.stores,
      keywords: monitor.keywords,
      minDiscountPct: monitor.minDiscountPct,
    });
    if (evaluation.ok === false) {
      return this.discard(offer, evaluation.reason);
    }

    const link = await this.links.create(
      monitor.userId,
      lookup.facts.marketplace,
      lookup.productUrl,
    );
    if (link.ok === false) {
      return this.discard(offer, link.reason);
    }

    const { salesPostId } = await this.publisher.publish(monitor.userId, {
      destinationConnectionId: monitor.destinationConnectionId,
      text: composeOfferText(lookup.facts, link.shortUrl, evaluation.discountPct),
      imageUrl: lookup.facts.imageUrl,
      affiliateLinkId: link.affiliateLinkId,
    });
    await this.offers.markPublished(offer.id, salesPostId, now);
    return 'PUBLISHED';
  }

  private async discard(
    offer: QueuedOfferRecord,
    reason: Parameters<OfferRepository['discard']>[1],
  ) {
    await this.offers.discard([offer.id], reason);
    return 'DISCARDED' as const;
  }
}
