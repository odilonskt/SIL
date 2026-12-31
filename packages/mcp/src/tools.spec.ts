import { ApiClient } from './api-client';
import { DEFAULT_LIST_LIMIT, tools, truncate } from './tools';

function tool(name: string) {
  const found = tools.find((candidate) => candidate.name === name);
  if (!found) {
    throw new Error(`tool ${name} not found`);
  }
  return found;
}

function fakeClient(response: unknown) {
  const get = jest.fn().mockResolvedValue(response);
  return { client: { get } as unknown as ApiClient, get };
}

describe('tools', () => {
  it('exposes the seven read tools and the three post tools', () => {
    expect(tools.map((t) => t.name).sort()).toEqual([
      'create_post_draft',
      'get_clicks_by_marketplace',
      'get_link_performance',
      'get_metrics_overview',
      'get_product',
      'get_top_products',
      'list_affiliate_links',
      'list_channels',
      'list_products',
      'publish_post',
    ]);
  });

  describe('validation happens before any request', () => {
    it.each([
      ['get_product', { id: 'not-a-uuid' }],
      ['get_product', {}],
      ['list_products', { limit: 51 }],
      ['list_products', { page: 0 }],
      ['list_affiliate_links', { limit: 101 }],
      ['get_link_performance', { limit: 0 }],
      ['list_products', { userId: '6f1c2a7e-8a3b-4c5d-9e0f-1a2b3c4d5e6f' }],
    ])('%s rejects %p without calling the API', async (name, args) => {
      const { client, get } = fakeClient([]);

      await expect(tool(name).run(client, args)).rejects.toThrow();
      expect(get).not.toHaveBeenCalled();
    });
  });

  it('list_products forwards paging and filters', async () => {
    const { client, get } = fakeClient({ products: [], meta: {} });

    await tool('list_products').run(client, { page: 2, limit: 5, search: 'fone' });

    expect(get).toHaveBeenCalledWith('public-api/products', { page: 2, limit: 5, category: undefined, search: 'fone' });
  });

  it('get_product calls the detail route with the id', async () => {
    const id = '6f1c2a7e-8a3b-4c5d-9e0f-1a2b3c4d5e6f';
    const { client, get } = fakeClient({ id });

    await tool('get_product').run(client, { id });

    expect(get).toHaveBeenCalledWith(`public-api/products/${id}`);
  });

  it('truncates a list longer than the limit and reports the total', async () => {
    const links = Array.from({ length: 30 }, (_, index) => ({ id: index }));
    const { client } = fakeClient(links);

    const result = await tool('list_affiliate_links').run(client, {});

    expect(result).toEqual({ items: links.slice(0, DEFAULT_LIST_LIMIT), total: 30, truncated: true });
  });

  it('does not truncate a list that fits', async () => {
    const { client } = fakeClient([{ marketplace: 'AMAZON', clickCount: 3 }]);

    const result = await tool('get_clicks_by_marketplace').run(client, { limit: 10 });

    expect(result).toEqual({ items: [{ marketplace: 'AMAZON', clickCount: 3 }], total: 1, truncated: false });
  });

  it('get_link_performance keeps the totals and truncates the links', async () => {
    const links = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const { client } = fakeClient({ totalLinks: 3, totalClicks: 9, links });

    const result = await tool('get_link_performance').run(client, { limit: 2 });

    expect(result).toEqual({ totalLinks: 3, totalClicks: 9, items: links.slice(0, 2), total: 3, truncated: true });
  });

  it('truncate handles an empty list', () => {
    expect(truncate([], 10)).toEqual({ items: [], total: 0, truncated: false });
  });
});
