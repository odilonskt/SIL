import type { AuthenticationState, SignalDataTypeMap } from 'baileys';

/** O que o Baileys oferece e usamos aqui (carregado dinamicamente: o pacote é só ESM). */
export interface BaileysAuthLib {
  BufferJSON: {
    replacer: (key: string, value: unknown) => unknown;
    reviver: (key: string, value: unknown) => unknown;
  };
  initAuthCreds: () => AuthenticationState['creds'];
  proto: { Message: { AppStateSyncKeyData: { fromObject: (value: object) => unknown } } };
}

/** Onde o blob da sessão fica (cifrado) entre reinícios. */
export interface AuthBlobStore {
  read(): Promise<string | null>;
  write(blob: string): Promise<void>;
}

/**
 * Estado de autenticação do Baileys guardado como UM blob JSON cifrado (credenciais + chaves Signal), em vez de
 * arquivos soltos em disco: a sessão dá acesso total ao WhatsApp do usuário e não pode ficar em texto puro.
 * shortcut: reescreve o blob inteiro a cada mudança de chave; trocar por um hash por chave se houver muitas sessões.
 */
export async function loadAuthState(store: AuthBlobStore, lib: BaileysAuthLib) {
  const raw = await store.read();
  const saved = raw
    ? (JSON.parse(raw, lib.BufferJSON.reviver) as {
        creds: AuthenticationState['creds'];
        keys: Record<string, Record<string, unknown>>;
      })
    : null;
  const creds = saved?.creds ?? lib.initAuthCreds();
  const keys: Record<string, Record<string, unknown>> = saved?.keys ?? {};

  let queue: Promise<void> = Promise.resolve();
  const persist = () => {
    queue = queue
      .then(() => store.write(JSON.stringify({ creds, keys }, lib.BufferJSON.replacer)))
      .catch(() => undefined);
    return queue;
  };

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async (type, ids) => {
        const data: { [id: string]: SignalDataTypeMap[typeof type] } = {};
        for (const id of ids) {
          let value = keys[type]?.[id];
          if (type === 'app-state-sync-key' && value) {
            value = lib.proto.Message.AppStateSyncKeyData.fromObject(value as object);
          }
          if (value) {
            data[id] = value as SignalDataTypeMap[typeof type];
          }
        }
        return data;
      },
      set: async (data) => {
        for (const [type, entries] of Object.entries(data)) {
          keys[type] ??= {};
          for (const [id, value] of Object.entries(entries ?? {})) {
            if (value) {
              keys[type][id] = value;
            } else {
              delete keys[type][id];
            }
          }
        }
        await persist();
      },
    },
  };
  return { state, saveCreds: persist };
}
