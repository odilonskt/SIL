import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { OfferPublisher, PublishHeldError } from '../domain/monitor.ports';

/**
 * Publica pelo fluxo normal de posts: cota do plano, cadência do canal, fila, retry, silêncio e teto do WhatsApp valem
 * exatamente como para um post criado à mão. Só o 429 (ritmo do canal) vira "adiar"; o resto sobe como falha.
 */
@Injectable()
export class SalesPostOfferPublisher extends OfferPublisher {
  constructor(private readonly salesPosts: SalesPostsService) {
    super();
  }

  async publish(
    userId: string,
    post: {
      destinationConnectionId: string;
      text: string;
      imageUrl?: string;
      affiliateLinkId: string;
    },
  ): Promise<{ salesPostId: string }> {
    try {
      const created = await this.salesPosts.create(userId, {
        message: post.text,
        imageUrl: post.imageUrl,
        affiliateLinkId: post.affiliateLinkId,
        connectionIds: [post.destinationConnectionId],
      });
      return { salesPostId: created.id };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
        throw new PublishHeldError();
      }
      throw error;
    }
  }
}
