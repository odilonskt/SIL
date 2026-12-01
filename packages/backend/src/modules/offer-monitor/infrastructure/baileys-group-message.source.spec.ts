import { BaileysSessionManager } from '../../zapi/infrastructure/baileys-session.manager';
import {
  BaileysGroupMessageSource,
  RawGroupMessage,
  toGroupText,
} from './baileys-group-message.source';

const GROUP = '120363430845284251@g.us';
const NOW = new Date('2026-11-27T12:00:00Z');

const raw = (over: Record<string, unknown> = {}): RawGroupMessage =>
  ({
    key: { remoteJid: GROUP, fromMe: false, participant: '5531999990000@s.whatsapp.net' },
    pushName: 'Fulano de Tal',
    message: { conversation: 'https://loja.com/p/9' },
    messageTimestamp: 1_790_000_000,
    ...over,
  }) as RawGroupMessage;

describe('toGroupText', () => {
  it('extrai só grupo, texto e hora; o remetente não tem como sair', () => {
    const out = toGroupText(raw(), NOW);
    expect(out).toEqual({
      groupId: GROUP,
      text: 'https://loja.com/p/9',
      receivedAt: new Date(1_790_000_000 * 1000),
    });
    const json = JSON.stringify(out);
    for (const leaked of ['5531999990000', 'Fulano', 'participant', 'pushName']) {
      expect(json).not.toContain(leaked);
    }
  });

  it('lê extendedTextMessage e usa a hora atual sem timestamp', () => {
    const out = toGroupText(
      raw({ message: { extendedTextMessage: { text: 'oi' } }, messageTimestamp: null }),
      NOW,
    );
    expect(out).toMatchObject({ text: 'oi', receivedAt: NOW });
  });

  it.each([
    ['mensagem nossa', { key: { remoteJid: GROUP, fromMe: true } }],
    ['conversa individual', { key: { remoteJid: '5531@s.whatsapp.net', fromMe: false } }],
    ['sem texto (imagem)', { message: { imageMessage: {} } }],
    ['sem mensagem', { message: null }],
  ])('descarta %s', (_name, over) => {
    expect(toGroupText(raw(over), NOW)).toBeNull();
  });
});

describe('BaileysGroupMessageSource', () => {
  const build = (connected = true) => {
    let listener: ((event: unknown) => void) | undefined;
    const sessions = {
      addMessageListener: jest.fn(async (_u: string, l: (event: unknown) => void) => {
        listener = connected ? l : undefined;
        return connected;
      }),
      removeMessageListener: jest.fn(),
    };
    const source = new BaileysGroupMessageSource(sessions as unknown as BaileysSessionManager);
    const handler = jest.fn(async (_message: unknown) => undefined);
    source.subscribe(handler);
    return { source, sessions, handler, emit: (e: unknown) => listener?.(e) };
  };
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('entrega só mensagens notify dos grupos pedidos, sem campos do remetente', async () => {
    const { source, handler, emit } = build();
    await source.listen('u1', ['120363430845284251-group']);
    emit({ type: 'append', messages: [raw()] });
    emit({ type: 'notify', messages: [raw({ key: { remoteJid: '999@g.us', fromMe: false } })] });
    emit({ type: 'notify', messages: [raw()] });
    await flush();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(Object.keys(handler.mock.calls[0][0] as object).sort()).toEqual([
      'groupId',
      'receivedAt',
      'text',
      'userId',
    ]);
  });

  it('sem sessão conectada não escuta; stop libera o ouvinte', async () => {
    const off = build(false);
    expect(await off.source.listen('u1', [GROUP])).toBe(false);
    off.emit({ type: 'notify', messages: [raw()] });
    await flush();
    expect(off.handler).not.toHaveBeenCalled();

    const on = build();
    await on.source.listen('u1', [GROUP]);
    on.source.stop('u1');
    on.emit({ type: 'notify', messages: [raw()] });
    await flush();
    expect(on.sessions.removeMessageListener).toHaveBeenCalledWith('u1');
    expect(on.handler).not.toHaveBeenCalled();
  });

  it('falha do tratador não derruba o processo', async () => {
    const { source, handler, emit } = build();
    handler.mockRejectedValueOnce(new Error('boom'));
    await source.listen('u1', [GROUP]);
    emit({ type: 'notify', messages: [raw()] });
    await expect(flush()).resolves.toBeUndefined();
  });
});
