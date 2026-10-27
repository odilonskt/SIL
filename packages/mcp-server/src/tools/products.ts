import { z } from 'zod';
import type { ToolDefinition } from './types';

export const productTools: ToolDefinition[] = [
  {
    name: 'list_products',
    description:
      'Somente leitura. Lista produtos aprovados do catálogo, com paginação e filtros opcionais por categoria e texto.',
    inputShape: {
      page: z.number().int().min(1).optional().describe('Página (começa em 1)'),
      limit: z.number().int().min(1).max(50).optional().describe('Itens por página (máx. 50)'),
      category: z.string().optional().describe('ID da categoria'),
      search: z.string().max(200).optional().describe('Texto para buscar no nome/descrição'),
    },
    run: (client, args) =>
      client.get('public-api/products', {
        page: args.page as number | undefined,
        limit: args.limit as number | undefined,
        category: args.category as string | undefined,
        search: args.search as string | undefined,
      }),
  },
  {
    name: 'get_random_product',
    description: 'Somente leitura. Retorna um produto aprovado aleatório, opcionalmente de uma categoria.',
    inputShape: {
      category: z.string().optional().describe('ID da categoria'),
    },
    run: (client, args) =>
      client.get('public-api/products/random', { category: args.category as string | undefined }),
  },
];
