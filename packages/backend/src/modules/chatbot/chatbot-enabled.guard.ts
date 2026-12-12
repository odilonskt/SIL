import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** `CHATBOT_ENABLED` desligada (padrão): toda rota do chat é 404, sem tocar em banco, Redis nem modelo (BR-CHAT-012). */
@Injectable()
export class ChatbotEnabledGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(): boolean {
    if (this.config.get<boolean>('CHATBOT_ENABLED') !== true) throw new NotFoundException();
    return true;
  }
}
