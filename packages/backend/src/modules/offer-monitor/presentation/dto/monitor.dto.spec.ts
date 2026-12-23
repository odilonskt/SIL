import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMonitorDto } from './monitor.dto';

const valid = () => ({
  name: 'Ofertas Tech',
  destinationConnectionId: '3f2b8c1e-6d4a-4b7e-9c2a-1d5e8f7a9b0c',
  intervalSeconds: 600,
  windowStartHour: 8,
  windowEndHour: 22,
  sources: [{ kind: 'PAGE_SCAN', url: 'https://blog.exemplo.com/ofertas' }],
});

const errorsOf = async (over: Record<string, unknown>) =>
  validate(plainToInstance(CreateMonitorDto, { ...valid(), ...over }), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

describe('CreateMonitorDto (borda HTTP)', () => {
  it('aceita um corpo válido, com e sem os opcionais', async () => {
    expect(await errorsOf({})).toEqual([]);
    expect(
      await errorsOf({ minDiscountPct: 20, keywords: ['perfume'], stores: ['SHOPEE'] }),
    ).toEqual([]);
  });

  it.each([
    ['intervalo abaixo de 60 s', { intervalSeconds: 59 }],
    ['aceite que não é booleano', { acceptedRisk: 'true' }],
    ['intervalo fracionado', { intervalSeconds: 600.5 }],
    ['hora 24', { windowStartHour: 24 }],
    ['hora negativa', { windowEndHour: -1 }],
    ['desconto acima de 95', { minDiscountPct: 96 }],
    ['nome vazio', { name: '' }],
    ['nome gigante', { name: 'x'.repeat(101) }],
    ['destino que não é uuid', { destinationConnectionId: 'abc' }],
    ['loja que não existe', { stores: ['LOJA_INVENTADA'] }],
    ['palavra-chave gigante', { keywords: ['x'.repeat(61)] }],
    ['palavras-chave demais', { keywords: Array.from({ length: 21 }, () => 'a') }],
    ['sem fontes', { sources: [] }],
    [
      'fontes demais',
      {
        sources: Array.from({ length: 26 }, () => ({ kind: 'PAGE_SCAN', url: 'https://a.com/x' })),
      },
    ],
    ['tipo de fonte inválido', { sources: [{ kind: 'SCRAPE_TUDO', url: 'https://a.com' }] }],
    ['página sem url', { sources: [{ kind: 'PAGE_SCAN' }] }],
    ['página em http', { sources: [{ kind: 'PAGE_SCAN', url: 'http://a.com/x' }] }],
    ['grupo sem id', { sources: [{ kind: 'WHATSAPP_GROUP' }] }],
    [
      'grupo com id de caminho',
      { sources: [{ kind: 'WHATSAPP_GROUP', groupId: '../etc/passwd' }] },
    ],
  ])('recusa: %s', async (_name, over) => {
    expect((await errorsOf(over)).length).toBeGreaterThan(0);
  });

  it('campos desconhecidos (ex.: userId, status, role vindos do cliente) são recusados', async () => {
    for (const extra of [
      { userId: 'outro' },
      { status: 'ACTIVE' },
      { role: 'ADMIN' },
      { consecutiveFailures: 0 },
    ]) {
      expect((await errorsOf(extra)).length).toBeGreaterThan(0);
    }
  });
});
