import { BaileysSessionManager } from './baileys-session.manager';

describe('BaileysSessionManager.dispatchMessages (alerta #18)', () => {
  const manager = () => new BaileysSessionManager({} as never, {} as never);
  const listeners = (m: BaileysSessionManager) =>
    (m as unknown as { messageListeners: Map<string, unknown> }).messageListeners;

  it('entrega o evento ao ouvinte do usuário', () => {
    const m = manager();
    const listener = jest.fn();
    listeners(m).set('u1', listener);
    const event = { messages: [], type: 'notify' };
    m.dispatchMessages('u1', event as never);
    expect(listener).toHaveBeenCalledWith(event);
  });

  it('evento fora do formato (sem messages) é ignorado', () => {
    const m = manager();
    const listener = jest.fn();
    listeners(m).set('u1', listener);
    m.dispatchMessages('u1', undefined as never);
    m.dispatchMessages('u1', { type: 'x' } as never);
    expect(listener).not.toHaveBeenCalled();
  });

  it('usuário sem ouvinte, chave de protótipo ou valor que não é função: nada é chamado', () => {
    const m = manager();
    listeners(m).set('u2', 'toString');
    const event = { messages: [] } as never;
    expect(() => m.dispatchMessages('u-desconhecido', event)).not.toThrow();
    expect(() => m.dispatchMessages('__proto__', event)).not.toThrow();
    expect(() => m.dispatchMessages('constructor', event)).not.toThrow();
    expect(() => m.dispatchMessages('u2', event)).not.toThrow();
  });
});
