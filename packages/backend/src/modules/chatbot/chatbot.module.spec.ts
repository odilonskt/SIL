import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AnalyticsService } from '../analytics/analytics.service';
import { SalesPostsService } from '../automation/sales-posts.service';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { MarketplaceProviderRegistry } from '../marketplace/marketplace-provider.registry';
import { MarketplaceSearchService } from '../marketplace/marketplace-search.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ChatbotController } from './chatbot.controller';
import { buildChatToolRegistry, ChatbotModule } from './chatbot.module';
import { CHAT_TOOLS } from './contract';
import { ChatToolRegistry } from './tools';

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

describe('ChatbotModule', () => {
  it('expõe só o ChatbotController', () => {
    expect(Reflect.getMetadata('controllers', ChatbotModule)).toEqual([ChatbotController]);
  });

  it('está no AppModule (a flag CHATBOT_ENABLED decide se as rotas existem)', () => {
    const app = readFileSync(join(__dirname, '..', '..', 'app.module.ts'), 'utf8');
    expect(app).toContain('ChatbotModule');
  });

  it('importa MarketplaceModule e AnalyticsModule e registra as ferramentas por fábrica DI', () => {
    const imports = Reflect.getMetadata('imports', ChatbotModule) as unknown[];
    expect(imports).toEqual(expect.arrayContaining([MarketplaceModule, AnalyticsModule]));

    const providers = Reflect.getMetadata('providers', ChatbotModule) as {
      provide?: unknown;
      inject?: unknown[];
      useFactory?: unknown;
    }[];
    const provider = providers.find((p) => p.provide === ChatToolRegistry);
    expect(provider?.inject).toEqual([
      MarketplaceSearchService,
      MarketplaceProviderRegistry,
      AnalyticsService,
      PrismaService,
      SalesPostsService,
    ]);
    expect(typeof provider?.useFactory).toBe('function');
  });

  it('o registry da fábrica tem as duas ferramentas, com os params do contrato e sem userId', () => {
    const registry = buildChatToolRegistry(
      { search: jest.fn() } as unknown as MarketplaceSearchService,
      { searchableMarketplaces: () => ['SHOPEE'] } as unknown as MarketplaceProviderRegistry,
      { getUserClicksByCategory: jest.fn() } as unknown as AnalyticsService,
      {} as never,
      {} as never,
    );
    expect(registry.size).toBe(7);
    const search = registry.get('pesquisar_produto');
    const trends = registry.get('tendencias_mercado');
    expect(search?.params).toBe(CHAT_TOOLS.pesquisar_produto.params);
    expect(trends?.params).toBe(CHAT_TOOLS.tendencias_mercado.params);
    expect(search!.costWeight).toBeGreaterThan(trends!.costWeight);
    expect(registry.declarations().map((d) => d.name)).toEqual([
      'pesquisar_produto',
      'tendencias_mercado',
      'ofertas_dos_monitores',
      'listar_rascunhos',
      'listar_meus_produtos',
      'gerar_anuncio',
      'agendar_post',
    ]);
    expect(JSON.stringify(registry.declarations())).not.toMatch(/userId/i);
  });

  it('nenhuma rota usa @SkipThrottle nem @Public (BR-CHAT-011)', () => {
    const files = listFiles(__dirname).filter((f) => !f.endsWith('.spec.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/@(SkipThrottle|Public)\(/);
    }
  });

  it('o agente não usa Prisma nem grava AiGeneration', () => {
    const files = listFiles(join(__dirname, 'agent')).filter((f) => !f.endsWith('.spec.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/aiGeneration\.|PrismaService/);
    }
  });

  it('nenhum arquivo do chat usa o contador que falha aberto', () => {
    const files = listFiles(__dirname).filter((f) => !f.endsWith('.spec.ts'));
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/incrementCounter|claimOnce/);
    }
  });
});
