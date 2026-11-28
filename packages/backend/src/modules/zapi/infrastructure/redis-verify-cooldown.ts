import { Injectable } from '@nestjs/common';
import { RedisService } from '../../shared/redis/redis.service';
import { VerifyCooldown } from '../domain/zapi.ports';

/**
 * Trava por conexão com expiração: `SET NX EX` é atômico, então duas verificações quase ao mesmo tempo não passam
 * as duas. Se a chave já existe, devolve o TTL restante (o que a tela mostra na barra).
 */
@Injectable()
export class RedisVerifyCooldown extends VerifyCooldown {
  constructor(private readonly redis: RedisService) {
    super();
  }

  async acquire(connectionId: string, seconds: number): Promise<number | null> {
    const key = `zapi:verify:${connectionId}`;
    const set = await this.redis.client.set(key, '1', 'EX', seconds, 'NX');
    if (set === 'OK') {
      return null;
    }
    const ttl = await this.redis.client.ttl(key);
    return ttl > 0 ? ttl : seconds;
  }
}
