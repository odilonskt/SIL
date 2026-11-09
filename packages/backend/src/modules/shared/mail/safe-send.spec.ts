import { Logger } from '@nestjs/common';
import { maskEmails, runMailBatch, sendMailBestEffort } from './safe-send';

describe('maskEmails', () => {
  it('troca cada endereço por [e-mail] e preserva o resto do texto', () => {
    expect(maskEmails('550 5.1.1 <segredo@exemplo.com>: Recipient rejected')).toBe(
      '550 5.1.1 <[e-mail]>: Recipient rejected',
    );
    expect(maskEmails('de a@b.co para Fulano <fulano+tag@sub.exemplo.com.br>')).toBe(
      'de [e-mail] para Fulano <[e-mail]>',
    );
  });

  it('não mexe em texto sem endereço', () => {
    expect(maskEmails('connect ECONNREFUSED 127.0.0.1:6379')).toBe(
      'connect ECONNREFUSED 127.0.0.1:6379',
    );
  });
});

describe('sendMailBestEffort', () => {
  function build() {
    const logger = new Logger('teste');
    const error = jest.spyOn(logger, 'error').mockImplementation();
    return { logger, error };
  }

  it('devolve true quando o envio é aceito (true ou sem retorno)', async () => {
    const { logger, error } = build();

    await expect(sendMailBestEffort(logger, 'x', async () => true)).resolves.toBe(true);
    await expect(sendMailBestEffort(logger, 'x', async () => undefined)).resolves.toBe(true);
    expect(error).not.toHaveBeenCalled();
  });

  it('devolve false sem lançar quando o envio rejeita, e registra o rótulo no log', async () => {
    const { logger, error } = build();

    await expect(
      sendMailBestEffort(logger, 'support.ticket-created', async () => {
        throw new Error('SMTP down');
      }),
    ).resolves.toBe(false);

    expect(error).toHaveBeenCalledTimes(1);
    const logged = String(error.mock.calls[0][0]);
    expect(logged).toContain('support.ticket-created');
    expect(logged).toContain('SMTP down');
  });

  it('o log nunca traz o endereço, mesmo quando a mensagem do erro o contém', async () => {
    const { logger, error } = build();

    await sendMailBestEffort(logger, 'x', async () => {
      throw new Error('550 <segredo@exemplo.com>: Recipient address rejected');
    });

    expect(String(error.mock.calls[0][0])).not.toContain('segredo@exemplo.com');
  });

  it('erro lançado de forma síncrona também vira false', async () => {
    const { logger } = build();

    await expect(
      sendMailBestEffort(logger, 'x', () => {
        throw new TypeError('montagem da mensagem');
      }),
    ).resolves.toBe(false);
  });

  it('devolve false, sem log duplicado, quando o MailService informa que não enfileirou', async () => {
    const { logger, error } = build();

    // MailService já registrou a falha ao enfileirar; aqui só se propaga o resultado.
    await expect(sendMailBestEffort(logger, 'x', async () => false)).resolves.toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it('limita o tamanho do que vai ao log', async () => {
    const { logger, error } = build();

    await sendMailBestEffort(logger, 'x', async () => {
      throw new Error('a'.repeat(5000));
    });

    expect(String(error.mock.calls[0][0]).length).toBeLessThan(400);
  });
});

describe('runMailBatch', () => {
  it('conta enviados quando todos entram na fila (true ou sem retorno)', async () => {
    const send = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(undefined);

    await expect(runMailBatch(['a', 'b'], send)).resolves.toEqual({
      total: 2,
      enqueued: 2,
      failed: 0,
    });
  });

  it('lote com 1 falha entre 3 envia 2 e relata 1; o erro não interrompe os demais', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error('falhou'))
      .mockResolvedValueOnce(true);

    const result = await runMailBatch(['a', 'b', 'c'], send);

    expect(send).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ total: 3, enqueued: 2, failed: 1 });
  });

  it('um envio que devolve false (não enfileirou) conta como falha', async () => {
    const send = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await expect(runMailBatch(['a', 'b'], send)).resolves.toEqual({
      total: 2,
      enqueued: 1,
      failed: 1,
    });
  });

  it('send que lança de forma síncrona não derruba o lote', async () => {
    const send = jest
      .fn<Promise<unknown>, [string]>()
      .mockImplementationOnce(() => {
        throw new Error('síncrono');
      })
      .mockResolvedValueOnce(true);

    await expect(runMailBatch(['a', 'b'], send)).resolves.toEqual({
      total: 2,
      enqueued: 1,
      failed: 1,
    });
  });

  it('lote vazio devolve zeros e não chama send', async () => {
    const send = jest.fn();

    await expect(runMailBatch([], send)).resolves.toEqual({ total: 0, enqueued: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });
});
