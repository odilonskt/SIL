import { ApiClient } from '../client';
import { allTools, runTool } from '../server';

const SECRET = 'sk_super_secret_key';
const config = { apiUrl: 'http://api.test', apiKey: SECRET };

function toolByName(name: string) {
  const tool = allTools.find((t) => t.name === name);
  if (!tool) throw new Error(`tool ${name} não existe`);
  return tool;
}

describe('ferramentas MCP', () => {
  it('expõe exatamente as 5 ferramentas somente leitura', () => {
    expect(allTools.map((t) => t.name).sort()).toEqual([
      'get_clicks_by_marketplace',
      'get_random_product',
      'get_stats',
      'get_top_products',
      'list_products',
    ]);
    for (const tool of allTools) expect(tool.description).toMatch(/Somente leitura/);
  });

  it.each([
    ['list_products', { page: 1, limit: 5 }, 'http://api.test/public-api/products?page=1&limit=5'],
    ['get_random_product', { category: 'c1' }, 'http://api.test/public-api/products/random?category=c1'],
    ['get_stats', {}, 'http://api.test/public-api/metrics/stats'],
    ['get_top_products', {}, 'http://api.test/public-api/metrics/top-products'],
    ['get_clicks_by_marketplace', {}, 'http://api.test/public-api/metrics/clicks-by-marketplace'],
  ])('%s chama o endpoint certo', async (name, args, expectedUrl) => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 1 })));
    const result = await runTool(toolByName(name), new ApiClient(config, { fetchImpl }), args);

    expect(String(fetchImpl.mock.calls[0][0])).toBe(expectedUrl);
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain('"ok": 1');
  });

  it('valida a entrada (limit acima de 50 é erro e não chama a API)', async () => {
    const fetchImpl = jest.fn();
    const result = await runTool(toolByName('list_products'), new ApiClient(config, { fetchImpl }), {
      limit: 500,
    });

    expect(result.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('erro 401 volta como isError sem a chave', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response('{}', { status: 401 }));
    const result = await runTool(toolByName('get_stats'), new ApiClient(config, { fetchImpl }), {});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/401/);
    expect(result.content[0].text).not.toContain(SECRET);
  });
});
