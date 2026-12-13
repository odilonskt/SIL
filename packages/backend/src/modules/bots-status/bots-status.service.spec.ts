import { BotsStatusService } from './bots-status.service';

// BR-CHAN-022: links dos bots montados no backend, a partir do ambiente validado.
describe('BotsStatusService', () => {
  const build = (env: Record<string, string | undefined>, user = {}, allowOwnBot = false) => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(user) } };
    const config = { get: jest.fn((k: string) => env[k]) };
    const planAccess = { canUseOwnBot: jest.fn().mockResolvedValue(allowOwnBot) };
    const service = new BotsStatusService(prisma as never, config as never, planAccess as never);
    return { service, prisma, planAccess };
  };

  it('Telegram configurado: links do bot, de adicionar ao grupo e ao canal', async () => {
    const { service } = build({ TELEGRAM_BOT_USERNAME: 'sil_bot' });

    const { telegram } = await service.getStatus('u1');

    expect(telegram).toEqual({
      available: true,
      linked: false,
      botUrl: 'https://t.me/sil_bot',
      addToGroupUrl: 'https://t.me/sil_bot?startgroup=conectar',
      addToChannelUrl: 'https://t.me/sil_bot?startchannel=conectar&admin=post_messages',
    });
  });

  it.each([
    ['ausente', undefined],
    ['com caracteres de URL', 'sil_bot/../x?y=1'],
    ['curto demais', 'ab'],
  ])('username do Telegram %s: bot indisponível e nenhum link montado', async (_n, username) => {
    const { service } = build({ TELEGRAM_BOT_USERNAME: username });

    const { telegram } = await service.getStatus('u1');

    expect(telegram).toMatchObject({ available: false, botUrl: null, addToGroupUrl: null });
  });

  it('Discord: DISCORD_INVITE_URL tem prioridade', async () => {
    const { service } = build({
      DISCORD_INVITE_URL: 'https://discord.gg/abc',
      DISCORD_APPLICATION_ID: '123456789012345678',
    });

    expect((await service.getStatus('u1')).discord).toMatchObject({
      available: true,
      inviteUrl: 'https://discord.gg/abc',
    });
  });

  it('Discord: sem convite usa o OAuth2 do aplicativo com as permissões mínimas', async () => {
    const { service } = build({ DISCORD_APPLICATION_ID: '123456789012345678' });

    const { discord } = await service.getStatus('u1');

    expect(discord.inviteUrl).toBe(
      'https://discord.com/oauth2/authorize?client_id=123456789012345678&scope=bot%20applications.commands&permissions=19456',
    );
  });

  it('Discord: id de aplicativo que não é número não vira link', async () => {
    const { service } = build({ DISCORD_APPLICATION_ID: '1&scope=admin' });

    expect((await service.getStatus('u1')).discord).toMatchObject({
      available: false,
      inviteUrl: null,
    });
  });

  it('bot não configurado: nada disponível, sem link quebrado', async () => {
    const { service } = build({});

    const status = await service.getStatus('u1');

    expect(status.telegram.available).toBe(false);
    expect(status.discord.available).toBe(false);
  });

  it('linked reflete o vínculo e allowOwnBot vem do plano', async () => {
    const { service, planAccess, prisma } = build(
      { TELEGRAM_BOT_USERNAME: 'sil_bot' },
      { telegramChatId: '123', discordUserId: null },
      true,
    );

    const status = await service.getStatus('u1');

    expect(status.telegram.linked).toBe(true);
    expect(status.discord.linked).toBe(false);
    expect(status.allowOwnBot).toBe(true);
    expect(planAccess.canUseOwnBot).toHaveBeenCalledWith('u1');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      select: { telegramChatId: true, discordUserId: true },
    });
  });

  it('a resposta nunca carrega token, segredo nem o id do usuário na rede', async () => {
    const { service } = build(
      {
        TELEGRAM_BOT_USERNAME: 'sil_bot',
        TELEGRAM_BOT_TOKEN: 'TOKEN-SECRETO',
        DISCORD_BOT_TOKEN: 'DISCORD-SECRETO',
      },
      { telegramChatId: '777', discordUserId: '888' },
    );

    const body = JSON.stringify(await service.getStatus('u1'));

    expect(body).not.toMatch(/SECRETO|777|888/);
  });
});
