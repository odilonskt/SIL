# Análise funcional do DivulgaNinja (engenharia reversa funcional) — referência para o SIL

Data da análise: 2026-11-18. Snapshot do SIL: worktree `wt-offer-monitor` (trabalho em andamento; arquivos citados podem mudar).
Método: leitura de fontes públicas e do código do SIL. Nenhum código do concorrente foi executado, nenhum produto dele foi testado ao vivo e nada foi instalado.

> **Escopo e regra de honestidade.** Isto é uma análise **funcional** (o que o produto faz e como se comporta para o usuário),
> não técnica. Não olhamos o JavaScript do app, não interceptamos nem chamamos a API privada, não entramos em conta
> deles, não assistimos aos vídeos e não resolvemos CAPTCHA. Onde o mecanismo interno não está em fonte pública,
> a resposta é **INFERIDO** (hipótese coerente) ou **NÃO CONFIRMADO**, nunca fato. Texto, marca, imagens, preços e
> depoimentos do concorrente não foram copiados: tudo está em palavras nossas. Preços e percentuais comerciais deles foram
> omitidos de propósito.

---

## 1. Resumo executivo e o que NÃO foi possível verificar

### 1.1 Legenda das etiquetas

| Etiqueta | Significado |
|---|---|
| **COMPROVADO** | Está escrito em fonte pública que lemos. A fonte vem junto (código abaixo). |
| **INFERIDO** | Hipótese técnica coerente com o que foi comprovado. Pode estar errada. |
| **NÃO CONFIRMADO** | Sem evidência pública. Listado para que ninguém trate como fato. |

### 1.2 Fontes e o que de fato carregou

| Código | Fonte | Situação |
|---|---|---|
| `MAN` | Manual de uso em PDF (`/guias/DivulgaNinja-Manual-de-Uso.pdf`) | **Lido inteiro (13 páginas).** Citado como `MAN p.N`. É a fonte mais rica. |
| `HOME` | `https://www.divulganinja.com.br/` | Carregou. A leitura passou por um extrator que resume o texto: vieram menus, títulos, links e frases de marketing; pouco corpo. |
| `SITE:x` (x = apelido da página: monitor, whatsapp, telegram, extensao, tutorial, primeiro-acesso) | Subpáginas: `/monitor-de-grupos-e-publicacao-automatica/`, `/automacao-whatsapp-afiliados/`, `/automacao-telegram-afiliados/`, `/criar-anuncios-automaticos-para-afiliados/`, `/extensao-divulganinja/`, `/primeiro-acesso/`, `/tutorial/`, `/guia-automacao-para-afiliados/`, `/casos-de-uso-divulgacao-automatica/` | Carregaram, mas **quase sem corpo** (título, menu, uma frase). Servem para existência de funcionalidade, não para mecanismo. |
| `SITE:privacidade` | `/politica-de-privacidade/` | Carregou **sem o texto da política** (só título e introdução). Nada sobre dados, retenção ou suboperadores. |
| `SITE:planos` | `/planos` | Respondeu 301 para `app.divulganinja.com.br/plans`. **Não seguido** (domínio do app). Os planos foram lidos no manual. |
| `LOV` | `https://linkafiliado.lovable.app/tutorial` | **Carregou com conteúdo estático** (não está vazia): perguntas frequentes, 15 capítulos de vídeo, 15 vídeos curtos (títulos). A página se identifica como DivulgaNinja; a titularidade do domínio `lovable.app` (hospedagem pública de terceiros) não foi verificada. |
| `LOV:suporte` | `https://linkafiliado.lovable.app/suporte` | Devolveu **o mesmo conteúdo da `/tutorial`** (não dá para distinguir as duas); não mostra formulário nem canal real, só um botão. |
| `YT` | `scratchpad/yt/descriptions.md` | 5 vídeos relacionados ao DivulgaNinja (`CttM17A0Olg`, `a4M2n3tsBqo`, `zddWktHKswg`, `gwmtGp-EHSA`, `6M2ekL5pQbU`) e 1 de terceiro sem relação (`Wjt_LMtGftI`, não analisado; o arquivo do bot dele não foi aberto). **Só título e descrição**; as descrições são, na maioria, listas de palavras-chave. |
| `SIL` | Código e docs do SIL (caminhos citados) | Lido; ver seção 14. |
| `OMNI` | Cópia local da doc pública do Omni Z-API (`developer.omni.z-api.io`), lida em 2026-11-18 | Lida (`scratchpad/omni-docs/`). |

### 1.3 O que NÃO foi possível verificar

1. **Vídeos: não assistimos e não temos transcrição.** Usamos apenas título e descrição pública. Tudo que um vídeo "mostra" na
   tela é **NÃO CONFIRMADO** aqui. Os capítulos do tutorial (`LOV`) dão a ordem dos temas, não o conteúdo.
2. **Funcionamento interno** (requisições, serviços, banco, filas, provedores): nenhuma fonte pública descreve. Tudo na
   seção 3 sobre isso é **INFERIDO** ou **NÃO CONFIRMADO**.
3. **Monitor de grupos:** o manual não o menciona; só há título de vídeo, uma frase de marketing e o rótulo de plano.
4. **Como obtêm título, preço e imagem do produto** (API oficial, leitura da página, ou extensão no navegador do usuário):
   não documentado. Não presumimos scraping.
5. **Política de privacidade e termos:** sem corpo legível; não há link para termos de uso na extração da home.
6. **Planos:** a página `/planos` foi redirecionada ao app e não foi seguida; vale o manual (que pode estar defasado).

### 1.4 Resumo do produto (em palavras nossas)

O DivulgaNinja é um serviço web instalável (PWA) para afiliados brasileiros que transforma o link de um produto de loja em
um anúncio pronto (texto, imagem, cupom e link de afiliado do próprio usuário) e o publica em grupos de WhatsApp e Telegram:
na hora, agendado, por piloto automático por categoria, ou (faixa mais alta) a partir de grupos monitorados.
Achados que mais importam para o SIL:

| # | Achado | Etiqueta | Fonte |
|---|---|---|---|
| A1 | O WhatsApp funciona por **sessão do WhatsApp Web (QR)**, e o manual diz às claras que **não existe API oficial para atuar em grupos**. | COMPROVADO | `MAN p.12`, `MAN p.6` |
| A2 | O Telegram é conectado com **número de telefone e código de verificação**, o que indica **conta de usuário**, não bot. | INFERIDO (o fato do login por número é COMPROVADO, `MAN p.6`) | `MAN p.6` |
| A3 | O usuário **cola as próprias credenciais de afiliado** de cada loja; sem elas o link original segue e **não há comissão**. | COMPROVADO | `MAN p.5`, `MAN p.9`, `YT:a4M2n3tsBqo` |
| A4 | Depois do QR, **a lista de grupos do usuário aparece** para ele marcar quais recebem posts. | COMPROVADO | `MAN p.6` |
| A5 | Piloto automático = categoria + horários + frequência + grupos + template. Fonte das ofertas, anti-repetição e distribuição entre grupos **não estão descritos**. | COMPROVADO (configuração) / NÃO CONFIRMADO (resto) | `MAN p.10` |
| A6 | O monitor de grupos e canais do WhatsApp existe na faixa de topo; sem descrição de funcionamento. | COMPROVADO (existência) / NÃO CONFIRMADO (mecanismo) | `LOV`, `SITE:monitor` |
| A7 | A página de marketing não traz aviso de risco de banimento nem das regras das plataformas (na extração lida). | NÃO CONFIRMADO (ausência na extração, não na página inteira) | `HOME`, `SITE:whatsapp` |

---

## 2. Funcionalidades identificadas (vídeos e documentação)

Etiqueta refere-se à **existência e ao comportamento visível**. Mecanismo interno está na seção 3.

| ID | Funcionalidade (descrita por nós) | Etiqueta | Fonte |
|---|---|---|---|
| F01 | App que roda no navegador e pode ser instalado no PC e no celular como atalho com ícone próprio (PWA). | COMPROVADO | `MAN p.3`, `LOV` (item "PWA") |
| F02 | Cadastro gratuito; login por e-mail e senha ou conta Google; recuperação de senha. | COMPROVADO | `MAN p.3` |
| F03 | Plano liberado automaticamente pelo **mesmo e-mail do checkout** (Hotmart); há também resgate de código (Hotmart ou Kiwify) no primeiro acesso. | COMPROVADO | `MAN p.3`, `SITE:primeiro-acesso` |
| F04 | Interface em três idiomas (PT, EN, ES). | COMPROVADO | `MAN p.3` |
| F05 | Quatro faixas de assinatura que escalam **o número de grupos ativos** (1, 3, 5, 10). Recursos por faixa: feed de promoções (a partir da 2ª), busca automática (a partir da 3ª), "sistema próprio com a sua marca nos grupos" (só topo), monitor de grupos (topo). | COMPROVADO (faixas e limites) / NÃO CONFIRMADO (o que "sistema com a sua marca" faz) | `MAN p.4`, `LOV` |
| F06 | Teste gratuito **só no Telegram**; WhatsApp sem teste, com a justificativa de custo de manter instâncias abertas. | COMPROVADO (a alegação deles) | `MAN p.4`; `SITE:whatsapp` e `SITE:telegram` falam em "teste 24 h" (divergência não explicada) |
| F07 | Tokens de IA gastos apenas na geração de **artes personalizadas por IA**; não limitam anúncios, mensagens nem agendamentos. | COMPROVADO | `MAN p.4` |
| F08 | Programa de indicação com comissão recorrente sobre assinaturas dos indicados. | COMPROVADO | `MAN p.4`, `HOME` |
| F09 | Afiliações: o usuário cadastra credenciais de sete lojas (Shopee, Amazon, Mercado Livre, Magazine Luiza, AliExpress, Shein, Natura); cada loja tem vídeo próprio de como obter as credenciais; salvar mostra mensagem de sucesso. | COMPROVADO | `MAN p.5` |
| F10 | Sem credencial: o link original é mantido, a venda não gera comissão e o painel avisa que o link não foi convertido. | COMPROVADO | `MAN p.5`, `MAN p.9` |
| F11 | Outros programas aparecem só em guias do site (Casas Bahia, KaBuM, Hotmart); integração técnica não descrita. | COMPROVADO (existência de guia) / NÃO CONFIRMADO (integração) | `HOME`, `SITE:tutorial` |
| F12 | Conexão do WhatsApp por QR em "Dispositivos conectados", com nome do dispositivo e espera de sincronização; vários números permitidos; desconexão a qualquer momento. | COMPROVADO | `MAN p.6` |
| F13 | Conexão do Telegram por número e código de verificação; vários números permitidos. | COMPROVADO | `MAN p.6` |
| F14 | Lista de grupos sincronizados; o usuário marca os grupos ativos (limite pela faixa). | COMPROVADO | `MAN p.6` |
| F15 | Regra das 24 h: ao desativar um grupo, só se ativa outro após 24 h ("medida de segurança da plataforma"). | COMPROVADO (a regra); motivo real NÃO CONFIRMADO | `MAN p.6` |
| F16 | "Minha Loja": vitrine pública com endereço próprio, nome, logo, banner e paleta sugerida por IA (aceitar ou recusar prévia). | COMPROVADO | `MAN p.7` |
| F17 | Cupons do usuário (nome, código, desconto em % ou valor, loja) inseridos automaticamente na mensagem da promoção. | COMPROVADO | `MAN p.7` |
| F18 | Imagens de fundo: galeria da plataforma e envio próprio (planos pagos); recomendação de 1920x1080 e pouco texto na imagem; o texto da promoção entra por cima. | COMPROVADO | `MAN p.7` |
| F19 | "Arte pronta" para feed do Instagram e Status; envio automático só para WhatsApp e Telegram (Instagram e Facebook não recebem envio). | COMPROVADO | `MAN p.4`, `MAN p.12` |
| F20 | Templates de mensagem: padrão da plataforma, especial (montado com variáveis: título, preço, link, cupom, imagem) e gerado por IA a partir de um pedido em texto livre; pré-visualização; **bloco condicional** que some quando não há cupom. | COMPROVADO | `MAN p.8` |
| F21 | **Gerar promoção:** colar o link; a loja é detectada sozinha; escolher o template; o sistema busca os dados do produto em alguns segundos; conferir preço, título e link convertido. | COMPROVADO | `MAN p.9`, `MAN p.13` |
| F22 | Envio: agora, agendado por data e hora, ou "agendar com IA" (a IA analisa o engajamento do grupo e sugere o horário). | COMPROVADO (a alegação); como a IA mede engajamento NÃO CONFIRMADO | `MAN p.10` |
| F23 | Aba de agendamentos: ver mensagem, editar data, hora ou conteúdo, cancelar. | COMPROVADO | `MAN p.10`, `MAN p.12` |
| F24 | **Últimas Promoções:** feed de produtos em alta nas lojas integradas, curado por IA; um clique gera a promoção. | COMPROVADO (a alegação) / NÃO CONFIRMADO (curadoria) | `MAN p.10` |
| F25 | **Anúncios Automáticos (piloto):** por categoria, com horários e frequência, grupos de destino e template; roda 24 h por dia. | COMPROVADO | `MAN p.10`, `YT:CttM17A0Olg` (título) |
| F26 | **Monitor de grupos e canais do WhatsApp** (faixa de topo); a página diz que ele "converte ofertas para o link de afiliado" e que a publicação automática "posta sozinha". | COMPROVADO (existência e frases) / NÃO CONFIRMADO (como) | `LOV`, `SITE:monitor`, `HOME` |
| F27 | Extensão de navegador (Chrome) que gera anúncio com arte, preço e link direto nos sites de loja (Shopee, Amazon, Mercado Livre "e mais"). | COMPROVADO (a frase) / NÃO CONFIRMADO (permissões, como lê a página) | `SITE:extensao` |
| F28 | Ferramentas gratuitas e conteúdo de aquisição: gerador de QR Code, simulador de ganhos, comparador de programas, calculadora de comissão recorrente, verificador de elegibilidade, páginas de cupons por loja e blog. | COMPROVADO (existência) | `HOME` |
| F29 | Atendimento: assistente de IA 24 h no site e equipe humana em horário comercial; vídeo tutorial em cada tela; checklist de diagnóstico em 3 passos. | COMPROVADO | `MAN p.2`, `MAN p.11`, `LOV` |
| F30 | Produto irmão para Instagram (respostas a comentários, DM automática, etc.). Fora do escopo do SIL. | COMPROVADO (existência) | `LOV` |
| F31 | Orientações de uso: começar com poucos anúncios por dia e aumentar aos poucos; 3 a 5 promoções por dia; alternar categorias; cupons; urgência. São **recomendações**, não limites impostos. | COMPROVADO (recomendação) / NÃO CONFIRMADO (se há limite imposto) | `MAN p.12` |
| F32 | Cobrança por Hotmart (Pix, cartão, boleto); cancelamento pela central da Hotmart. | COMPROVADO | `MAN p.12`, `HOME` |

**Divergência entre fontes:** `MAN p.4` e `p.6` aplicam o limite de grupos a "WhatsApp ou Telegram", enquanto a página de marketing
do Telegram promete "canais ilimitados". Qual vale, ou se "canal" e "grupo" são contados diferente, é **NÃO CONFIRMADO**.

**Sobre os vídeos (apenas título e descrição):** Shopee: a descrição manda abrir a página Open API do afiliado, copiar App ID e
Secret quando aparecem, ou pedir liberação pela Central de Ajuda (retorno em cerca de 48 h) — `YT:a4M2n3tsBqo`, COMPROVADO como
texto, não como vídeo. Mercado Livre: título "pelo PC" e "grupos de WhatsApp e Telegram" — `YT:CttM17A0Olg`. Amazon, AliExpress e
Magalu: descrição só com palavras-chave; nada técnico. Existe vídeo curto "solução para links do Mercado Livre que não são
gerados" (`LOV`): COMPROVA que a geração de link do ML tem falha conhecida; a causa é NÃO CONFIRMADA.

---

## 3. Funcionamento técnico por funcionalidade

**Aviso geral (vale para todas as tabelas desta seção).** Não inspecionamos tráfego, bundles nem API privada (proibido). Portanto
as linhas "requisição ao backend", "serviço", "dados que guarda" e "assíncrono" descrevem apenas **a natureza provável** da
chamada, sem rota, corpo, nome de serviço ou tecnologia. Que o app conversa com um backend deles é **INFERIDO** (ele guarda credenciais,
cobra assinatura e fala com lojas e com o WhatsApp; um front sozinho não faria isso).

### 3.1 Captura de produto (do link ao conjunto título, preço, imagem)

| Pergunta | Resposta | Etiqueta / fonte |
|---|---|---|
| O que o usuário vê | Tela "Gerar Promoção" com campo de link, escolha de template e botão; espera de alguns segundos; resultado com título, preço, imagem, cupom e link convertido em destaque; pede para conferir preço, título e conversão. A loja é detectada sozinha. | COMPROVADO — `MAN p.9`, `p.13` |
| O que o frontend faz | Envia o link e o template escolhido e mostra o resultado. Se a detecção da loja é feita no navegador ou no servidor não está dito. | INFERIDO; detecção no cliente NÃO CONFIRMADO |
| Requisição ao backend | Uma chamada autenticada do painel com a URL (e a escolha de template/grupo). Rota, método e corpo desconhecidos. | INFERIDO / NÃO CONFIRMADO |
| Serviço que processa | Identifica a loja pelo domínio, extrai o identificador do produto, obtém dados do produto, aplica a credencial de afiliado do usuário e monta o texto. **Como os dados do produto são obtidos é desconhecido.** Hipóteses: (H1) API oficial do programa de afiliados ou de produtos; (H2) leitura da página do produto; (H3) leitura feita no navegador do usuário pela extensão. Nenhuma tem evidência pública; **não presumimos H2**. | INFERIDO (estrutura) / NÃO CONFIRMADO (H1, H2, H3) |
| Dados que guarda | Credenciais por loja (item 3.2); o histórico de promoções geradas não é descrito (a aba "Últimas Promoções" é um feed de produtos em alta, não histórico). | COMPROVADO (credenciais); histórico NÃO CONFIRMADO |
| Processamento assíncrono | A espera de "alguns segundos" é coerente com chamada síncrona demorada ou job curto. | INFERIDO; NÃO CONFIRMADO |
| Serviço externo | A loja (API ou página). Para a Shopee, o vídeo manda usar a Open API do afiliado (App ID e Secret): indício de uso da API oficial de afiliado nessa loja. | INFERIDO — `YT:a4M2n3tsBqo` |
| Como volta ao usuário | Na mesma tela, em segundos, com a conversão de link destacada. | COMPROVADO — `MAN p.9` |
| Erros possíveis | Link não convertido (aviso no painel); preço ou título errados (por isso mandam conferir); link do Mercado Livre que não é gerado (vídeo de solução); loja não reconhecida; credencial ausente ou vencida. | COMPROVADO (os três primeiros: `MAN p.5`, `p.9`, `LOV`); demais INFERIDO |

### 3.2 Afiliados (credenciais e conversão do link)

| Pergunta | Resposta | Etiqueta / fonte |
|---|---|---|
| O que o usuário vê | "Minhas Afiliações": lista de lojas; botão de configuração com vídeo tutorial por loja; campos de credencial (ex.: App Key e Secret na Shopee); botão Salvar; mensagem de sucesso. | COMPROVADO — `MAN p.5` |
| O que o frontend faz | Formulário de credenciais por loja; exibe status "configurado com sucesso" por loja. | COMPROVADO (status por loja, `MAN p.11`) / INFERIDO (resto) |
| Requisição ao backend | Envio das credenciais para gravar; consulta de status. Rotas desconhecidas. | INFERIDO / NÃO CONFIRMADO |
| Serviço que processa | Cofre de credenciais por usuário e por loja; a conversão do link usa a credencial do **próprio usuário**. Se "salvar com sucesso" inclui chamada de teste à loja ou só validação de formato: não dito. | COMPROVADO (credencial é do usuário, `MAN p.5`) / NÃO CONFIRMADO (teste) |
| Dados que guarda | Credenciais por loja. Criptografia e política de retenção: não documentadas. A promessa de "não guardar senhas" é feita para WhatsApp e Telegram, não para afiliados. | COMPROVADO (existência); NÃO CONFIRMADO (proteção) — `MAN p.6` |
| Processamento assíncrono | Não aplicável à configuração. | INFERIDO |
| Serviço externo | Programas de afiliados. Shopee: Open API do afiliado, credenciais liberadas por e-mail em cerca de 48 h após pedido na Central de Ajuda (descrição do vídeo). Demais lojas: não descritas. | COMPROVADO (Shopee, só descrição) — `YT:a4M2n3tsBqo`; demais NÃO CONFIRMADO |
| Como volta ao usuário | Mensagem de sucesso; depois, a cada promoção, destaque do link convertido ou aviso de não convertido. | COMPROVADO — `MAN p.5`, `p.9` |
| Erros possíveis | Credencial errada ou trocada pela loja ("atualize para não perder comissões"); liberação demorada da Shopee; ausência de credencial (sem comissão). | COMPROVADO — `MAN p.5`, `p.9`, `YT` |

### 3.3 Motor de anúncios: templates, IA, cupons e artes

| Pergunta | Resposta | Etiqueta / fonte |
|---|---|---|
| O que o usuário vê | Menu Templates com editor e botão de visualizar; conjunto fechado de variáveis (título, preço, link, cupom, imagem); bloco condicional por variável; botão "gerar template com IA" a partir de um pedido em texto livre. Em Imagens de Fundo: galeria e upload. Em Cupons: cadastro. | COMPROVADO — `MAN p.7`, `p.8` |
| O que o frontend faz | Editor com pré-visualização; chamada para gerar template por IA; upload de imagens; formulário de cupom. | INFERIDO |
| Requisição ao backend | Salvar/listar templates, cupons e imagens; pedir texto por IA; renderizar prévia. Rotas desconhecidas. | INFERIDO / NÃO CONFIRMADO |
| Serviço que processa | (a) **Renderizador de texto** por substituição de variáveis com blocos condicionais (comportamento COMPROVADO: a linha some sem cupom; a sintaxe parece de template do tipo "mustache", INFERIDO). (b) **IA de texto**: transforma o pedido do usuário em template; provedor e modelo desconhecidos. (c) **Arte**: o texto da promoção entra "por cima" da imagem de fundo (COMPROVADO como resultado); como é renderizada (servidor, navegador, IA generativa) é desconhecido. "Artes personalizadas com IA" consomem tokens (COMPROVADO), logo há geração por IA em algum ponto; modelo NÃO CONFIRMADO. | Mistos conforme o texto |
| Dados que guarda | Templates, cupons, imagens enviadas, dados da loja virtual (endereço, nome, logo, banner). Armazenamento de arquivos: provavelmente objeto/arquivo (INFERIDO). Saldo de tokens de IA por usuário (INFERIDO a partir de `MAN p.4`). | COMPROVADO (existência) / INFERIDO (como) |
| Processamento assíncrono | Geração de arte por IA tende a ser lenta e assíncrona; nada dito. | INFERIDO fraco / NÃO CONFIRMADO |
| Serviço externo | Provedor de IA (texto e, possivelmente, imagem). Não identificado. | NÃO CONFIRMADO |
| Como volta ao usuário | Prévia do template; mensagem e arte prontas na tela de promoção. | COMPROVADO — `MAN p.8`, `p.9` |
| Erros possíveis | Imagem de baixa resolução ou formato fora de PNG/JPG; fundo com texto demais; tokens esgotados (afeta só arte por IA); variável sem dado (cupom ausente é tratado pelo condicional). | COMPROVADO — `MAN p.4`, `p.7`, `p.8`, `p.11` |

### 3.4 WhatsApp

| Pergunta | Resposta | Etiqueta / fonte |
|---|---|---|
| O que o usuário vê | Grupos, adicionar WhatsApp; no celular: Configurações, Dispositivos conectados, Conectar dispositivo; no painel: gerar QR, escanear, dar nome ao dispositivo, esperar sincronizar; "Conectado com sucesso"; lista dos grupos; marcar ativos; desconectar. Regra das 24 h para trocar de grupo ativo. | COMPROVADO — `MAN p.6` |
| O que o frontend faz | Mostra o QR e o estado até conectar; lista grupos e permite ativar/desativar. Forma de atualização (polling ou evento) não dita. | INFERIDO |
| Requisição ao backend | Pedir QR; consultar estado; listar grupos; ativar/desativar grupo; enviar mensagem (com imagem). Rotas desconhecidas. | INFERIDO / NÃO CONFIRMADO |
| Serviço que processa | Gerenciador de **sessões do WhatsApp Web** (uma por número conectado) que mantém a sessão viva e envia mensagens. O próprio manual afirma: não há API oficial para grupos; a automação usa a sessão do usuário "como se fosse uso manual", só em grupos que ele administra. Qual biblioteca ou provedor sustenta isso é desconhecido. | COMPROVADO (sessão Web, sem API oficial, `MAN p.12`); biblioteca/provedor NÃO CONFIRMADO |
| Dados que guarda | Estado da sessão do dispositivo vinculado (necessário para ficar conectado), lista de grupos, grupos ativos e data de ativação (para a regra de 24 h), registros de envio. O manual promete que a plataforma não guarda **senhas**. | INFERIDO (sessão, datas, logs) / COMPROVADO (promessa, `MAN p.6`) |
| Processamento assíncrono | Sim: sincronização inicial após o QR (a espera é descrita), sessão persistente e envio agendado. | COMPROVADO (espera) / INFERIDO (resto) |
| Serviço externo | WhatsApp, por canal **não oficial** (Web). A justificativa de "sem teste grátis" por custo de manter instâncias abertas indica **sessão persistente por usuário**. | COMPROVADO (alegação, `MAN p.4`) / INFERIDO (arquitetura) |
| Como volta ao usuário | Estado "Conectado"; grupos listados; mensagem aparece no grupo. Confirmação de entrega por post: não descrita. | COMPROVADO (conexão) / NÃO CONFIRMADO (entrega) |
| Erros possíveis | Perda de sincronização (o checklist manda desconectar e reconectar); QR expirado (INFERIDO); número bloqueado ou banido pelo WhatsApp (risco, ver seção 6; as páginas lidas não trazem aviso); grupo em que o usuário não é admin. | COMPROVADO (dessincronização, `MAN p.11`; admin, `MAN p.12`) / INFERIDO (QR) |

### 3.5 Telegram

| Pergunta | Resposta | Etiqueta / fonte |
|---|---|---|
| O que o usuário vê | Grupos, adicionar Telegram; informa **número e código de verificação**; vídeo na própria tela; depois lista de grupos para ativar. | COMPROVADO — `MAN p.6` |
| O que o frontend faz | Formulário em duas etapas (número, depois código); lista grupos. | INFERIDO |
| Requisição ao backend | Iniciar login com o número; confirmar código; listar; ativar; enviar. | INFERIDO / NÃO CONFIRMADO |
| Serviço que processa | Número mais código é o fluxo de **login de conta de usuário** (cliente do Telegram), não o de bot (bot nasce de um token no BotFather, sem telefone; a doc do Omni confirma: "conecte um bot do Telegram com o token do BotFather", `OMNI`). Logo, a hipótese mais forte é **sessão de usuário**. Contra-indício: a página do Telegram tem a expressão "bot pronto", sem explicar. | INFERIDO (forte); "bot pronto" NÃO CONFIRMADO — `MAN p.6`, `SITE:telegram`, `OMNI` |
| Dados que guarda | Sessão da conta (se for usuário), grupos ativos, logs. Proteção da sessão: não documentada. | INFERIDO / NÃO CONFIRMADO |
| Processamento assíncrono | Envio agendado e piloto; login interativo é síncrono. | INFERIDO |
| Serviço externo | Telegram. API de cliente ou Bot API: **desconhecido**. | NÃO CONFIRMADO |
| Como volta ao usuário | Estado conectado e lista de grupos; mensagem no grupo. | INFERIDO |
| Erros possíveis | Código inválido ou expirado, senha em duas etapas, limite de ritmo do Telegram, sessão revogada pelo usuário. | INFERIDO |

### 3.6 Piloto automático ("Anúncios Automáticos") e feed

| Pergunta | Resposta | Etiqueta / fonte |
|---|---|---|
| O que o usuário vê | Anúncios Automáticos, novo anúncio automático; escolhe categoria (eletrônicos, moda, casa), horários, frequência, grupos e template; ativa. O manual dá o exemplo de "N anúncios por dia" com um por horário. Disponível a partir da 3ª faixa. O feed "Últimas Promoções" (a partir da 2ª faixa) lista produtos em alta. | COMPROVADO — `MAN p.10` |
| O que o frontend faz | Formulário de regra; lista de regras ativas. | INFERIDO |
| Requisição ao backend | Criar/ativar/pausar regra; (feed) listar ofertas; gerar promoção a partir de uma oferta do feed. | INFERIDO / NÃO CONFIRMADO |
| Serviço que processa | Em cada horário configurado, um agendador escolhe uma oferta da categoria, gera o anúncio (template, arte, link do usuário) e envia aos grupos. **Busca por categoria:** fonte desconhecida. Hipóteses: (H1) APIs oficiais de ofertas das lojas; (H2) feeds de produtos; (H3) catálogo central da plataforma, compartilhado entre usuários, também usado pelo feed curado. Sem evidência para nenhuma; **não presumimos scraping**. | INFERIDO (agendador); fonte NÃO CONFIRMADO |
| Fila e horários | Horários fixos do dia por regra. Atraso, retentativa e fila de envio não descritos. | COMPROVADO (horários) / NÃO CONFIRMADO (fila) |
| Anti-repetição | **Não documentada.** O manual apenas aconselha o usuário a alternar categorias para não repetir sempre o mesmo nicho — o que sugere que repetição é possível. | NÃO CONFIRMADO — `MAN p.12` |
| Distribuição entre grupos | Os grupos marcados na regra recebem; se todos recebem a mesma oferta ou se a oferta é repartida: não dito. | NÃO CONFIRMADO |
| Frequência | Definida pelo usuário (um por horário). O manual **recomenda** começar com 1 ou 2 por dia e chegar a 3 a 5; teto imposto não documentado. | COMPROVADO (config, recomendação) / NÃO CONFIRMADO (teto) |
| Dados que guarda | Regras, histórico de ofertas já enviadas (necessário para qualquer anti-repetição; se existe, é INFERIDO), logs. | INFERIDO |
| Processamento assíncrono | Sim, contínuo, 24 h por dia. | COMPROVADO — `MAN p.10` |
| Serviço externo | Fonte de ofertas (desconhecida), IA (se template por IA), WhatsApp/Telegram. | NÃO CONFIRMADO |
| Como volta ao usuário | Publicações aparecem nos grupos; painel de resultado não descrito. | NÃO CONFIRMADO |
| Erros possíveis | Sem credencial de afiliado: link original, sem comissão; grupo desconectado; template ausente; categoria sem oferta. | COMPROVADO (credencial, `MAN p.9`) / INFERIDO |
| "Agendar com IA" | Sugere o horário a partir do "engajamento do grupo". Em grupo de WhatsApp sem API oficial, medir engajamento exigiria ler atividade do grupo ou medir cliques (que só existem se o link passar por um redirecionador próprio, não mencionado). | COMPROVADO (alegação, `MAN p.10`) / mecanismo NÃO CONFIRMADO |

### 3.7 Monitor de grupos

| Pergunta | Resposta | Etiqueta / fonte |
|---|---|---|
| O que o usuário vê | **Nada descrito no manual (13 páginas).** Só: vídeo curto sobre monitor de grupos e canais do WhatsApp (marcado como da faixa de topo); página de marketing com a frase de que o monitor converte ofertas para o link de afiliado e a publicação automática posta sozinha no WhatsApp e no Telegram. | COMPROVADO (existência e frases) — `LOV`, `SITE:monitor` |
| Leitura mais provável do comportamento | O usuário aponta grupos ou canais de **origem**; o sistema lê as mensagens, acha links de loja, troca pelo link de afiliado do usuário e republica nos grupos de destino dele. É a leitura coerente com "converte ofertas para o seu link". | INFERIDO |
| O que o frontend faz | Escolha de origens e destinos; painel de status. | INFERIDO / NÃO CONFIRMADO |
| Requisição ao backend | Cadastro de origens; (recebimento de mensagens ocorre no servidor, não no frontend). | INFERIDO |
| Serviço que processa | Ingestão contínua de mensagens recebidas pela sessão do WhatsApp Web do usuário (que, em grupos dos quais ele é membro, recebe as mensagens); extração de links; conversão; fila de republicação. Filtros, deduplicação, atraso, limite de origens: desconhecidos. Se também lê **canais** (newsletters) do WhatsApp: o título diz "canais"; como, desconhecido. | INFERIDO / NÃO CONFIRMADO |
| Dados que guarda | Desconhecido: pode guardar só o link ou o texto inteiro, e o autor. A política de privacidade lida não traz corpo. | NÃO CONFIRMADO |
| Processamento assíncrono | Sim, por natureza (fluxo de eventos). | INFERIDO |
| Serviço externo | WhatsApp (sessão não oficial). | INFERIDO |
| Como volta ao usuário | Posts nos grupos de destino; relatório não descrito. | NÃO CONFIRMADO |
| Erros e riscos | Banimento do número; LGPD (mensagens de terceiros); republicar imagem e texto de outros; laço origem/destino; conteúdo de loja fora do programa do usuário. Ver seção 13. | INFERIDO |

---

## 4. Fluxo completo: link até a publicação

### 4.1 Parte visível (COMPROVADO — `MAN p.13`, `p.9`)

| # | Passo do usuário | Etiqueta |
|---|---|---|
| 1 | Abre a tela de gerar promoção. | COMPROVADO |
| 2 | Cola o link do produto (a loja é detectada sozinha). | COMPROVADO |
| 3 | Escolhe o template (padrão, especial ou gerado por IA). | COMPROVADO |
| 4 | Aciona "Gerar Promoção", espera alguns segundos e **confere** título, preço e se o link foi convertido. | COMPROVADO |
| 5 | Seleciona o grupo de destino entre os grupos ativos. | COMPROVADO |
| 6 | Escolhe enviar agora, agendar ou agendar com IA. | COMPROVADO |

### 4.2 Parte interna (reconstruída; INFERIDA, salvo o marcado)

| # | Passo interno | Etiqueta |
|---|---|---|
| 7 | O painel envia a URL ao backend (autenticada). | INFERIDO |
| 8 | O backend reconhece a loja pelo domínio (e, se for link curto, descobre a loja de destino). | INFERIDO |
| 9 | Obtém título, preço, imagem e disponibilidade do produto. **Mecanismo desconhecido** (H1, H2, H3 da seção 3.1). | NÃO CONFIRMADO |
| 10 | Aplica a credencial de afiliado do usuário e gera o link; sem credencial, mantém o original e marca como "não convertido". | COMPROVADO (comportamento, `MAN p.5`, `p.9`); INFERIDO (como) |
| 11 | Busca o cupom ativo do usuário para aquela loja e preenche as variáveis do template; o bloco condicional some se não há cupom. | COMPROVADO (comportamento, `MAN p.7`, `p.8`) |
| 12 | Monta a arte (imagem do produto sobre fundo, texto por cima). | COMPROVADO (resultado, `MAN p.7`); INFERIDO (como) |
| 13 | Devolve a prévia ao painel. | COMPROVADO |
| 14 | Ao confirmar, cria um item de envio por grupo marcado. "Enviar agora" entra na fila na hora; "agendar" guarda a hora. | INFERIDO |
| 15 | Um trabalhador assíncrono pega o item no horário, usa a sessão do canal (WhatsApp Web ou Telegram) e posta no grupo. | INFERIDO |
| 16 | O resultado do envio é registrado e fica visível na aba de agendamentos enquanto pendente (editar ou cancelar até enviar). | COMPROVADO (aba, `MAN p.10`); INFERIDO (registro) |

Pontos de falha prováveis: passos 8 (loja não reconhecida), 9 (produto sem dado), 10 (credencial), 15 (sessão caiu).

---

## 5. Marketplaces

| Loja | DivulgaNinja (o que as fontes dizem) | Etiqueta / fonte | SIL hoje (código) |
|---|---|---|---|
| Shopee | Credencial do usuário (App Key/ID e Secret da Open API do afiliado); vídeo e guia próprios. | COMPROVADO — `MAN p.5`, `YT:a4M2n3tsBqo` | `providers/shopee.provider.ts`: GraphQL oficial (`generateShortLink`, `productOfferV2`) com **credencial da plataforma**; a tag do usuário é ignorada (BR-MKT-002); esquema "inferido da documentação", a validar. |
| Mercado Livre | Credencial do usuário (tipo não descrito); existe vídeo de solução para link não gerado. | COMPROVADO (existência) — `MAN p.5`, `LOV` | `providers/mercado-livre.provider.ts`: dados pela API pública `api.mercadolibre.com/items`; link = tag do usuário (`matt_word`) acrescentada à URL. |
| Amazon | Credencial do usuário (tipo não descrito). | COMPROVADO (existência) — `MAN p.5` | `providers/amazon.provider.ts`: só acrescenta a tag; `validateProductUrl` lança 501. PA-API 5 descontinuada em 2026; substituta: Creators API (OAuth 2.0). |
| AliExpress | Credencial do usuário. | COMPROVADO — `MAN p.5` | `providers/aliexpress.provider.ts`: gateway oficial `api-sg.aliexpress.com`, `tracking_id` = tag do usuário; app key/secret da plataforma. |
| Magazine Luiza | Credencial do usuário. | COMPROVADO — `MAN p.5` | `providers/magazine-luiza.provider.ts`: link via Awin; **sem dados de produto** (501). |
| Shein | Listada entre as sete. | COMPROVADO — `MAN p.5` | **Ausente** do enum `Marketplace`. |
| Natura | Listada entre as sete. | COMPROVADO — `MAN p.5` | `providers/natura.provider.ts` (Awin, sem dados de produto). |
| Casas Bahia, KaBuM, Hotmart | Só guias no site; integração não descrita. | COMPROVADO (guia) / NÃO CONFIRMADO (integração) — `HOME` | Casas Bahia e KaBuM: providers Awin sem dados de produto; Hotmart: não é loja, sem provider. |

Leitura: o produto concorrente **cobre mais lojas "na vitrine"** (sete) do que o SIL consegue **resolver de ponta a ponta** hoje (Shopee,
AliExpress e Mercado Livre têm dados e link; Amazon e as lojas Awin têm só o link). Como o DivulgaNinja obtém o dado de Amazon e Magalu
é **NÃO CONFIRMADO**; as três hipóteses da seção 3.1 valem. Para o SIL, o caminho oficial é a API de afiliado de cada programa
(seção 15 e 16).

---

## 6. WhatsApp: as vias possíveis, sem maquiagem

| Via | O que é | Posta em grupo existente? | Lê grupo? | Risco | Quem usa |
|---|---|---|---|---|---|
| **A. WhatsApp Web / QR (não oficial)** | O número do usuário é vinculado como "dispositivo conectado"; o serviço usa a sessão como um cliente Web. | Sim | Sim (recebe as mensagens dos grupos em que o número está) | **Alto e permanente:** viola os termos do WhatsApp; o número pode ser banido mesmo seguindo boas práticas. | DivulgaNinja (**COMPROVADO**, `MAN p.12`); SIL no canal opt-in via Omni (`docs/ZAPI_WHATSAPP_GRUPOS.md`) |
| **B. Biblioteca de automação** | Código aberto que reimplementa o protocolo do Web (por conexão direta ou por automação do navegador). Exemplos públicos: Baileys, whatsapp-web.js. | Sim | Sim | Igual à via A, mais manutenção própria e quebra a cada mudança do protocolo. | **Não há evidência** de qual o DivulgaNinja usa (NÃO CONFIRMADO). |
| **C. WhatsApp Business Cloud API (oficial)** | Meta, número de empresa, mensagens por modelo aprovado e janela de 24 h. | **Não.** A Groups API só opera em grupos criados pela empresa (limite de 8 participantes, entrada por convite). Não há documentação oficial de publicação em canais. | Não | Baixo (é o caminho oficial), mas **não serve** a quem divulga em grupos grandes que já administra. | SIL tem `WhatsAppPublisher` para um número com opt-in; limites em `docs/WHATSAPP_LIMITES.md`. |
| **D. Modo assistido (`wa.me`)** | O sistema prepara o texto e abre o WhatsApp do usuário; ele escolhe o grupo e envia. | Indireto (o usuário envia) | Não | Nenhum para o número. | SIL (`whatsapp-assisted.publisher.ts`, BR-CHAN-014). |

Etiquetas da tabela: as linhas C e D são **COMPROVADAS** pelo registro do próprio SIL (`docs/WHATSAPP_LIMITES.md`, verificado em 2026-11-14, fonte oficial da Meta citada lá); as linhas A e B (o que
postam, leem e o risco) são **INFERIDAS** de como esses clientes funcionam, exceto que o DivulgaNinja usa a via A, **COMPROVADO** em `MAN p.12`.

**Riscos de banimento (todas as vias A e B):** não existe configuração que os elimine. O que o produto controla é **volume e ritmo**
(teto por hora e por dia, intervalo entre envios, silêncio noturno, número novo mais devagar, parar ao primeiro erro de número
bloqueado) e **transparência** com o cliente (termo de risco, opt-in). O SIL já aplica isso em `modules/zapi/domain/send-policy.ts`.
**Este documento não recomenda nem descreve técnicas para evitar a detecção pelo WhatsApp**; a política do SIL é de limite de
volume, não de disfarce.

**O que é o Omni Z-API** (fontes: `docs/ZAPI_WHATSAPP_GRUPOS.md` e a doc pública `OMNI`): plataforma da Z-API, com espaço de trabalho e
chave secreta, que conecta cinco tipos de canal: WhatsApp oficial (Meta, Embedded Signup), **WhatsApp Web por QR "sem passar pela Meta"**,
Instagram, Messenger e Telegram (bot com token do BotFather). Entrega eventos por webhook assinado (HMAC) e avisa que a "Z-API clássica"
usa conexão não oficial. No SIL, o canal usado é o do tipo QR (`Z_API_WHATSAPP`). Limitações já documentadas no SIL: o Omni não lista
grupos nem lê metadados de grupo (a doc marca "buscar grupos" como não suportado e "metadados do grupo" como em desenvolvimento);
**não foi testado ao vivo** se o envio aceita identificador de grupo nem se o webhook do canal do dono entrega `MESSAGE_RECEIVED` de grupo.
Nota: a página de limitações do Omni trata da API oficial; o que o canal QR aceita em grupos é **NÃO CONFIRMADO**.

**Contraste com o DivulgaNinja:** depois do QR, eles mostram a lista dos grupos do usuário (COMPROVADO, `MAN p.6`). Com o Omni, o SIL
exige que o cliente digite o identificador do grupo (`docs/ZAPI_WHATSAPP_GRUPOS.md`). Trocar para a Z-API clássica (que lista grupos)
é trocar um adaptador de `ZapiGateway`, segundo o mesmo doc, mas o dono só tem conta no Omni.

---

## 7. Telegram (Bot API oficial)

| Tema | Bot API oficial (o que o SIL usa) | O que o DivulgaNinja parece fazer |
|---|---|---|
| Identidade | Bot criado no BotFather; **token** de acesso restrito ao bot. | Login por número e código (conta do usuário) — INFERIDO (`MAN p.6`). |
| Onde publica | Em canal ou grupo **onde o bot foi adicionado como administrador**. | Em qualquer grupo da conta do usuário — INFERIDO. |
| Descobrir grupos | O bot é avisado quando é adicionado ou removido de um chat (atualização `my_chat_member`): permite **registrar o destino sozinho**, sem digitar ID. | Lista automática dos grupos da conta — COMPROVADO (`MAN p.6`). |
| Ler mensagens | Só vê o que acontece onde foi adicionado e conforme o modo de privacidade do bot. Não lê canais alheios. | Monitor: NÃO CONFIRMADO para Telegram. |
| Segurança do cliente | Permissão mínima; o cliente revoga apagando o bot ou o token. | Guardar a sessão da conta dá acesso à conta inteira — risco maior para o cliente. |
| Termos | Uso de bot para divulgar em grupos próprios é caso comum; spam é proibido. | Automação por conta de usuário tem regras mais duras contra uso abusivo. |
| Ritmo | O Telegram limita mensagens por segundo e por minuto em um mesmo chat; confirmar os números na documentação oficial antes de fixar tetos. | NÃO CONFIRMADO. |

Etiquetas desta tabela: a coluna "Bot API" é **INFERIDA** de conhecimento público da Bot API que **não foi relido nesta sessão** (só o fato de o bot usar token do
BotFather é corroborado pela doc do Omni, `OMNI`); confirmar na documentação oficial antes de fixar qualquer limite. Na coluna do DivulgaNinja, "lista automática
dos grupos" é **COMPROVADO** (`MAN p.6`) e o restante é **INFERIDO** ou **NÃO CONFIRMADO**, como marcado.

SIL: `modules/automation/publishers/telegram.publisher.ts` (`sendMessage` ou `sendPhoto` com legenda, HTML); `modules/telegram-bot/` (webhook com
segredo, vínculo por código, assistente de produto, `telegram-api.client.ts`); ver `docs/TELEGRAM_DISCORD_SETUP.md`. Oportunidade: registrar destino
automaticamente via `my_chat_member` (seção 15).

---

## 8. Campanhas e agendamento

| Capacidade | DivulgaNinja | Etiqueta / fonte | SIL |
|---|---|---|---|
| Enviar agora | Sim | COMPROVADO — `MAN p.10` | `POST /sales-posts/compose` com `mode=publish` (`modules/composer`), com `Idempotency-Key`. |
| Agendar data e hora | Sim; editar ou cancelar na aba | COMPROVADO — `MAN p.10`, `p.12` | `mode=schedule` (janela de 1 min a 30 dias, `composer.service.ts`); fila BullMQ `sales-post-dispatch` e varredura de órfãos a cada 5 min (`sales-post-sweep.service.ts`). Edição do horário: sem rota de edição (há `approve`, `reject`, `confirm-sent`). |
| Agendar "com IA" | Sugere horário por engajamento do grupo | COMPROVADO (alegação) / NÃO CONFIRMADO (como) — `MAN p.10` | **Falta.** Não achei lógica de melhor horário. |
| Piloto por categoria, com horários fixos | Sim, a partir da 3ª faixa | COMPROVADO — `MAN p.10` | **Parcial:** `Campaign` com intervalo em minutos, filtros (preço, desconto, nota), modo de aprovação, conteúdo por IA ou template, repetição por BullMQ (`campaigns/`). A fonte são **produtos que o usuário cadastrou** (`CampaignProduct`); sem busca por categoria, sem horários fixos do dia. |
| Escolha da oferta | Não descrita | NÃO CONFIRMADO | `selectBestOffer` pontua por desconto, nota e volume de avaliações (`utils/score-offer.ts`). Sempre a mesma de maior nota: BR-CAMP-014 "ausente" (repetição). |
| Anti-repetição | Não descrita | NÃO CONFIRMADO | Composer: janela de 24 h por produto e canal (`PublishGuardService`); monitor: hash da oferta por destino (`offer-identity.ts`). Campanha: ausente. |
| Cadência por canal | Só recomendação | COMPROVADO (recomendação) — `MAN p.12` | Intervalo mínimo por canal no composer (15 min, `COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES`) e política de envio do WhatsApp (`send-policy.ts`). |
| Distribuição de um lote ao longo do dia | Não descrita | NÃO CONFIRMADO | Doc diz que "distribuir um lote em horários" é outra etapa (`docs/ZAPI_WHATSAPP_GRUPOS.md`). |
| Vários grupos de uma vez | "10 grupos com 1 clique" (título) | COMPROVADO (título) — `HOME` | Composer: até 20 destinos por post (`COMPOSE_MAX_TARGETS`) e listas de canais (`channel-lists`). |

---

## 9. Arquitetura de referência RECONSTRUÍDA

> **Atenção: esta NÃO é a arquitetura real do DivulgaNinja.** É um desenho de referência que **reconstruímos** a partir do comportamento
> descrito nas fontes públicas, para orientar o SIL. Nenhum bloco, fluxo ou nome abaixo foi observado no sistema deles.
> Setas e componentes são **INFERIDOS**.

```mermaid
flowchart LR
  subgraph Cliente["Navegador ou app instalado"]
    UI["Painel web (PWA)"]
    EXT["Extensao de navegador (hipotese)"]
  end
  subgraph Backend["Backend reconstruido (hipotetico)"]
    API["API autenticada"]
    AUTH["Contas e plano (e-mail, Google, checkout)"]
    CRED["Cofre de credenciais de afiliado"]
    PROD["Captura de produto e conversao de link"]
    TPL["Templates, cupons e IA de texto"]
    ART["Compositor de artes"]
    SCH["Agendador e fila de envio"]
    AUTO["Piloto automatico (regras e selecao)"]
    CAT["Catalogo de ofertas (feed e categorias)"]
    MON["Ingestao do monitor de grupos"]
    GW["Gateway de canais (sessoes)"]
  end
  subgraph Externos["Servicos externos"]
    MKT["APIs ou paginas das lojas"]
    LLM["Provedor de IA"]
    WA["WhatsApp (sessao Web por QR)"]
    TG["Telegram"]
    PAY["Checkout (Hotmart ou Kiwify)"]
  end
  DB[("Banco de dados")]
  OBJ[("Armazenamento de imagens")]
  UI --> API
  EXT -.-> API
  API --> AUTH
  AUTH --> PAY
  API --> CRED
  API --> PROD
  PROD --> MKT
  PROD --> CRED
  API --> TPL
  TPL --> LLM
  TPL --> ART
  ART --> OBJ
  API --> SCH
  AUTO --> CAT
  AUTO --> PROD
  AUTO --> SCH
  CAT --> MKT
  MON --> PROD
  MON --> SCH
  SCH --> GW
  GW --> WA
  GW --> TG
  WA -.-> MON
  API --> DB
  SCH --> DB
  AUTO --> DB
```

```mermaid
sequenceDiagram
  actor U as Usuario
  participant P as Painel
  participant A as API
  participant K as Captura de produto
  participant T as Templates e arte
  participant Q as Fila de envio
  participant G as Gateway de canais
  participant C as WhatsApp ou Telegram
  U->>P: cola o link e escolhe template e grupo
  P->>A: pedido de promocao
  A->>K: identificar loja e obter dados
  K-->>A: titulo, preco, imagem, link convertido ou aviso
  A->>T: renderizar texto e arte
  T-->>A: mensagem e imagem
  A-->>P: previa para conferir
  U->>P: confirma envio agora ou agendado
  P->>A: criar item de envio por grupo
  A->>Q: enfileirar com horario
  Q->>G: no horario, publicar
  G->>C: mensagem no grupo
  G-->>Q: resultado
  Q-->>A: registrar estado
```

Pontos de acoplamento que a reconstrução sugere (todos INFERIDOS): (1) o **cofre de credenciais** é usado por captura de produto
e piloto; (2) **a fila de envio é única** para envio manual, agendado, piloto e monitor; (3) a **sessão de canal** é o recurso caro e
persistente (justifica a ausência de teste grátis no WhatsApp, `MAN p.4`).

---

## 10. Modelagem inicial de dados (só como referência)

Modelo **hipotético**, desenhado a partir do comportamento visível; não reflete o banco deles.

| Entidade | Campos principais | Observação | Equivalente no SIL (`schema.prisma`) |
|---|---|---|---|
| Usuário e assinatura | id, e-mail, idioma, plano, status, origem (checkout) | Plano liberado pelo e-mail do checkout. | `User`, `Subscription`, `Plan` (+ `maxSocialConnections`, `maxZapiSendsPerDay`, `maxMonitors`, `maxMonitorSources`) |
| Credencial de afiliado | usuário, loja, segredo cifrado, estado, último teste | Uma por loja. | `MarketplaceTag` (tag cifrada, `PENDING/CONNECTED/INVALID`) |
| Conta de canal | usuário, tipo, estado, segredo da sessão cifrado | WhatsApp, Telegram. | `SocialConnection` + `ZapiConsent` |
| Grupo de destino | conta, id externo, nome, ativo, ativado em, bloqueado até | Regra de 24 h usa "ativado em". | `SocialConnection` (um grupo por conexão no Z-API); `ChannelList` e `ChannelListItem` |
| Template | usuário, nome, corpo, origem (padrão, manual, IA) | Variáveis fechadas. | `ContentTemplate`; assinatura por canal em `ChannelSignature` |
| Cupom | usuário, loja, nome, código, tipo e valor, validade | | `Coupon` |
| Imagem de fundo | usuário ou global, arquivo, resolução | | Não existe (tela pendente) |
| Loja virtual | usuário, endereço, nome, logo, banner, paleta | | Não existe |
| Produto capturado | loja, id externo, título, preço, preço original, imagem, capturado em | Cache curto. | `Product`; cache de prévia em `marketplace-preview-cache.ts` |
| Link de afiliado | usuário, produto, URL gerada, convertido sim ou não | | `AffiliateLink` (com redirecionador próprio e cliques) |
| Promoção | usuário, produto, texto, arte, link, origem (manual, piloto, monitor) | | `SalesPost` |
| Item de envio | promoção, destino, horário, estado, tentativas, erro | | `SalesPostTarget` |
| Regra de piloto | usuário, categoria, horários, frequência, destinos, template, ativa | | `Campaign` (sem categoria nem horários fixos) |
| Oferta candidata | origem, hash, estado, motivo de descarte, validade | | `MonitorOffer` |
| Monitor e origem | usuário, destino, janela, filtros; origem (grupo ou página) | | `OfferMonitor`, `OfferMonitorSource`, `OfferMonitorWebhook` |
| Consentimento | usuário, tipo, versão dos termos, data | | `ZapiConsent` |
| Uso de IA | usuário, tokens, resultado | | `AiGeneration` |
| Auditoria e logs de envio | evento, usuário, data | | `AuditLog` e logs de post |

---

## 11. Módulos NestJS necessários, mapeados ao que o SIL já tem

Pastas existentes em `packages/backend/src/modules/`: activity, affiliate-links, analytics, api-keys, auth, automation, campaigns, categories,
channel-lists, composer, content, coupons, data-retention, discord-bot, feedback, health, legal, marketplace, notifications, offer-monitor,
payments, products, referrals, shared, social-connections, support, telegram-bot, users, zapi.

| Módulo necessário | Responsabilidade | No SIL | Estado |
|---|---|---|---|
| Contas e plano | Login, plano, limites | `auth` (inclui Google), `users`, `payments`, `shared/plan-access` | JÁ TEM |
| Credenciais de afiliado | Cofre por usuário e loja | `marketplace` (`MarketplaceTag`, `marketplace-credential-schema.ts`) | PARCIAL (Shopee e Rakuten ignoram a tag do usuário) |
| Adaptadores de loja | Detectar loja, dados, link | `marketplace/providers/*` + `marketplace-provider.registry.ts` | PARCIAL (Amazon e Awin sem dados) |
| Captura e prévia | Link para dados do produto | `marketplace-preview.service.ts`, `products` | JÁ TEM (3 lojas com dados) |
| Composição | Link para texto, rascunho, envio | `composer`, `content` (templates, copy determinística, IA, assinatura) | JÁ TEM |
| Artes e imagens | Fundo, composição, status | — | FALTA |
| Cupons | Cupom por loja na mensagem | `coupons` | JÁ TEM |
| Publicação e fila | Fila, retentativa, varredura | `automation` (`queue/`, `publishers/`, `publish-guard`) | JÁ TEM |
| Canais | WhatsApp, Telegram, Discord | `zapi`, `telegram-bot`, `discord-bot`, `social-connections` | PARCIAL (WhatsApp sem lista de grupos) |
| Piloto automático | Regras por categoria e horário | `campaigns` | PARCIAL |
| Catálogo de ofertas | Feed e busca oficial por loja | — (`OfferSourcePort` só está desenhado para o monitor) | FALTA |
| Monitor | Origens, fila, política, painel | `offer-monitor` | PARCIAL (backend sem UI; sem teste ao vivo) |
| Análise | Cliques e resultados | `affiliate-links` (redirecionador), `analytics` | JÁ TEM |
| Indicação | Comissão recorrente | `referrals` | PARCIAL (desconto de indicação; comissão recorrente não encontrada) |
| Conformidade | Retenção, termos, consentimento | `data-retention`, `legal`, `zapi/application/zapi-access.service.ts` | PARCIAL (docs LGPD do monitor pendentes) |
| Suporte | Chamados | `support` | PARCIAL (sem assistente de IA) |

---

## 12. Integrações externas

| Integração | Uso | DivulgaNinja | SIL |
|---|---|---|---|
| APIs de afiliados (Shopee, AliExpress, Mercado Livre, Awin, eBay etc.) | Dados e links | Shopee comprovada como "Open API" na descrição de vídeo; demais NÃO CONFIRMADO | Shopee GraphQL, AliExpress (gateway sync), Mercado Livre (API pública), Awin (`GET /accounts` e links), eBay |
| Amazon | Dados de produto | NÃO CONFIRMADO | Creators API a adotar (PA-API 5 descontinuada em 2026) |
| WhatsApp | Envio e leitura | Sessão Web (COMPROVADO) | Omni Z-API (QR, opt-in); Cloud API (um número); `wa.me` assistido |
| Telegram | Envio | Provável conta de usuário (INFERIDO) | Bot API |
| Discord | Envio | Não aparece nas fontes | Bot (`discord-bot`) |
| Provedor de IA | Texto (e artes) | NÃO CONFIRMADO | Anthropic (`@anthropic-ai/sdk`, `content/ai-content.service.ts`) |
| Checkout e cobrança | Assinaturas | Hotmart (e Kiwify no primeiro acesso) — COMPROVADO | Mercado Pago e Stripe (`docs/PAYMENTS.md`) |
| E-mail | Recuperação de senha, avisos | Recuperação existe (`MAN p.3`) | SMTP (`docs/EMAIL_DNS.md`) |
| Armazenamento de imagens | Fundos e artes | NÃO CONFIRMADO | Não há compositor; imagens vêm do provider |
| Publicação em redes | Instagram etc. | Só artes; sem envio (`MAN p.12`) | `instagram.publisher.ts`, `postiz.publisher.ts` e outros |

---

## 13. Limitações e riscos

| Risco | Descrição | Mitigação para o SIL | Etiqueta |
|---|---|---|---|
| Banimento do número (WhatsApp) | Vias A e B violam termos do WhatsApp; o risco não zera. | Opt-in com termo, tetos de volume e ritmo, silêncio, parar no primeiro sinal; dizer o risco na tela. Sem técnica de evasão. | COMPROVADO (alegação do próprio DivulgaNinja de que não há API oficial para grupos) |
| Termos das lojas | Cada programa de afiliados tem regras de divulgação, de exibição de preço e de uso do link. Ler a página do produto de forma automática pode violar os termos da loja. | Usar só API de afiliado; não baixar página de produto; revisar termos por loja (a change `add-offer-monitor` diz que isso **ainda não foi feito**). | INFERIDO (conteúdo dos termos não foi lido aqui) |
| CAPTCHA e bloqueio | CAPTCHA é a resposta da loja a tráfego automatizado em páginas de produto. | **Caminho oficial é a API de afiliado**; nunca contornar; ao primeiro bloqueio, parar e avisar (já é o desenho do scanner). | COMPROVADO (decisão e desenho no SIL, `design.md`) |
| LGPD: mensagens de terceiros | Monitorar grupo é tratar mensagens de pessoas que não aderiram ao SIL (nome, telefone, texto). | Guardar só URL e hash; descartar remetente e texto; retenção curta (30 dias); opt-in; teste de legítimo interesse; **revisão de advogado pendente**. A política de privacidade do concorrente não pôde ser lida. | COMPROVADO (desenho do SIL) / NÃO CONFIRMADO (prática do concorrente) |
| Sessão do usuário como segredo | Sessão do WhatsApp Web e conta do Telegram dão acesso amplo à conta. | Cifrar em repouso; permitir revogar; preferir bot no Telegram. | INFERIDO |
| Atribuição de comissão | Se o link sai pela conta da plataforma, a comissão não é do usuário. | Credencial por usuário (Shopee, Rakuten) ou desligar até existir. | COMPROVADO no SIL (BR-MKT-002); o DivulgaNinja pede credencial do usuário (`MAN p.5`) |
| Preço desatualizado | Promoção publicada tarde mostra preço velho. | Validade da oferta e do dado; preço só do provider (já é regra no SIL). | INFERIDO |
| Laço e amplificação | Monitor lendo grupo que outro monitor posta. | Origem diferente do destino; dedupe por hash (já no SIL). | INFERIDO |
| Sem verificação de admin | O Omni não verifica se o número é admin nem se só admin fala. | Declaração do cliente com data (já no SIL). | COMPROVADO — `docs/ZAPI_WHATSAPP_GRUPOS.md` |
| Afirmações de marketing | Páginas do concorrente não trazem aviso de risco (na extração lida). | Toda afirmação do SIL deve ser verdadeira ou marcada como "Exemplo" (regra do `CLAUDE.md`). | NÃO CONFIRMADO |

---

## 14. Comparação funcionalidade por funcionalidade: DivulgaNinja x SIL

Estado: **JÁ TEM**, **PARCIAL** ou **FALTA**. Evidência = arquivo ou módulo do SIL lido nesta análise. A coluna "DN" usa as etiquetas da legenda.

Decisão do dono do SIL (2026-11-18), refletida nas linhas 28 a 30: **monitorar grupos de WhatsApp e escanear páginas de listagem estão PERMITIDOS**, com opt-in
por usuário, limites anti-banimento e **sem baixar página de produto de loja** (título, preço e imagem vêm das APIs oficiais de afiliado). Isso tira do SIL a
dependência do caminho de captura que o DivulgaNinja talvez use (H2 e H3 da seção 3.1, NÃO CONFIRMADO) e coloca o peso nos adaptadores oficiais.
Estado do snapshot: o backend do monitor está escrito e ligado ao `AppModule`, mas `openspec/changes/add-offer-monitor/tasks.md` ainda mostra os itens de código
desmarcados (documento defasado em relação ao código) e uma outra sessão ainda trabalha na worktree.

| # | Funcionalidade | DN (etiqueta, ID) | Estado SIL | Evidência no SIL |
|---|---|---|---|---|
| 1 | App instalável (PWA) | COMPROVADO, F01 | FALTA | Não achei `manifest` em `packages/frontend/public` nem em `src/app` (busca limitada). |
| 2 | Login e-mail e Google | COMPROVADO, F02 | JÁ TEM | `modules/auth/strategies/google.strategy.ts`, `auth.controller.ts`. |
| 3 | Idiomas | COMPROVADO (3), F04 | JÁ TEM | `packages/frontend/messages/` com 7 idiomas (ar, en, es, ja, ko, pt, zh). |
| 4 | Planos com limite de grupos e recursos por faixa | COMPROVADO, F05 | PARCIAL | `Plan.maxSocialConnections`, `maxZapiSendsPerDay`, `maxMonitors` (`schema.prisma`); catálogo comercial de 4 faixas fora do seed (`docs/ZAPI_WHATSAPP_GRUPOS.md`). |
| 5 | Indicação com comissão recorrente | COMPROVADO, F08 | PARCIAL | `modules/referrals` e desconto de indicação (`docs/PAYMENTS.md`); comissão recorrente não encontrada. |
| 6 | Credencial de afiliado do próprio usuário | COMPROVADO, F09 | PARCIAL | `docs/MARKETPLACE_CREDENTIALS.md`; Shopee e Rakuten usam credencial da plataforma (`docs/business-rules/MARKETPLACES.md`, BR-MKT-002). |
| 7 | Aviso "link não convertido" | COMPROVADO, F10 | PARCIAL | `affiliate-links.service.ts` exige tag do usuário; aviso destacado na prévia não verificado. |
| 8 | Cobertura de lojas (sete) | COMPROVADO, F09 | PARCIAL | Shopee, AliExpress, Mercado Livre com dados; Amazon, Magalu, Natura, KaBuM, Casas Bahia só link (`providers/*.provider.ts`); Shein ausente do enum `Marketplace`. |
| 9 | Detectar loja pelo link | COMPROVADO, F21 | JÁ TEM | `marketplace-provider.registry.ts` (`detect`). |
| 10 | Colar link e gerar anúncio | COMPROVADO, F21 | PARCIAL | `POST /sales-posts/compose` (`composer.service.ts`) e `/compose` no front; falha (501) quando a loja não tem dados. |
| 11 | Templates com variáveis | COMPROVADO, F20 | JÁ TEM | `content/utils/render-template.ts` (conjunto fechado: nome, preço, preço original, desconto, link, cupom, validade, marketplace), `content-template-presets.ts`. |
| 12 | Bloco condicional (sem cupom some a linha) | COMPROVADO, F20 | PARCIAL | Não achei sintaxe condicional em `render-template.ts`; a copy determinística (`content/utils/deterministic-copy.ts`) monta por regras. |
| 13 | Template gerado por IA | COMPROVADO, F20 | PARCIAL | `content/ai-content.service.ts` gera variações de texto por produto e canal, com cota (`AiGeneration`); gerar **template reutilizável** não verificado. |
| 14 | Cupom na mensagem | COMPROVADO, F17 | JÁ TEM | `modules/coupons`; `activeCouponWhere` em `composer.service.ts`. |
| 15 | Imagens de fundo e arte (feed, status) | COMPROVADO, F18-F19 | FALTA | `/story-backgrounds` e `/generations` são `PendingFeature`; sem biblioteca de imagem no backend; só repassa `imageUrl` do provider (`telegram.publisher.ts`, `zapi-http.gateway.ts`). |
| 16 | Minha Loja (vitrine) | COMPROVADO, F16 | FALTA | Nada equivalente; `public-products.controller.ts` é API por chave. |
| 17 | Enviar agora | COMPROVADO, F22 | JÁ TEM | Composer `mode=publish`; `automation/queue/`. |
| 18 | Agendar e gerenciar agendamentos | COMPROVADO, F22-F23 | PARCIAL | Composer `mode=schedule`, `sales-post-sweep.service.ts`, `pending-posts-section.tsx`; sem rota para editar horário. |
| 19 | Agendar com IA (melhor horário) | COMPROVADO (alegação), F22 | FALTA | Nenhuma lógica de melhor horário. |
| 20 | Feed de promoções em alta | COMPROVADO, F24 | FALTA | Providers só recebem URL (`marketplace-provider.interface.ts`); fonte de ofertas por loja é "fora desta entrega" (`proposal.md`). |
| 21 | Piloto automático por categoria e horários | COMPROVADO, F25 | PARCIAL | `campaigns/` (intervalo, filtros, aprovação, IA, repetição BullMQ); fonte = produtos cadastrados; sem categoria nem horários fixos. |
| 22 | Anti-repetição | NÃO CONFIRMADO | PARCIAL | Composer e monitor têm; campanha não (BR-CAMP-014, `docs/business-rules/CAMPAIGNS.md`). |
| 23 | WhatsApp em grupos por QR | COMPROVADO, F12-F14 | PARCIAL | `modules/zapi` (termo, QR, limites, destino); sem lista de grupos; um grupo por conexão; **sem teste ao vivo** (`zapi-smoke.ts`); PR #564. |
| 24 | WhatsApp assistido (`wa.me`) | Não aparece | JÁ TEM | `whatsapp-assisted.publisher.ts`, BR-CHAN-014. |
| 25 | Telegram | COMPROVADO, F13 | PARCIAL | Bot API (`telegram.publisher.ts`, `modules/telegram-bot`); sem descoberta automática de grupos. |
| 26 | Discord | Não aparece | JÁ TEM | `modules/discord-bot`. |
| 27 | Vários números e grupos por plano | COMPROVADO, F12-F14 | PARCIAL | `social-connections` com teto por plano (BR-CHAN-015); a regra de 24 h não existe (nem é necessária). |
| 28 | Monitor de grupos (origem para destino) | COMPROVADO (existência), F26 | PARCIAL | `modules/offer-monitor` (webhook Omni, fila, política, disjuntor, trava por abuso, `GET /monitors/:id/dashboard`); **sem tela `/monitor`**, `tasks.md` ainda desmarcado, só 8 specs de domínio, docs `MIGRACAO_MONITOR.md` e `LGPD_MONITOR.md` ausentes. |
| 29 | Ler canais (newsletter) do WhatsApp | COMPROVADO (título), F26 | FALTA | Não coberto pelo desenho (`design.md`). |
| 30 | Escanear página de ofertas | Não aparece | PARCIAL | `application/page-scan.service.ts`, `infrastructure/http-listing.fetcher.ts` (robots, host, para no bloqueio); sem UI. |
| 31 | Extensão de navegador | COMPROVADO (existência), F27 | FALTA | Não existe. |
| 32 | Ferramentas gratuitas e páginas de cupom (aquisição) | COMPROVADO, F28 | FALTA | Há `/blog` e `/precos`; nada equivalente a ferramentas. |
| 33 | Atendimento com assistente de IA | COMPROVADO, F29 | PARCIAL | `modules/support` (chamados); sem assistente de IA. |
| 34 | Cliques e resultados por post | Não descrito | JÁ TEM | `affiliate-links/redirect.controller.ts` (`?t=` por alvo), `modules/analytics`. |
| 35 | Limites e opt-in de risco | Não descrito | JÁ TEM | `zapi/domain/send-policy.ts`, `ZapiConsent`, auditoria. |
| 36 | API pública e MCP | Não descrito | JÁ TEM | `docs/PUBLIC_API.md`, `packages/mcp`. |
| 37 | Documentação coerente | — | PARCIAL | BR-SEC-001 ainda diz "sem scraping e sem sessão pessoal"; `docs/ZAPI_WHATSAPP_GRUPOS.md` ainda diz que ler grupo é proibido (tarefa 4.1 aberta). |

---

## 15. Oportunidades de diferenciação

| Oportunidade | Por que diferencia | Base no SIL |
|---|---|---|
| **Horário pelo dado próprio** (cliques do redirecionador) em vez de "IA de engajamento" opaca | Explicável e verificável; o concorrente não mostra como mede (NÃO CONFIRMADO). | `affiliate-links/redirect.controller.ts`, `analytics` |
| **Comissão do usuário garantida e visível** | Resolve BR-MKT-002 e vira argumento de confiança; o concorrente pede credencial do usuário. | `MarketplaceTag`, `docs/MARKETPLACE_CREDENTIALS.md` |
| **Descoberta de ofertas por API oficial**, sem baixar página de produto | Menos bloqueio, menos risco com termos, sem CAPTCHA. | `OfferSourcePort` desenhado em `design.md` |
| **Painel de "por que foi segurado"** e limites visíveis | Transparência anti-banimento; reusa `ThrottleReason`. | `offer-monitor` dashboard, `send-policy.ts` |
| **Telegram por bot** com destino registrado automaticamente | Permissão mínima para o cliente, sem guardar conta pessoal. | `telegram-bot`, `telegram.publisher.ts` |
| **WhatsApp assistido** como opção sem risco de ban | Caminho que não arrisca o número. | `whatsapp-assisted.publisher.ts` |
| **Texto sem alucinação** (copy por regras) e preço só do provider | Menos erro de preço; pode ser vendido como qualidade. | `COPY_DETERMINISTICA.md`, DTO de compose |
| **LGPD de ponta a ponta** no monitor (só URL e hash, retenção curta) | O concorrente não mostra tratamento (política sem corpo). | `design.md` seção Segurança e LGPD |
| **API pública, MCP e 7 idiomas** | Integrações e alcance maiores. | `packages/mcp`, `messages/` |
| **Discord e várias redes** | Mais destinos do que "só WhatsApp e Telegram". | `discord-bot`, publishers |

---

## 16. Roadmap por etapas (curto e priorizado)

O fluxo **link até a publicação** vem primeiro. Cada etapa só depende das anteriores.

| Etapa | Entrega | Por quê | Reuso |
|---|---|---|---|
| **0. Decisões e spikes (dono)** | (a) Decidir BR-MKT-002: credencial de Shopee por usuário ou desligar. (b) Teste ao vivo do Omni: enviar a grupo e receber `MESSAGE_RECEIVED` de grupo. (c) Preços e tetos de plano. | Desbloqueia tudo; hoje há três perguntas abertas. | `zapi-smoke.ts`, `proposal.md` |
| **1. Link até a publicação, ponta a ponta** | Tela única "gerar promoção": colar link, prévia com **aviso destacado de link não convertido**, escolher grupos e enviar agora ou agendar; credencial por usuário para Shopee e AliExpress; dados de produto para **Amazon (Creators API)** e **Awin (feeds oficiais)**; layout sem preço quando o provider não retorna (preço nunca vem do cliente). | É o núcleo do concorrente e hoje só 3 lojas fecham o fluxo. | `composer`, `marketplace`, `content` |
| **2. Destinos sem digitar ID** | Telegram: registrar destino ao adicionar o bot (`my_chat_member`); WhatsApp: lista de grupos se o Omni ou a Z-API clássica permitir; vários grupos por post e estado por destino. | O concorrente mostra a lista de grupos. | `ZapiGateway` (adaptador), `telegram-bot` |
| **3. Piloto automático v1** | Regra com categorias, horários fixos do dia, janela e destinos; fonte de ofertas pela **API oficial de cada loja** (adaptadores de `OfferSourcePort`); anti-repetição por hash; distribuição respeitando o teto do canal. | Fecha a maior distância funcional (feed e busca por categoria). | `offer-monitor` (fila, política, dedupe), `campaigns` |
| **4. Monitor utilizável** | Tela `/monitor` (assistente e painel), `MIGRACAO_MONITOR.md`, `LGPD_MONITOR.md`, revisão de advogado, atualizar BR-SEC-001 e BR-MKT-001, testes de application e infrastructure. | Backend já existe; falta o que o torna vendável e seguro. | `offer-monitor`, `tasks.md` itens 3 e 4 |
| **5. Artes e conteúdo** | Compositor de imagem (fundo, produto, texto), formatos de status e feed, template reutilizável por IA, bloco condicional, cupom na arte. | Maior lacuna visual; custo de IA só se fizer sentido. | `content`, `coupons` |
| **6. Diferenciais e aquisição** | Melhor horário por dados de clique; PWA; vitrine; extensão; ferramentas gratuitas e páginas de cupom. | Reforçam o que já é diferente e abrem aquisição. | `analytics`, `blog` |

Fora de escopo, mantido: copiar texto, marca, imagens ou preços do concorrente; login em loja; burla de CAPTCHA ou de bloqueio; envio em massa
não solicitado.
