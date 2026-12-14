import { Module } from '@nestjs/common';
import { CacheService } from './cache.service';
import { RedisService } from './redis.service';
import { StrictCounterService } from './strict-counter.service';

@Module({
  providers: [RedisService, CacheService, StrictCounterService],
  exports: [RedisService, CacheService, StrictCounterService],
})
export class RedisModule {}
