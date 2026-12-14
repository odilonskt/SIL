import { BaileysSessionManager, MessagesUpsert } from './baileys-session.manager';

// Despacho dos ouvintes de mensagens (#811): só função registrada, nunca chave de protótipo.
type Internals = {
  messageListeners: Map<string, unknown>;
  dispatchMessages(userId: string, event: MessagesUpsert): void;
};

describe('BaileysSessionManager: ouvintes de mensagens', () => {
  const event = { messages: [], type: 'notify' } as unknown as MessagesUpsert;
  const make = () => new BaileysSessionManager({} as never, {} as never) as unknown as Internals;

  it('chama o ouvinte registrado do usuário', () => {
    const manager = make();
    const listener = jest.fn();
    manager.messageListeners.set('u1', listener);

    manager.dispatchMessages('u1', event);

    expect(listener).toHaveBeenCalledWith(event);
  });

  it('evento fora do formato (sem messages) é ignorado', () => {
    const manager = make();
    const listener = jest.fn();
    manager.messageListeners.set('u1', listener);

    manager.dispatchMessages('u1', undefined as never);
    manager.dispatchMessages('u1', { type: 'x' } as never);

    expect(listener).not.toHaveBeenCalled();
  });

  it('valor que não é função no mapa é ignorado, sem lançar', () => {
    const manager = make();
    manager.messageListeners.set('u1', 'não sou função');

    expect(() => manager.dispatchMessages('u1', event)).not.toThrow();
  });

  it.each(['__proto__', 'constructor', 'prototype', 'toString', 'desconhecido'])(
    'userId %s sem ouvinte registrado não chama nada',
    (userId) => {
      const manager = make();

      expect(() => manager.dispatchMessages(userId, event)).not.toThrow();
    },
  );

  it.each(['__proto__', 'constructor', 'prototype'])(
    'não registra ouvinte para a chave de protótipo %s',
    async (userId) => {
      const manager = make();
      const listener = jest.fn();

      await expect(
        (manager as unknown as BaileysSessionManager).addMessageListener(userId, listener),
      ).resolves.toBe(false);
      manager.dispatchMessages(userId, event);

      expect(listener).not.toHaveBeenCalled();
    },
  );
});
