import { AuthBlobStore, BaileysAuthLib, loadAuthState } from './baileys-auth-state';

const lib: BaileysAuthLib = {
  BufferJSON: { replacer: (_k, v) => v, reviver: (_k, v) => v },
  initAuthCreds: () => ({ registrationId: 7 }) as never,
  proto: { Message: { AppStateSyncKeyData: { fromObject: (o) => ({ wrapped: o }) } } },
};

function memoryStore(initial: string | null = null): AuthBlobStore & { blob: string | null } {
  const store = {
    blob: initial,
    read: async () => store.blob,
    write: async (blob: string) => {
      store.blob = blob;
    },
  };
  return store;
}

describe('loadAuthState', () => {
  it('sem sessão salva cria credenciais novas', async () => {
    const { state } = await loadAuthState(memoryStore(), lib);
    expect(state.creds).toEqual({ registrationId: 7 });
  });

  it('grava as chaves e restaura na próxima abertura', async () => {
    const store = memoryStore();
    const first = await loadAuthState(store, lib);
    await first.state.keys.set({ 'pre-key': { '1': { public: 'a' } as never } });

    const second = await loadAuthState(store, lib);
    expect(await second.state.keys.get('pre-key', ['1', '2'])).toEqual({ '1': { public: 'a' } });
  });

  it('chave removida (valor nulo) some do blob', async () => {
    const store = memoryStore();
    const { state } = await loadAuthState(store, lib);
    await state.keys.set({ 'pre-key': { '1': { public: 'a' } as never } });
    await state.keys.set({ 'pre-key': { '1': null as never } });
    expect(await state.keys.get('pre-key', ['1'])).toEqual({});
  });

  it('app-state-sync-key volta como objeto do protobuf', async () => {
    const { state } = await loadAuthState(memoryStore(), lib);
    await state.keys.set({ 'app-state-sync-key': { k: { keyData: 'x' } as never } });
    expect(await state.keys.get('app-state-sync-key', ['k'])).toEqual({
      k: { wrapped: { keyData: 'x' } },
    });
  });
});
