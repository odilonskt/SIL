import { Injectable } from '@nestjs/common';
import { RedisService } from '../../shared/redis/redis.service';
import {
  ContentDecision,
  ContentPolicy,
  decideContent,
} from '../domain/content-policy';
import { ContentGuard } from '../domain/zapi.ports';

/**
 * Guarda de conteúdo em Redis. Guarda SÓ a impressão digital (hash) do texto, nunca o texto, por canal:
 * - `zapi:c:<canal>:dup:<grupo>:<hash>`: existe se o texto foi a este grupo (TTL = janela de duplicata);
 * - `zapi:c:<canal>:spread:<hash>`: zset grupo -> instante do envio (TTL = janela de espalhamento).
 * Erro do Redis propaga: quem chama trata como guarda indisponível (falha fechado).
 * shortcut: check e record são passos separados, então dois posts simultâneos do mesmo texto podem passar juntos pela
 * checagem; o intervalo mínimo entre envios do canal já os serializa na prática. Subir para Lua se isso incomodar.
 */
@Injectable()
export class RedisContentGuard extends ContentGuard {
  constructor(private readonly redis: RedisService) {
    super();
  }

  async check(
    channelId: string,
    groupId: string,
    fingerprint: string,
    policy: ContentPolicy,
    now: Date,
  ): Promise<ContentDecision> {
    const spreadKey = this.spreadKey(channelId, fingerprint);
    const windowMs = policy.spreadWindowMinutes * 60_000;
    await this.redis.client.zremrangebyscore(spreadKey, '-inf', String(now.getTime() - windowMs));
    const [duplicate, entries] = await Promise.all([
      this.redis.client.exists(this.dupKey(channelId, groupId, fingerprint)),
      this.redis.client.zrange(spreadKey, '0', '-1', 'WITHSCORES'),
    ]);
    const otherGroupSendTimes: number[] = [];
    for (let i = 0; i < entries.length; i += 2) {
      if (entries[i] !== groupId) {
        otherGroupSendTimes.push(Number(entries[i + 1]));
      }
    }
    return decideContent({ sentToThisGroup: duplicate === 1, otherGroupSendTimes }, policy, now);
  }

  async record(
    channelId: string,
    groupId: string,
    fingerprint: string,
    policy: ContentPolicy,
    now: Date,
  ): Promise<void> {
    const spreadKey = this.spreadKey(channelId, fingerprint);
    await this.redis.client
      .multi()
      .set(
        this.dupKey(channelId, groupId, fingerprint),
        '1',
        'EX',
        policy.duplicateWindowHours * 3600,
      )
      .zadd(spreadKey, now.getTime(), groupId)
      .expire(spreadKey, policy.spreadWindowMinutes * 60)
      .exec();
  }

  private dupKey(channelId: string, groupId: string, fingerprint: string): string {
    return `zapi:c:${channelId}:dup:${groupId}:${fingerprint}`;
  }

  private spreadKey(channelId: string, fingerprint: string): string {
    return `zapi:c:${channelId}:spread:${fingerprint}`;
  }
}
