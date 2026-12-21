import { CHAT_TOOLS } from '../contract';
import type { ChatTool } from './chat-tool';
import { createGerarAnuncioTool, type AdDraftPort } from './gerar-anuncio.tool';
import { createListarMeusProdutosTool, type MyProductsPort } from './listar-meus-produtos.tool';
import {
  createOfertasDosMonitoresTool,
  type MonitorOffersPort,
} from './ofertas-dos-monitores.tool';
import { createListarRascunhosTool, type DraftsPort } from './listar-rascunhos.tool';
import { createPesquisarProdutoTool, type ProductSearchPort } from './pesquisar-produto.tool';
import { ChatToolRegistry } from './tool-registry';
import { createTendenciasMercadoTool, type ClicksByCategoryPort } from './tendencias-mercado.tool';

export interface DefaultChatToolDeps {
  productSearch: ProductSearchPort;
  clicks: ClicksByCategoryPort;
  drafts: DraftsPort;
  myProducts: MyProductsPort;
  monitorOffers: MonitorOffersPort;
  adDrafts: AdDraftPort;
}

/**
 * Ferramentas implementadas. `agendar_post` (act) não tem handler: a proposta é do `PendingActionStore` (#886).
 * `gerar_anuncio` só cria rascunho (BR-CHAT-014). `abrir_no_canvas` chega com #858.
 */
export function createDefaultChatTools(deps: DefaultChatToolDeps): ChatTool[] {
  return [
    createPesquisarProdutoTool(deps.productSearch),
    createTendenciasMercadoTool(deps.clicks),
    createOfertasDosMonitoresTool(deps.monitorOffers),
    createListarRascunhosTool(deps.drafts),
    createListarMeusProdutosTool(deps.myProducts),
    createGerarAnuncioTool(deps.adDrafts),
    {
      name: 'agendar_post',
      effect: 'act',
      costWeight: 1,
      params: CHAT_TOOLS.agendar_post.params,
      description:
        'Propõe agendar UM rascunho do usuário (postId de listar_rascunhos) para scheduledAt (ISO com fuso, entre 1 minuto e 30 dias à frente). Só cria uma proposta: nada é agendado até o usuário confirmar na tela. Diga que está aguardando a confirmação dele; nunca diga que agendou.',
    },
  ];
}

/** Fábrica do `ChatbotModule`: o registry nasce com as ferramentas reais e valida cada uma na construção. */
export function createDefaultChatToolRegistry(deps: DefaultChatToolDeps): ChatToolRegistry {
  return new ChatToolRegistry(createDefaultChatTools(deps));
}
