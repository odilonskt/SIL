import {
  SocialPublishPayload,
  SocialPublisher,
} from '../modules/automation/publishers/social-publisher.interface';

/**
 * Contrato comum dos publishers com I/O (spec sales-post-publishing): nunca
 * lançam e classificam a falha como transitória (rede, 429, 5xx) ou permanente.
 * Credenciais sintéticas: nenhuma credencial real em teste.
 */
export function describePublisherContract(
  name: string,
  create: () => SocialPublisher,
  credential: string,
  payload: SocialPublishPayload = { message: 'oferta' },
  {
    // Publishers que exigem um campo no corpo (id, post_id...) falham com 200 não-JSON.
    nonJson200Succeeds = true,
    // Publishers cuja API devolve um identificador da publicação: 2xx sem ele falha, sem retry (#97).
    // Fica `true` só onde a API não dá o que conferir (ex.: LINE, que responde 200 com objeto vazio).
    unconfirmed200Succeeds = true,
    // Status e corpo que a API oficial devolve num sucesso real: prova que exigir confirmação não gera
    // falso negativo (um post publicado marcado como falha poderia ser reenviado e duplicado).
    confirmation,
  }: {
    nonJson200Succeeds?: boolean;
    unconfirmed200Succeeds?: boolean;
    confirmation?: { status?: number; body: string };
  } = {},
) {
  describe(`${name} (contrato)`, () => {
    let fetchSpy: jest.SpyInstance;

    // 101/204/205/304 não admitem corpo: `new Response('', { status: 204 })` lança.
    const NULL_BODY_STATUSES = [101, 204, 205, 304];
    const respond = (body: string, status: number) =>
      fetchSpy.mockImplementation(() =>
        Promise.resolve(
          new Response(NULL_BODY_STATUSES.includes(status) ? null : body, { status }),
        ),
      );

    beforeEach(() => {
      fetchSpy = jest.spyOn(global, 'fetch');
    });

    afterEach(() => {
      fetchSpy.mockRestore();
    });

    it('erro de rede vira falha transitória sem lançar nem vazar a mensagem', async () => {
      fetchSpy.mockRejectedValue(new TypeError('fetch failed segredo-interno'));

      const result = await create().publish(credential, payload);

      expect(result.success).toBe(false);
      expect(result.retryable).toBe(true);
      expect(result.errorMessage).not.toContain('segredo-interno');
    });

    it('requisição que nunca responde vira falha transitória sem lançar (timeout)', async () => {
      jest.useFakeTimers();
      try {
        fetchSpy.mockImplementation(() => new Promise(() => {}));

        const resultPromise = create().publish(credential, payload);
        const assertion = expect(resultPromise).resolves.toMatchObject({
          success: false,
          retryable: true,
        });

        await jest.advanceTimersByTimeAsync(15_000);
        await assertion;

        const result = await resultPromise;
        expect(result.errorMessage).toBeTruthy();
      } finally {
        jest.useRealTimers();
      }
    });

    it('credencial que não é JSON falha sem retry e sem chamar fetch', async () => {
      const result = await create().publish('nao-e-json', payload);

      expect(result.success).toBe(false);
      expect(result.retryable).not.toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('resposta não-JSON não lança', async () => {
      respond('<html>erro</html>', 400);
      await expect(create().publish(credential, payload)).resolves.toMatchObject({
        success: false,
      });

      respond('<html>ok</html>', 200);
      await expect(create().publish(credential, payload)).resolves.toMatchObject({
        success: nonJson200Succeeds,
      });
    });

    it('resposta JSON que não é um objeto (null) não lança', async () => {
      respond('null', 200);
      await expect(create().publish(credential, payload)).resolves.toMatchObject({
        success: nonJson200Succeeds,
      });
    });

    if (!unconfirmed200Succeeds) {
      it('2xx sem a confirmação da API falha sem retry e sem repassar o corpo', async () => {
        respond('{"foo":"corpo-de-terceiro"}', 200);

        const result = await create().publish(credential, payload);

        expect(result.success).toBe(false);
        expect(result.retryable).not.toBe(true);
        expect(result.errorMessage).toBeTruthy();
        expect(result.errorMessage).not.toContain('corpo-de-terceiro');
      });
    }

    if (confirmation) {
      it('resposta com a confirmação documentada da API é sucesso', async () => {
        respond(confirmation.body, confirmation.status ?? 200);

        await expect(create().publish(credential, payload)).resolves.toEqual({ success: true });
      });
    }

    it.each([429, 503])('HTTP %i é transitório', async (status) => {
      respond('{}', status);

      const result = await create().publish(credential, payload);

      expect(result).toMatchObject({ success: false, retryable: true });
    });

    it.each([400, 401, 403])('HTTP %i é permanente e não repassa o corpo', async (status) => {
      respond('{"error":"corpo-de-terceiro","message":"corpo-de-terceiro"}', status);

      const result = await create().publish(credential, payload);

      expect(result.success).toBe(false);
      expect(result.retryable).not.toBe(true);
      expect(result.errorMessage).not.toContain('corpo-de-terceiro');
    });
  });
}
