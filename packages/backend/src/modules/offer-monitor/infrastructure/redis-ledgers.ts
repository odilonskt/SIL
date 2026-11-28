import { Injectable } from '@nestjs/common';
import { RedisService } from '../../shared/redis/redis.service';
import { AbuseLedger, IngestLimiter, ScanHostGate } from '../domain/monitor.ports';

/**
 * Violações e bloqueio por usuário. Falha aberta (Redis fora = sem bloqueio): é uma trava de abuso, não de segurança
 * de envio; o envio em si continua protegido pela guarda anti-banimento do WhatsApp, que falha fechada.
 */
@Injectable()
export class RedisAbuseLedger extends AbuseLedger {
  constructor(private readonly redis: RedisService) {
    super();
  }

  addStrike(userId: string, windowSeconds: number): Promise<number> {
    return this.redis.incrementCounter(`monitor:strikes:${userId}`, windowSeconds);
  }

  async lock(userId: string, seconds: number): Promise<void> {
    await this.redis.claimOnce(`monitor:lock:${userId}`, seconds);
  }

  async isLocked(userId: string): Promise<boolean> {
    return (await this.redis.getCounter(`monitor:lock:${userId}`)) > 0;
  }
}

/** Mensagens de grupo aceitas por minuto e por grupo. O id do grupo já foi validado pelo padrão seguro de ids. */
@Injectable()
export class RedisIngestLimiter extends IngestLimiter {
  constructor(private readonly redis: RedisService) {
    super();
  }

  async allow(userId: string, groupId: string, perMinute: number): Promise<boolean> {
    const bucket = Math.floor(Date.now() / 60_000);
    const count = await this.redis.incrementCounter(
      `monitor:ingest:${userId}:${groupId}:${bucket}`,
      120,
    );
    return count <= perMinute;
  }
}

/**
 * Um site por vez entre todos os usuários e instâncias. FALHA FECHADO: sem Redis o scanner não lê (melhor parar do
 * que martelar o site e ter o IP do servidor bloqueado).
 */
@Injectable()
export class RedisScanHostGate extends ScanHostGate {
  constructor(private readonly redis: RedisService) {
    super();
  }

  async acquire(host: string, gapSeconds: number): Promise<boolean> {
    try {
      return (
        (await this.redis.client.set(`monitor:scanhost:${host}`, '1', 'EX', gapSeconds, 'NX')) ===
        'OK'
      );
    } catch {
      return false;
    }
  }
}
