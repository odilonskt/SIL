import { chatSourceSchema } from '../contract';
import {
  createOfertasDosMonitoresTool,
  MONITOR_OFFERS_NOTE,
  type MonitorOffersPort,
} from './ofertas-dos-monitores.tool';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function build(rows: { url: string; status: string }[]) {
  const findRecentOffers = jest.fn(async () => rows);
  const port: MonitorOffersPort = { findRecentOffers };
  return { tool: createOfertasDosMonitoresTool(port), findRecentOffers };
}

async function run(tool: ReturnType<typeof build>['tool'], params: Record<string, unknown> = {}) {
  const raw = await tool.execute({ userId: USER_A }, tool.params.parse(params));
  return { raw, shown: tool.output.parse(raw) as Record<string, unknown> };
}

describe('ofertas_dos_monitores', () => {
  it('conta por loja, ordena e soma publicadas', async () => {
    const { tool, findRecentOffers } = build([
      { url: 'https://www.amazon.com.br/dp/1', status: 'PUBLISHED' },
      { url: 'https://amazon.com.br/dp/2', status: 'QUEUED' },
      { url: 'https://shopee.com.br/p/3', status: 'DISCARDED' },
      { url: 'https://amazon.com.br/dp/4', status: 'PUBLISHED' },
    ]);
    const { shown } = await run(tool, { days: 3 });

    expect(findRecentOffers).toHaveBeenCalledWith(USER_A, expect.any(Date), 500);
    expect(shown).toEqual({
      available: true,
      window: 'últimos 3 dias',
      total: 4,
      turnedIntoPosts: 2,
      partial: false,
      storesOmitted: 0,
      stores: [
        { store: 'amazon.com.br', offers: 3 },
        { store: 'shopee.com.br', offers: 1 },
      ],
      note: MONITOR_OFFERS_NOTE,
    });
  });

  it('encurtador de loja conhecida volta à loja; genérico vira grupo à parte', async () => {
    const { tool } = build([
      { url: 'https://amzn.to/abc', status: 'QUEUED' },
      { url: 'https://amazon.com.br/dp/2', status: 'QUEUED' },
      { url: 'https://bit.ly/x', status: 'QUEUED' },
      { url: 'https://bit.ly/y', status: 'QUEUED' },
    ]);
    const { shown } = await run(tool);

    expect(shown.stores).toEqual([
      { store: 'amazon.com.br', offers: 2 },
      { store: 'link encurtado (loja não identificada)', offers: 2 },
    ]);
  });

  it('subdomínio e encurtador da mesma loja entram num grupo só', async () => {
    const { tool } = build([
      { url: 'https://s.shopee.com.br/abc', status: 'QUEUED' },
      { url: 'https://shp.ee/x', status: 'QUEUED' },
      { url: 'https://shopee.com.br/p/1', status: 'QUEUED' },
      { url: 'https://produto.mercadolivre.com.br/MLB-1', status: 'QUEUED' },
      { url: 'https://meli.la/z', status: 'QUEUED' },
    ]);
    const { shown } = await run(tool);

    expect(shown.stores).toEqual([
      { store: 'shopee.com.br', offers: 3 },
      { store: 'mercadolivre.com.br', offers: 2 },
    ]);
  });

  it('mais lojas que o teto da lista: partial e storesOmitted dizem que faltou loja', async () => {
    const rows = Array.from({ length: 11 }, (_, i) => ({
      url: `https://loja${i}.com.br/p/1`,
      status: 'QUEUED',
    }));
    const { shown } = await run(build(rows).tool);

    expect(shown.total).toBe(11);
    expect((shown.stores as unknown[]).length).toBe(10);
    expect(shown.storesOmitted).toBe(1);
    expect(shown.partial).toBe(true);
  });

  it('marca partial quando a amostra bate o teto de 500', async () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({
      url: `https://shopee.com.br/p/${i}`,
      status: 'QUEUED',
    }));
    const { shown } = await run(build(rows).tool);

    expect(shown.partial).toBe(true);
    expect(shown.total).toBe(500);
  });

  it('janela padrão de 7 dias', async () => {
    const { tool, findRecentOffers } = build([
      { url: 'https://shopee.com.br/p/1', status: 'QUEUED' },
    ]);
    const { shown } = await run(tool);

    expect(shown.window).toBe('últimos 7 dias');
    const since = (findRecentOffers.mock.calls[0] as unknown as [string, Date])[1];
    expect(Date.now() - since.getTime()).toBeGreaterThan(6.9 * 86_400_000);
  });

  it('sem ofertas ou só URL inválida: available false, sem número inventado', async () => {
    const empty = await run(build([]).tool);
    const invalid = await run(build([{ url: 'não é url', status: 'QUEUED' }]).tool);

    expect(empty.shown.available).toBe(false);
    expect(invalid.shown.available).toBe(false);
  });

  it('recusa days fora de 1 a 30 e campo extra (userId nunca vem do modelo)', () => {
    const { tool } = build([]);
    expect(tool.params.safeParse({ days: 0 }).success).toBe(false);
    expect(tool.params.safeParse({ days: 31 }).success).toBe(false);
    expect(tool.params.safeParse({ userId: USER_A }).success).toBe(false);
  });

  it('a saída não carrega URL nem produto, só loja e contagem', async () => {
    const { tool } = build([{ url: 'https://shopee.com.br/p/123?x=1', status: 'QUEUED' }]);
    const { raw } = await run(tool);

    expect(JSON.stringify(raw)).not.toContain('/p/123');
  });

  it('fonte válida só com dado', async () => {
    const { tool } = build([{ url: 'https://shopee.com.br/p/1', status: 'QUEUED' }]);
    const { raw } = await run(tool);
    const sources = tool.toSources!(raw, raw);

    expect(sources).toHaveLength(1);
    expect(chatSourceSchema.safeParse(sources[0]).success).toBe(true);
    expect(tool.toSources!({ available: false, reason: 'x' }, {})).toEqual([]);
  });
});
