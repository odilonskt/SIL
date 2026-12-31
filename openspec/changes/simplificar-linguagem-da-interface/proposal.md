## Why

O cliente do SIL é afiliado, não programador. A tela fala em "marketplace", "API", "MCP", "token", "Redis" e "BRL".
Além disso, parte do texto está fixa em português no código, inclusive na tela de pagamento, então quem usa outro
idioma paga lendo português.

## What Changes

- Troca de textos conforme a tabela do `design.md`, nos 7 idiomas.
- Textos fixos das telas de assinatura, planos, chaves, lojas e ajuda passam para `messages/*.json`.
- Nomes que a pessoa precisa copiar de outro site (App ID, Secret, Token da API da Awin) **ficam como o site mostra**,
  com uma frase de ajuda (familiaridade).
- Fora de escopo: `/docs` técnico (MCP, API), telas de admin, Termos e Privacidade, mensagens de erro da API pública
  (quem lê é o assistente ou o desenvolvedor) além do nome das telas citadas.

## Capabilities

### New Capabilities
- `plain-language-ui`: vocabulário da interface do cliente e textos traduzíveis.

### Modified Capabilities
<!-- nenhuma -->

## Impact

- `packages/frontend/messages/{pt,en,es,zh,ja,ko,ar}.json`; componentes listados no `design.md`.
- Backend: mensagens que citam "Credenciais" (`composer/public-posts.controller.ts`, "Cadastre as chaves de … em
  Credenciais") se a tela for renomeada.

## Decisões do dono

1. "Marketplace" vira "Loja" em toda a interface? (o SEO usa "marketplaces"; proposta: trocar na interface e manter nas
   descrições de busca.)
2. Nomes novos: "Lojas e acessos" (hoje "Credenciais"), "Chave de acesso" (hoje "Chave de API"), "Assistente de IA"
   (hoje "MCP"), "Criar artes" (hoje "Canvas").
3. O aviso de risco do WhatsApp cita "(Baileys)" e "API oficial". Mudar texto de aceite precisa de revisão jurídica:
   tirar "(Baileys)" e dizer "forma oficial"?
4. A FAQ diz que publicar em grupos comuns de WhatsApp não é oferecido, mas o produto tem conexão por QR Code. Qual
   texto está certo?
