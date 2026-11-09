import { UnauthorizedException } from '@nestjs/common';
import { DiscordBotService } from '../application/discord-bot.service';
import { DiscordSignatureVerifier } from '../infrastructure/discord-signature.verifier';
import {
  DiscordInteraction,
  DiscordInteractionType,
} from '../interfaces/discord-interaction.interface';
import { DiscordBotController } from './discord-bot.controller';

const RAW_BODY = Buffer.from('{"type":1}');
const ping = { type: DiscordInteractionType.PING, id: 'i-1' } as DiscordInteraction;
const command = {
  type: DiscordInteractionType.APPLICATION_COMMAND,
  id: 'i-2',
  data: { name: 'logs' },
} as DiscordInteraction;
const COMMAND_REPLY = { type: 4, data: { content: 'ok' } };

function build(signatureIsValid: boolean) {
  const service = { handleCommand: jest.fn().mockResolvedValue(COMMAND_REPLY) };
  const verifier = { verify: jest.fn().mockReturnValue(signatureIsValid) };
  const controller = new DiscordBotController(
    service as unknown as DiscordBotService,
    verifier as unknown as DiscordSignatureVerifier,
  );
  return { controller, service, verifier };
}

describe('DiscordBotController.interactions', () => {
  // O Discord testa o endpoint de propósito com assinatura inválida e exige 401; com outro status ele
  // remove a URL de interações.
  it.each([
    ['assinatura inválida', 'abcd', '1700000000'],
    ['sem os cabeçalhos de assinatura', undefined, undefined],
  ])('%s -> 401 e nada é processado', async (_label, signature, timestamp) => {
    const { controller, service } = build(false);

    const error = await controller
      .interactions(command, signature, timestamp, RAW_BODY)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getStatus()).toBe(401);
    expect(service.handleCommand).not.toHaveBeenCalled();
  });

  it('entrega ao verificador os cabeçalhos e o corpo bruto, sem tocar neles', async () => {
    const { controller, verifier } = build(true);

    await controller.interactions(ping, 'sig', 'ts', RAW_BODY);

    expect(verifier.verify).toHaveBeenCalledWith('sig', 'ts', RAW_BODY);
  });

  it('PING com assinatura válida responde PONG (type 1) sem chamar o serviço', async () => {
    const { controller, service } = build(true);

    await expect(controller.interactions(ping, 'sig', 'ts', RAW_BODY)).resolves.toEqual({
      type: 1,
    });

    expect(service.handleCommand).not.toHaveBeenCalled();
  });

  it('comando com assinatura válida vai para o serviço e devolve a resposta dele', async () => {
    const { controller, service } = build(true);

    await expect(controller.interactions(command, 'sig', 'ts', RAW_BODY)).resolves.toBe(
      COMMAND_REPLY,
    );

    expect(service.handleCommand).toHaveBeenCalledWith(command);
  });
});
