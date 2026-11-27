import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Rastreia, por escopo assíncrono, se alguma chamada HTTP de saída (`fetchWithTimeout`) chegou a
 * ser disparada. Serve para cobrar cota só de quem de fato consumiu a API externa: um provider
 * que rejeita a URL localmente (inválida, host de outra loja, ID ausente) ou que não consulta
 * produto (501) não chama `fetchWithTimeout` e, portanto, não gasta cota.
 */
const storage = new AsyncLocalStorage<{ called: boolean }>();

/** Executa `fn` e informa se ela (ou algo que ela aguardou) disparou chamada externa, mesmo se `fn` rejeitar. */
export async function trackOutboundCalls<T>(
  fn: () => Promise<T>,
): Promise<{ result: PromiseSettledResult<T>; called: boolean }> {
  const scope = { called: false };
  const result = await storage.run(scope, () =>
    (async () => fn())().then(
      (value): PromiseSettledResult<T> => ({ status: 'fulfilled', value }),
      (reason: unknown): PromiseSettledResult<T> => ({ status: 'rejected', reason }),
    ),
  );
  return { result, called: scope.called };
}

/** Chamado por `fetchWithTimeout` antes de cada requisição; sem escopo ativo não faz nada. */
export function markOutboundCall(): void {
  const scope = storage.getStore();
  if (scope) scope.called = true;
}
