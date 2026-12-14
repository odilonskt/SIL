import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ChatbotEnabledGuard } from './chatbot-enabled.guard';
import {
  ChatbotService,
  type ChatMessageView,
  type ConversationView,
  type Page,
} from './chatbot.service';
import { CHAT_SSE_PING_INTERVAL_MS, chatStreamEventSchema } from './contract';
import { ChatConversationParamDto, ListChatQueryDto } from './dto/list-chat.dto';
import { SendChatMessageDto } from './dto/send-chat-message.dto';

/** Tetos por IP além da cota técnica por usuário (que é a proteção de custo). */
const SEND_THROTTLE = { limit: 20, ttl: 60_000 };

@ApiTags('chatbot')
@UseGuards(ChatbotEnabledGuard)
@Controller('chatbot')
export class ChatbotController {
  constructor(private readonly service: ChatbotService) {}

  @Post('messages')
  @Throttle({ default: SEND_THROTTLE })
  @ApiOperation({
    summary: 'Envia uma mensagem e recebe a resposta em SSE (text/event-stream)',
    description:
      'Erros antes do stream são HTTP com `code`: 400, 403, 404 CHAT_CONVERSATION_NOT_FOUND, 409 CHAT_RUN_IN_PROGRESS, ' +
      '429 CHAT_QUOTA_EXCEEDED/CHAT_BUDGET_EXHAUSTED, 503 CHAT_QUOTA_UNAVAILABLE (Redis fora, nega). O `end` é sempre o último evento.',
  })
  @HttpCode(HttpStatus.OK)
  async send(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SendChatMessageDto,
    @Res() res: Response,
  ): Promise<void> {
    const abort = new AbortController();
    // Cliente saiu antes do fim: cancela o modelo e a espera de ferramentas; a trava é solta no `dispose`.
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });

    const run = await this.service.startRun(user.userId, dto, abort.signal);
    const open = (): boolean => !res.writableEnded && !res.destroyed;
    let ping: NodeJS.Timeout | undefined;
    // O try começa logo após o startRun: qualquer falha ao abrir o stream ainda solta a trava e estorna a cota.
    try {
      res.status(HttpStatus.OK);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('X-Chat-Conversation-Id', run.conversationId);
      res.flushHeaders();

      ping = setInterval(() => {
        if (open()) res.write(': ping\n\n');
      }, CHAT_SSE_PING_INTERVAL_MS);
      for await (const event of run.events) {
        if (!open()) continue;
        res.write(`data: ${JSON.stringify(chatStreamEventSchema.parse(event))}\n\n`);
      }
    } finally {
      if (ping) clearInterval(ping);
      await run.dispose();
      if (open()) res.end();
    }
  }

  @Get('conversations')
  @ApiOperation({ summary: 'Lista as conversas do usuário (cursor, até 50)' })
  listConversations(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListChatQueryDto,
  ): Promise<Page<ConversationView>> {
    return this.service.listConversations(user.userId, query.limit, query.cursor);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({
    summary: 'Lista as mensagens de uma conversa, da mais antiga à mais nova (cursor, até 50)',
  })
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ChatConversationParamDto,
    @Query() query: ListChatQueryDto,
  ): Promise<Page<ChatMessageView>> {
    return this.service.listMessages(user.userId, params.id, query.limit, query.cursor);
  }

  @Delete('conversations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Exclui a conversa e suas mensagens' })
  deleteConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ChatConversationParamDto,
  ): Promise<void> {
    return this.service.deleteConversation(user.userId, params.id);
  }
}
