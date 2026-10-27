import type { ToolDefinition } from './types';

const OWNER_NOTE = 'Somente leitura. Dados do dono da chave de API configurada.';

export const metricsTools: ToolDefinition[] = [
  {
    name: 'get_stats',
    description: `${OWNER_NOTE} Totais de links de afiliado, cliques e campanhas (total e ativas).`,
    inputShape: {},
    run: (client) => client.get('public-api/metrics/stats'),
  },
  {
    name: 'get_top_products',
    description: `${OWNER_NOTE} Produtos com mais cliques nos links de afiliado.`,
    inputShape: {},
    run: (client) => client.get('public-api/metrics/top-products'),
  },
  {
    name: 'get_clicks_by_marketplace',
    description: `${OWNER_NOTE} Cliques nos links de afiliado agrupados por marketplace.`,
    inputShape: {},
    run: (client) => client.get('public-api/metrics/clicks-by-marketplace'),
  },
];
