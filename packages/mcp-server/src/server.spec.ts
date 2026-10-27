import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ApiClient } from './client';
import { createServer } from './server';

const SECRET = 'sk_super_secret_key';
const config = { apiUrl: 'http://api.test', apiKey: SECRET };

async function connect(fetchImpl: jest.Mock) {
  const server = createServer(new ApiClient(config, { fetchImpl: fetchImpl as unknown as typeof fetch }));
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server };
}

describe('servidor MCP (protocolo)', () => {
  it('lista as 5 ferramentas com schema de entrada', async () => {
    const { client, server } = await connect(jest.fn());
    const { tools } = await client.listTools();

    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_clicks_by_marketplace',
      'get_random_product',
      'get_stats',
      'get_top_products',
      'list_products',
    ]);
    const listProducts = tools.find((t) => t.name === 'list_products');
    expect(listProducts?.inputSchema.type).toBe('object');
    expect(listProducts?.inputSchema.properties).toHaveProperty('limit');

    await client.close();
    await server.close();
  });

  it('callTool chama a API com a chave no header e devolve o JSON', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(JSON.stringify({ totalClicks: 7 })));
    const { client, server } = await connect(fetchImpl);

    const result = await client.callTool({ name: 'get_stats', arguments: {} });

    expect(result.isError).toBeFalsy();
    expect((result.content as { text: string }[])[0].text).toContain('"totalClicks": 7');
    expect(String(fetchImpl.mock.calls[0][0])).toBe('http://api.test/public-api/metrics/stats');
    expect(fetchImpl.mock.calls[0][1].headers['X-API-Key']).toBe(SECRET);

    await client.close();
    await server.close();
  });

  it('erro da API chega como isError sem vazar a chave', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response('{}', { status: 403 }));
    const { client, server } = await connect(fetchImpl);

    const result = await client.callTool({ name: 'get_top_products', arguments: {} });
    const text = (result.content as { text: string }[])[0].text;

    expect(result.isError).toBe(true);
    expect(text).toMatch(/403/);
    expect(text).not.toContain(SECRET);

    await client.close();
    await server.close();
  });

  it('entrada inválida é rejeitada sem chamar a API', async () => {
    const fetchImpl = jest.fn();
    const { client, server } = await connect(fetchImpl);

    const result = await client
      .callTool({ name: 'list_products', arguments: { limit: 500 } })
      .catch((e: Error) => ({ isError: true, content: [{ text: e.message }] }));

    expect(result.isError).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();

    await client.close();
    await server.close();
  });

  it('ferramenta inexistente não derruba o servidor', async () => {
    const { client, server } = await connect(jest.fn());

    const result = await client
      .callTool({ name: 'delete_everything', arguments: {} })
      .catch((e: Error) => ({ isError: true, content: [{ text: e.message }] }));
    expect(result.isError).toBe(true);

    const { tools } = await client.listTools();
    expect(tools).toHaveLength(5);

    await client.close();
    await server.close();
  });
});
