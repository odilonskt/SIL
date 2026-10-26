import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ApiClient, ApiError } from './api-client';
import { createServer } from './server';

async function connect(get: jest.Mock): Promise<Client> {
  const server = createServer({ get } as unknown as ApiClient);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function textOf(result: unknown): string {
  return (result as { content: { text: string }[] }).content[0].text;
}

describe('MCP server (smoke)', () => {
  it('lists exactly the seven tools, all read-only', async () => {
    const client = await connect(jest.fn());

    const { tools } = await client.listTools();

    expect(tools).toHaveLength(7);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.destructiveHint).toBe(false);
      expect(tool.description).toBeTruthy();
    }
    await client.close();
  });

  it('returns tool data as JSON text', async () => {
    const get = jest.fn().mockResolvedValue({ totalLinks: 2, totalClicks: 5, totalCampaigns: 0, activeCampaigns: 0 });
    const client = await connect(get);

    const result = await client.callTool({ name: 'get_metrics_overview', arguments: {} });

    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result))).toEqual({ totalLinks: 2, totalClicks: 5, totalCampaigns: 0, activeCampaigns: 0 });
    await client.close();
  });

  it('turns an API failure into a tool error and keeps serving', async () => {
    const get = jest
      .fn()
      .mockRejectedValueOnce(new ApiError('A chave de API foi recusada. Gere uma nova chave no painel.', 401))
      .mockResolvedValueOnce([]);
    const client = await connect(get);

    const failed = await client.callTool({ name: 'list_affiliate_links', arguments: {} });
    const next = await client.callTool({ name: 'list_affiliate_links', arguments: {} });

    expect(failed.isError).toBe(true);
    expect(textOf(failed)).toMatch(/nova chave/);
    expect(next.isError).toBeFalsy();
    await client.close();
  });

  it('rejects an invalid id without calling the API', async () => {
    const get = jest.fn();
    const client = await connect(get);

    const result = await client.callTool({ name: 'get_product', arguments: { id: 'abc' } });

    expect(result.isError).toBe(true);
    expect(get).not.toHaveBeenCalled();
    await client.close();
  });

  it.each(['create_affiliate_link', 'publish_post', 'approve_post'])('reports %s as an unknown tool', async (name) => {
    const client = await connect(jest.fn());

    const outcome = await client.callTool({ name, arguments: {} }).then(
      (result) => ({ isError: result.isError, text: textOf(result) }),
      (error: Error) => ({ isError: true, text: error.message }),
    );

    expect(outcome.isError).toBe(true);
    expect(outcome.text).toMatch(/not found/i);
    await client.close();
  });
});
