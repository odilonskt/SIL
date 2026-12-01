# Prompt para o agente do Figma (telas do SIL)

Cole o bloco abaixo no agente do Figma e anexe as imagens de referência (zip "SIL - Briefing UI_UX (Apple clean)"). Quando o design system mudar, atualize este arquivo junto com `docs/DESIGN_SYSTEM.md`.

```
Você vai desenhar, TELA POR TELA, a interface do SIL no Figma. Antes de desenhar qualquer coisa, leia tudo abaixo e abra as IMAGENS DE REFERÊNCIA anexadas: o pacote "SIL - Briefing UI_UX (Apple clean)" (arquivos SVG) e o design system https://claude.ai/artifact/BE6RjJVF3sxw3fXqKrpFLL (tokens.json e README: os valores dele valem mais que os números deste texto). Linguagem visual: Apple clean, muito respiro, fundo claro #F7F7FA, texto #0A0A0A / cinza #737373, verde de marca #4BF07A. Mapa do pacote:
- 01 Capa, 02 Espaçamento, 03 Princípios Apple, 05 Logos, 12 Avatares: identidade e regras.
- 06 Modo claro / 07 Modo escuro: paleta dos dois temas.
- 04 Telas, 09 Telas mobile, 10 Páginas desktop (1280 × 800), 11 Páginas mobile (390 × 844), 13 Telas por idioma: panorama das telas e tamanhos de frame.
- 08 Conceitos front-end: como os componentes se comportam.
- "SIL · Visão geral / Campanhas / Canais e integrações / Compor publicação / Links de afiliado / Produtos" em Web e Mobile (Visão geral também em Escuro): telas-modelo já resolvidas. Copie o padrão delas para as demais telas.
- image 1 a 9, Rectangle 1, Avatar, "Affilo • Gestão e automação de afiliados": imagens e inspiração. "Affilo" é nome de inspiração, não use a marca; o produto se chama SIL.
Use essas referências como base de layout, densidade e estilo. Se uma referência contradisser este texto, a referência vence no visual e este texto vence na lógica do produto. Frames: Desktop 1280 × 800 e Mobile 390 × 844, como no pacote.

## 1. O que é o SIL
SaaS de automação de marketing de afiliados. O usuário cadastra produtos de marketplaces (Shopee, AliExpress, eBay, Rakuten, Amazon, Mercado Livre), gera links de afiliado por integrações oficiais, cria campanhas e conteúdo, agenda posts automáticos em canais (Telegram, Discord, WhatsApp) e acompanha cliques, publicações e métricas.
Público: afiliado ou dono de pequeno negócio que quer economizar tempo sem ser banido.
Princípio: a interface passa confiança. Sempre fica explícito o que o sistema faz sozinho, o que é limite do plano e o que é risco. O produto NUNCA promete vendas nem comissões.

## 2. Lógica do produto (reflita isso nas telas)
Fluxo principal: Produto → Link de afiliado → Conteúdo (Compor) → Agendar/Automatizar → Publicar no canal → Acompanhar métricas.
- Só APIs oficiais. Nada de promessa de scraping, spam ou burlar limite.
- WhatsApp em grupos usa o Baileys (caminho NÃO oficial, aprovado pelo dono). Exige: aceite de termo de risco (checkbox sem pré-marcar), número próprio, bot como admin do grupo e grupo só para admins. Sem aceite, o QR não aparece.
- Chaves de loja são cadastradas POR USUÁRIO (em Configurações > Credenciais). Campo secreto nunca volta preenchido: mostrar "configurada · terminada em ••••" e botão "Trocar". Teste de conexão com resultado: válida, inválida, sem permissão.
- Limites visíveis: cota do plano; o mesmo texto não vai 2 vezes ao mesmo grupo em 24 h nem a mais de 3 grupos em 60 min; janela de silêncio 22h–7h no fuso do usuário (padrão America/Sao_Paulo).
- Bloqueio sempre diz QUAL regra bloqueou e QUANDO dá para tentar de novo. Nunca "erro desconhecido".
- Páginas públicas só afirmam o que é verdade; qualquer dado fictício vem rotulado "Exemplo". Não copiar texto, marca, imagem, preço ou depoimento de concorrentes.
- Papéis: usuário comum, ADMIN e STAFF (telas de admin/staff só para eles).

## 3. Sistema visual
- Cor primária: verde neon (oklch 0.87 0.27 145 ≈ #3DF57A), igual no claro e no escuro. Texto sobre o verde é quase preto.
- Semânticas: success, warning, destructive, muted. Estados de conexão e risco usam success/warning, NÃO o verde da marca (o verde significa "ação principal").
- Crie variáveis/estilos no Figma com esses tokens e use só eles (nada de cor solta). Entregue TEMA CLARO e TEMA ESCURO de cada tela.
- Espaço: escala de 8, 16, 24, 32 px entre blocos. Margem lateral 16 px (mobile) e 24 px (≥ 640). Padding de cartão 20 px (mobile) e 24 px. Espaço entre seções 64 px (mobile) e 96 px (≥ 768). Texto corrido com largura máx. ~65 caracteres.
- Tipografia: no máximo 6 tamanhos na landing, pesos 400/500/600. Títulos com mais espaço acima que abaixo.
- Componentes no estilo shadcn/ui (Button, Card, Input, Dialog, Sheet, Alert, Badge, Table, Tabs, Skeleton). Crie-os como componentes com variantes e reutilize.
- Movimento: só anote em protótipo (150 ms / 200 ms / 400 ms, easeOut). Um efeito contínuo por tela no máximo.
- Acessibilidade: contraste AA, foco visível, feedback nunca só por cor (sempre texto ou ícone).
- Idiomas: pt (principal), en, es, zh, ja, ko, ar. Faça tudo em PORTUGUÊS e deixe os textos longos o bastante para testar tradução; gere ao menos uma tela-chave em árabe (RTL).

## 4. Navegação
Área logada: sidebar com grupos, nesta ordem:
- Criar: Compor, Links de afiliado, Cupons, Automações, Bots
- Ofertas: Produtos
- Acompanhar: Visão geral, Relatórios, Canais, Avaliações
- Conta: Configurações
- Ajuda: Ajuda
- Admin (só ADMIN): Usuários, Painel admin
Cabeçalho: busca "Buscar produtos, feedbacks...", seletor de tema, sino de notificações com contagem de não lidas, menu do usuário. Item ativo destacado. Sidebar recolhível (só ícones + tooltip). Abaixo de 768 px a sidebar vira painel deslizante (Sheet). Abaixo de 1024 px a busca vira segunda linha do cabeçalho.
Área pública: cabeçalho com logo, links, idioma, tema, Entrar e Cadastrar; abaixo de 1024 px vira logo + tema + botão de menu.
Rota profunda (ex.: detalhe de bot) usa migalha de pão.

## 5. Estados obrigatórios (toda lista/tela)
Desenhe SEMPRE os 4: Carregando (skeleton no formato da lista), Vazio (explica o que aparece + botão para criar o primeiro), Erro (mensagem curta + "Tentar de novo"), Dados (com filtros por URL).
Formulários: rótulo sempre visível, erro abaixo do campo, erro do servidor em Alert destructive, botão mostrar/ocultar senha.
Modais: só para decisão. Título diz o que vai acontecer ("Excluir este bot?"), botões com verbo e objeto ("Excluir bot" / "Cancelar"), destrutivo por último. Um modal por vez. No mobile ocupa quase a tela toda.
Sem toast: feedback fica no lugar da ação (Alert, texto no botão).

## 6. Telas a criar (uma página do Figma por grupo, um frame por tela)
Para CADA tela: frame Desktop 1280 × 800 e Mobile 390 × 844, claro e escuro, mais os estados de lista quando aplicável.

A. Públicas: Landing, Preços (/precos), Blog (lista + artigo), Docs, Ajuda, Status (+ confirmar e cancelar inscrição), Termos, Privacidade, 404 e página de erro.
B. Autenticação: Login (com 2FA), Cadastro, Esqueci a senha, Redefinir senha, Verificar e-mail, Entrar com Google.
C. Produção de conteúdo: Compor, Gerações, Biblioteca de fundos (story-backgrounds).
D. Ofertas e links: Produtos, Links de afiliado, Afiliações, Cupons (/dashboard/coupons), Resgatar (/redeem), Indicação (/referral).
E. Automação: Automações, Bots (lista), Bots prontos (modelos por plano), Bot — fluxo de conexão do WhatsApp com TODOS os estados: 1 desconectado + termo de risco, 2 aceite do termo, 3 aguardando QR (QR grande, validade, "Gerar novo QR"), 4 conectado (número mascarado + última verificação), 5 escolher grupo (só onde é admin; os inválidos desabilitados com o motivo), 6 sessão caiu (aviso no cabeçalho do dashboard com "Reconectar"). Inclua também Telegram e Discord.
F. Acompanhamento: Visão geral (dashboard), Relatórios, Canais (analytics), Avaliações (/feedback + diálogo de envio), Notificações.
G. Conta: Perfil, Configurações, Cobrança (plano, limites, faturas), Credenciais (um formulário por loja + canais, com teste de conexão), card de limites do plano.
H. Admin e staff: Admin (usuários, bots, modelos de bot, produtos, cupons, suporte), Staff (analytics, suporte).

## 7. Como trabalhar
1. Leia as imagens de referência e liste o que vai reaproveitar.
2. Monte primeiro o design system: variáveis (cor, espaço, raio, tipografia), componentes e variantes.
3. Desenhe um grupo (A–H) por vez, na ordem acima, usando os componentes. Nomeie camadas e use Auto Layout.
4. Ao fim de cada grupo, mostre um resumo curto e peça confirmação antes de seguir.
5. Conecte um protótipo mínimo (navegação sidebar, abrir/fechar modal, fluxo do WhatsApp).
6. Não invente funções que não estão aqui. Se faltar dado, use "Exemplo" e avise o que assumiu.
```
