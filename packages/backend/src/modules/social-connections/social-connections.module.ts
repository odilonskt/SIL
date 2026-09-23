import { Module } from '@nestjs/common';
import { SocialConnectionsController } from './social-connections.controller';
import { SocialConnectionsService } from './social-connections.service';
import { PrismaModule } from '../shared/prisma/prisma.module';
import { CryptoModule } from '../shared/crypto/crypto.module';

@Module({
  imports: [PrismaModule, CryptoModule],
  controllers: [SocialConnectionsController],
  providers: [SocialConnectionsService],
  exports: [SocialConnectionsService],
})
export class SocialConnectionsModule {}
