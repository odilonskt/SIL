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
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ChatActionsService } from './actions/chat-actions.service';
import { ChatbotEnabledGuard } from './chatbot-enabled.guard';
import {
  ChatbotService,
  type ChatMessageView,
  type ConversationView,
  type Page,
} from './chatbot.service';
import {
  CHAT_SSE_PING_INTERVAL_MS,
  chatActionViewSchema,
  chatStreamEventSchema,
  type ChatActionView,
} from './contract';
import { ChatConversationParamDto, ListChatQueryDto } from './dto/list-chat.dto';
import { SendChatMessageDto } from './dto/send-chat-message.dto';

export interface ChatStateView {
  quota: { limit: number; used: number; resetsAt: string } | null;
  upgrade: { planName: string | null; href: string };
}

/** Tetos por IP além da cota técnica por usuário (que é a proteção de custo). */
const SEND_THROTTLE = { limit: 20, ttl: 60_000 };
/** Confirmar, cancelar e desfazer mudam estado (e agendam envio): teto por IP além da cota diária por usuário. */
const ACTION_THROTTLE = { limit: 20, ttl: 60_000 };

@ApiTags('chatbot')
@UseGuards(ChatbotEnabledGuard)
@Controller('chatbot')
export class ChatbotController {
  constructor(
    private readonly service: ChatbotService,
    private readonly actions: ChatActionsService,
    private readonly planAccess: PlanAccessService,
  ) {}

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

  @Get('state')
  @ApiOperation({
    summary: 'Cota mensal do chat e destino do upgrade (só leitura; BR-CHAT-008)',
    description:
      '`quota` é nulo quando o plano é ilimitado. `upgrade` aponta para a página de planos existente, sem nome de plano nem preço.',
  })
  async state(@CurrentUser() user: AuthenticatedUser): Promise<ChatStateView> {
    const usage = await this.planAccess.getChatUsage(user.userId);
    return {
      quota:
        usage.limit === null
          ? null
          : { limit: usage.limit, used: usage.used, resetsAt: usage.resetsAt.toISOString() },
      upgrade: { planName: null, href: '/precos' },
    };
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

  @Get('actions/:id')
  @ApiOperation({
    summary: 'Resumo de uma ação proposta pelo chat, montado no servidor (nunca texto do modelo)',
    description: 'Erros: 404 CHAT_ACTION_NOT_FOUND (inclui ação de outro usuário).',
  })
  async getAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ChatActionView> {
    return chatActionViewSchema.parse(await this.actions.get(user.userId, id));
  }

  @Post('actions/:id/confirm')
  @Throttle({ default: ACTION_THROTTLE })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirma a ação (idempotente): agenda o post. Só o usuário confirma; o modelo não.',
    description:
      'Erros: 404 CHAT_ACTION_NOT_FOUND, 410 CHAT_ACTION_EXPIRED, 409 CHAT_ACTION_IN_PROGRESS / CHAT_ACTION_NOT_PENDING, 422 CHAT_ACTION_STALE / CHAT_ACTION_QUIET_HOURS, 429 CHAT_ACTION_DAILY_LIMIT / CADENCE_TOO_SOON / DAILY_CAP_REACHED, 403 (plano, conta ou conexões), 503 CHAT_QUOTA_UNAVAILABLE (Redis fora, nega).',
  })
  async confirmAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ChatActionView> {
    return chatActionViewSchema.parse(await this.actions.confirm(user.userId, id));
  }

  @Post('actions/:id/cancel')
  @Throttle({ default: ACTION_THROTTLE })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancela uma ação ainda aguardando confirmação',
    description:
      'Erros: 404 CHAT_ACTION_NOT_FOUND, 410 CHAT_ACTION_EXPIRED, 409 CHAT_ACTION_NOT_PENDING (já confirmada).',
  })
  async cancelAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ChatActionView> {
    return chatActionViewSchema.parse(await this.actions.cancel(user.userId, id));
  }

  @Post('actions/:id/undo')
  @Throttle({ default: ACTION_THROTTLE })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Desfaz uma ação confirmada, só antes do despacho (até 60 s antes do envio)',
    description:
      'Erros: 404 CHAT_ACTION_NOT_FOUND, 409 CHAT_ACTION_NOT_UNDOABLE (envio já começou, faltam menos de 60 s ou ação não confirmada).',
  })
  async undoAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ChatActionView> {
    return chatActionViewSchema.parse(await this.actions.undo(user.userId, id));
  }
}
