import type { ChatTool } from './chat-tool';
import { createPesquisarProdutoTool, type ProductSearchPort } from './pesquisar-produto.tool';
import { ChatToolRegistry } from './tool-registry';
import { createTendenciasMercadoTool, type ClicksByCategoryPort } from './tendencias-mercado.tool';

export interface DefaultChatToolDeps {
  productSearch: ProductSearchPort;
  clicks: ClicksByCategoryPort;
}

/** Ferramentas implementadas (leitura). `gerar_anuncio`, `abrir_no_canvas` e `agendar_post` chegam com #858 e #886. */
export function createDefaultChatTools(deps: DefaultChatToolDeps): ChatTool[] {
  return [createPesquisarProdutoTool(deps.productSearch), createTendenciasMercadoTool(deps.clicks)];
}

/** Fábrica do `ChatbotModule`: o registry nasce com as ferramentas reais e valida cada uma na construção. */
export function createDefaultChatToolRegistry(deps: DefaultChatToolDeps): ChatToolRegistry {
  return new ChatToolRegistry(createDefaultChatTools(deps));
}
