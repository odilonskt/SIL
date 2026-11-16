import { absoluteUrl, SITE_NAME } from "./seo";

interface LlmsLink {
  title: string;
  url: string;
  description?: string;
}

interface LlmsInput {
  docs: { title: string; url: string; description?: string }[];
  posts: { title: string; url: string; description?: string }[];
}

function line({ title, url, description }: LlmsLink): string {
  return `- [${title}](${absoluteUrl(url)})${description ? `: ${description}` : ""}`;
}

/**
 * llms.txt (https://llmstxt.org): resumo em Markdown para assistentes de IA citarem o produto corretamente.
 * Só afirma o que o site já afirma (ver Hero e docs); links e listas vêm do conteúdo real, nunca digitados à mão.
 */
export function buildLlmsTxt({ docs, posts }: Readonly<LlmsInput>): string {
  const parts = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} é uma plataforma de automação de marketing de afiliados. Gera links de afiliado dos marketplaces por integrações oficiais, monta campanhas com filtros de oferta, publica automaticamente nos canais do usuário e mostra métricas de clique.`,
    "",
    "## Como funciona",
    "",
    "- O usuário cadastra produtos e gera links de afiliado rastreáveis.",
    "- Monta campanhas e agenda publicações automáticas em canais sociais e de mensagens.",
    "- Acompanha os cliques de cada link em relatórios.",
    "- Usa só APIs oficiais dos marketplaces e canais: não faz scraping nem envio em massa não solicitado.",
    "",
    "## Páginas principais",
    "",
    line({ title: "Início", url: "/", description: "visão geral do produto, recursos e perguntas frequentes" }),
    line({ title: "Preços", url: "/precos", description: "planos e limites" }),
    line({ title: "Status do serviço", url: "/status" }),
    line({ title: "Ajuda", url: "/help" }),
    "",
    "## Documentação",
    "",
    ...docs.map(line),
    "",
    "## Blog",
    "",
    ...posts.map(line),
    "",
    "## Políticas",
    "",
    line({ title: "Política de privacidade", url: "/privacy" }),
    line({ title: "Termos de uso", url: "/terms" }),
    "",
    "## Idiomas",
    "",
    "O site e a página de preços existem em português (padrão), inglês, espanhol, chinês, japonês, coreano e árabe. Documentação e blog estão em português.",
    "",
  ];
  return parts.join("\n");
}
