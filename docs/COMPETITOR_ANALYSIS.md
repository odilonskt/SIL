# Análise de concorrentes

Concorrentes de automação de afiliados no Brasil, vistos pelas páginas públicas deles. Data da coleta: 2026-10-28.

> **Como ler:** tudo vem do que cada produto diz de si (páginas de venda, central de ajuda e termos de uso), sem
> verificação independente. Onde a página não diz algo, está escrito "não informado"; o que é dedução nossa vem marcado
> como **inferência**. Números de adoção não são evidência (várias páginas mostram `0` ou `+0 mil`). Coleta só de
> páginas públicas, sem criar conta, sem pagar e sem usar o produto. Os links que recebemos traziam parâmetros de
> anúncio (`gclid`, `gad_*`, `utm_*`): foram removidos antes de abrir, para não gerar clique pago.

## Fontes e o que deu para ler

| Produto | O que foi lido |
|---|---|
| Ripply | página de venda; central de ajuda (índice e 9 artigos: WhatsApp, Robô Espelho, origem das ofertas, envio automático, Shopee, Mercado Livre); Termos de Serviço |
| Shozap | página de venda (preços não carregaram); sem link para documentação, termos nem ajuda |
| DivulgaLinks | página de venda, FAQ e Termos de Uso |
| Afiliado Inteligente | página de venda e Termos e Privacidade; sem FAQ |
| Ripply (planos) | página de planos com a conta de teste logada (HTML colado pelo dono) |
| Kasso | painel com a conta gratuita logada (HTML colado pelo dono); a página pública só trazia o título |
| InstaNinja | só a introdução de um artigo do blog |
| SendPulse | plataforma genérica, usada só como referência de modelo de automação |

## Os quatro diretos, de relance

| | Ripply | Shozap | DivulgaLinks | Afiliado Inteligente |
|---|---|---|---|---|
| Preço/mês | R$59,90, R$129,90, R$217,90 | não carregou | R$69,90, R$129,90, R$169,90 | não informado |
| Teste | 7 dias | não informado | 7 ou 14 dias (a página se contradiz) | 7 dias por R$1 |
| Canais | WhatsApp, Telegram, X, Instagram, Threads, Facebook, TikTok | WhatsApp, Telegram, Instagram, Facebook | WhatsApp, Instagram, Telegram | WhatsApp, Telegram |
| Destaques | caça ofertas, não repete produto, cupons, Robô Espelho, bio e catálogo com pixels, notas fiscais | IA, link na bio, landing pages, API e webhooks, redirecionador de grupos | site de ofertas, arte automática | site de ofertas, painel |

**Mínimo do mercado:** gerar link de afiliado, agendar, postar no WhatsApp e no Telegram, rodar na nuvem 24h, painel de
cliques, cancelar sem fidelidade.

## Como o produto deles funciona (Ripply, o mais documentado)

**Conexão do WhatsApp.** O usuário vincula um número pelo próprio WhatsApp, em Dispositivos conectados, por QR Code ou
por código de 8 caracteres. Depois "sincroniza grupos" e liga a automação grupo a grupo. O número precisa ser
**administrador** dos grupos de destino, e a ajuda manda usar **um número só para o robô**, não o pessoal. A conexão
"cai algumas vezes por dia e volta sozinha". Se o número for bloqueado pelo WhatsApp, a ajuda diz que "a reconexão
não funciona até o desbloqueio". **Inferência:** é o mecanismo de dispositivo vinculado do WhatsApp Web, ou seja, um
cliente não oficial; a API oficial (Business Platform) não usa pareamento por QR.

**Envio automático.** A cada envio o sistema (1) sorteia uma das categorias configuradas para o destino, (2) procura
ofertas "direto nas lojas conectadas" com os filtros (palavra-chave, preço e desconto mínimos), (3) confere o preço,
(4) troca o link pelo do afiliado, (5) acrescenta cupom quando existe, (6) monta a mensagem no estilo da conta ou do
destino, com foto, preço e link. Regras: produto já enviado nas últimas 24 horas é pulado em qualquer grupo; remover um
item da fila o suprime por 48 horas; o intervalo é um **mínimo** entre ofertas. Cada destino tem três blocos de
configuração: "O que envia", "Quando" (janela e intervalo) e "Como publica". Há fila "Próximos envios", com cancelar, e
"Disparar agora" para teste. "Não tem limite de ofertas por dia em nenhum plano."

**Robô Espelho.** Um número conectado ("monitorador") escuta grupos-fonte de que participa (não precisa ser admin) e
canais que segue; ao ver uma oferta, troca o link pelo do usuário e a reenvia aos grupos de destino. Quatro modos: na
hora, em lote, no máximo 1 por intervalo (descarta o resto "de propósito") e em sequência (espera de 5 a 15 minutos,
expira em 1 hora). Opção "Clonar igual" (só troca o link) ou "Melhorar com IA" (reescreve no estilo do usuário). Sem
bloqueio de repetição, o mesmo produto pode ir duas vezes; com ele, há uma trava de 6 horas. A ajuda diz: "O Robô
Espelho copia tudo o que a fonte posta."

**Marketplaces.** Duas famílias de conexão:

- **API oficial de afiliado (Shopee):** o usuário cria um aplicativo no painel de afiliados e cola `App ID` e senha. A
  API serve para buscar ofertas por categoria, gerar o link, trazer cupons e gerar relatório de comissão e notas fiscais.
- **Sessão do navegador (Mercado Livre):** "O Ripply usa a mesma sessão que você abriu ao entrar no Mercado Livre",
  capturada por uma extensão do Chrome. Cai quando o usuário sai da conta, limpa cookies, troca a senha ou passa por
  verificação de segurança; a ajuda recomenda um perfil do Chrome só para isso. Quando cai, o produto avisa por WhatsApp
  e as ofertas do Mercado Livre param. A Shozap descreve o mesmo para Mercado Livre, Amazon e Shein. **Inferência:** não
  usam API oficial para gerar link nessas lojas; não foi verificado se ela existe (é o que a #107 e a #183 investigam).

**Dados guardados** (Termos da Ripply): sessão de algumas lojas e certificado digital A1 com senha, para emitir nota
fiscal, ambos cifrados; números de membros e mensagens de grupos monitorados e comentários do Instagram e do Facebook,
tratados com o usuário como controlador e a Ripply como operadora (LGPD).

**Outras peças:** página de bio com links de grupo que mostram vagas, catálogo público com domínio próprio e **pixels**,
vídeos prontos da Shopee, bot de WhatsApp para enviar a partir de um link, e relatório de cliques, comissões e
crescimento de grupos.

## Por dentro dos produtos (contas de teste do dono)

Fonte: HTML das telas logadas, colado pelo dono. Nome e e-mail da conta não entram aqui.

### Ripply: planos e limites

| | Starter | Scale | Pro |
|---|---|---|---|
| Preço/mês | R$59,90 | R$129,90 | R$217,90 |
| Anual (−20%) | R$575,04 (12x de R$47,92) | R$1.247,04 (12x de R$103,92) | R$2.091,84 (12x de R$174,32) |
| WhatsApps | 1 | 3 | 10 |
| Grupos de envio + monitorados | 5 + 2 | 10 + 5 | 50 + 20 |
| Robô Espelho | 20 ofertas/dia | 100/dia | ilimitado (uso justo) |
| Instagram e Facebook | 1 + 1 | 3 + 3 | 5 + 5 |
| Stories + posts/Reels por dia | 15 + 5 | 25 + 10 | 40 + 25 |
| Vídeos virais/mês | 50 | 100 | 250, sem marca d'água |
| TikTok | não | manual | automático |
| Rastreio de cliques | não | sim, com domínio próprio | por oferta |
| NFS-e das comissões Shopee | até 100/mês | até 500/mês | até 3.000/mês |

- **Teste:** 7 dias, no cartão ou no Pix Automático; a primeira cobrança só vem depois do teste.
- **"Ilimitado" com letra miúda:** o envio automático é "ilimitado em qualquer plano", mas a nota diz "sob política de
  uso justo: sem teto diário fixo, respeitando os limites de segurança do WhatsApp e da plataforma".
- **O que eles medem:** conexões, grupos e fontes monitoradas, não mensagens.
- **FAQ:** uma das perguntas é "Quais são os limites de conexão da API Oficial?" (resposta recolhida, não lida). Pode
  indicar que já oferecem algum caminho oficial; **não verificado**.
- **Instrumentação da página:** banner com "Aceitar tudo" e "Rejeitar não essenciais" e "Preferências de cookies" no
  rodapé. O código da página inclui GA4, TikTok Pixel, SDK do Facebook e Cloudflare Web Analytics. Pelo HTML não dá para
  saber se carregam antes do aceite.

### Kasso: painel (conta gratuita, "6d restantes")

- **Menu, 23 itens:** Dashboard, Buscar Ofertas, Central de Cupons, Envio Automático, Espelhamento, Preferências, Fila
  de Envio, Mensagens Enviadas, Agendar em Massa, Mensagem Personalizada, Templates, Story Templates, Chamadas (CTAs),
  Baixar Vídeo, Anti-Invasor, Gestor de Membros, Vitrine do Afiliado, Relatórios de Vendas, WhatsApp, Credenciais,
  Planos, Indicações, Configurações.
- **Início:** quatro cartões (WhatsApp, disparos hoje, grupos ativos, lojas ativas) e um passo a passo de 3 etapas com
  barra de progresso: conectar o WhatsApp (QR Code, "com proteção anti-ban"), vincular grupos ou canais do Telegram,
  cadastrar credenciais (Shopee, Mercado Livre, Magalu, Shein) **ou** gerar um template para enviar links já convertidos.
- **Conta gratuita:** "Disparos hoje 0 / 99999", ou seja, sem teto na prática.
- **Atalho global:** botão flutuante "Gerar Template Rápido" em todas as páginas e no cabeçalho.
- **Envio:** a "Fila de Envio" é descrita como "esteira de disparos humanizada com proteção anti-ban e intervalos
  inteligentes". Há agendar em massa (colar uma lista de links) e uma central de cupons com artes prontas.
- **Relatórios:** selo "API Oficial Shopee & ML" no painel de vendas.
- **Rastreio:** "O Kasso insere automaticamente tags de rastreamento nos seus links para você saber qual grupo gerou
  cada venda" (SubID por grupo).
- **"Sugestões de otimização":** números sem fonte ("3x mais engajamento à noite", "banners de cupom aumentam os
  cliques em 45%").
- **Gestão de grupo:** Anti-Invasor (lista de bloqueio) e Gestor de Membros.
- **Suporte:** 9 videoaulas e botão de suporte flutuante.

## O que as telas logadas mudam na nossa análise

- **Composer sempre à mão.** A Kasso põe o "Gerar Template Rápido" em toda página. Reforça a #174 e a #175: o
  compositor rápido deve ser um atalho global, não uma tela escondida.
- **Início guiado de 3 etapas, com um modo sem credencial** (colar link já convertido). É o caminho mais curto até o
  primeiro envio; combina com a #201.
- **Cuidado com uma conclusão anterior.** Eu tinha deduzido que o Mercado Livre não teria API oficial, porque a Ripply
  usa a sessão do navegador. A Kasso exibe "API Oficial Shopee & ML" nos relatórios. Pode ser só para relatório e pode
  ser exagero de marketing; **não concluir nada antes de a #107 e a #183 verificarem na documentação oficial**.
- **Atribuição por grupo (SubID)** é o que eles vendem. Alinha com a #106 e a #231 (Awin); verificar se a Shopee aceita
  sub IDs no link gerado pela API.
- **Planos medidos por conexões, grupos e fontes.** Para nós, a unidade natural é canal, workflow ativo (#131) e posts.
- **Insights sem fonte.** Mostrar só o que vem dos dados do próprio usuário (#198) é diferença honesta.
- **Fora do nosso escopo:** Anti-Invasor e Gestor de Membros dependem de ler e administrar grupos de WhatsApp, o que a
  API oficial não permite. "Baixar Vídeo" levanta a dúvida de direitos autorais (**inferência**, só vi o rótulo do menu).
- **Banner de cookies:** a Ripply tem "Aceitar tudo" e "Rejeitar não essenciais" com a mesma ênfase e "Preferências de
  cookies" no rodapé. Serve de referência para a #228.
- **NFS-e das comissões** tem limite que cresce por plano (100, 500, 3.000 por mês): há demanda suficiente para vender
  como diferencial. Decisão do dono, com revisão de segurança.

## Quem fica com o risco: os termos de uso

| | Ripply | Afiliado Inteligente | DivulgaLinks |
|---|---|---|---|
| Ban do WhatsApp | "pode limitar, suspender ou banir contas e números, especialmente por envio em massa ou mensagens que pareçam spam. Esse risco faz parte do uso de automação, e você o assume ao conectar a conta." | "Não nos responsabilizamos por banimentos, restrições, suspensões ou bloqueios de contas do WhatsApp" | sem cláusula sobre WhatsApp; só diz não controlar decisões de terceiros |
| Reembolso | nenhum após a primeira cobrança; restrição de plataforma não dá reembolso | sem reembolso proporcional | cancelar não devolve o já pago |
| Spam | proíbe; usuário deve ter base legal | proíbe | proíbe |
| Limite de responsabilidade | valor pago nos 12 meses anteriores | exclui banimentos e mudanças de API | não garante comissões |

Leitura: o ban de WhatsApp é um risco conhecido e **repassado ao cliente** em contrato.

## Fragilidades deles (a nossa brecha)

- **Dependência de conexão não oficial:** WhatsApp por dispositivo vinculado e Mercado Livre por sessão capturada. Cai
  por motivos que o cliente não controla, e o ban não tem reembolso.
- **Copiar ofertas de terceiros:** Robô Espelho (Ripply), "Monitorado" (Shozap) e monitor de grupos (DivulgaLinks).
  É coleta que este projeto proíbe.
- **Métricas de fachada:** "+0 mil" e "0+ afiliados" nas próprias páginas; teste de 7 e 14 dias na mesma página.
- **Conversão** aparece como promessa, sem dizer de onde vem o dado (a Ripply cita o relatório da Shopee, que é fonte
  oficial; os outros não dizem).

## Onde estamos

- Preços do seed (podem diferir de produção): Grátis R$0, Iniciante R$19,90, Profissional R$49,90, Agência R$129,90,
  Enterprise R$299. Eles começam em R$59,90 e nenhum mostra plano grátis.
- 7 idiomas e só APIs oficiais.
- O backlog já cobre parte do que eles vendem: composer (#174, #175), lote de 30 links (#200), Telegram vira rascunho
  (#201), cartão de oferta (#177), descoberta por API oficial (#189), desconto verificado (#184), cupons (#182),
  horário ideal (#198), indicação (#178), conversão real pela Awin (#107, #232), regras de repetição (#125).

**Tensão central:** o afiliado brasileiro vive em grupos de WhatsApp, e a API oficial não posta em grupos. A resposta é o
modo assistido da #176 (mensagem pronta e `wa.me`). Se ele for fraco, perdemos quem só quer "WhatsApp ilimitado".
O Mercado Livre e a Amazon são o segundo ponto: sem API oficial para gerar link, não vamos igualar a Ripply nelas.

## O que aproveitar do jeito deles (compatível com API oficial)

- **Configuração por destino em três blocos** ("o que envia", "quando", "como publica") e **marca por destino**.
- **Fila visível** ("próximos envios") com cancelar e "disparar agora", e supressão de 48 h ao remover um item.
- **Regra de repetição clara:** 24 h em qualquer grupo.
- **Modos de envio com limite de ritmo** (lote, no máximo 1 por intervalo, em sequência), úteis também para respeitar os
  limites de cada API.
- **Aviso quando a conexão cai**, por outro canal (#129).
- **Página de bio com links de grupo que mostram vagas**, e **catálogo público com domínio próprio**.
- **Relatório de comissão por loja** a partir do relatório oficial (Shopee, Awin).
- **Notas fiscais de comissão:** a Ripply guarda o certificado A1 do usuário para emitir. É útil para o afiliado
  brasileiro, mas guarda credencial fiscal sensível; só com decisão do dono e revisão de segurança.

## Recomendações

1. Vender a conformidade como produto ("sem risco de banir seu número"), com a diferença visível no contrato: eles
   transferem o risco ao cliente, nós não precisamos. E mostrar números reais (a #130 corrige os da nossa landing).
2. Fechar bem a #176: pesa mais que qualquer outro item na decisão de compra.
3. Conversão e comissão de verdade (#232): é onde eles prometem e nós temos fonte oficial.
4. Manter o plano Grátis e avaliar teste do plano pago (o padrão deles é 7 dias).
5. Priorizar as já abertas: #174, #200, #189, #184, #125.
6. Investigar de verdade se Mercado Livre e Amazon têm API oficial de afiliado antes de prometer essas lojas (#107, #183).

**Lacunas sem issue** (busca só por título, em 2026-10-28):

- Webhooks de saída e API para o usuário (a Shozap vende mais de 50 eventos assinados com HMAC).
- Link na bio e vitrine pública do afiliado, com links de grupo que mostram vagas.
- Fila de envios com cancelar, "disparar agora" e supressão de repetição, vista pelo usuário.

**Não copiar:** login por QR Code ou código de pareamento, número dedicado "para o robô", sessão capturada por extensão,
rotação de instâncias contra banimento, Robô Espelho, números de fachada.

## Não verificado

Preços da Shozap e da Kasso; método de conexão do WhatsApp, Telegram e Instagram na Shozap, DivulgaLinks e Afiliado
Inteligente; limites reais dos planos (a Ripply não os publica nos artigos lidos); adoção real; o que é o "Guard" da
Ripply; os artigos da Ripply que não li (múltiplos números, limite de grupos, bio, catálogo, pixels, notas fiscais);
as Políticas de Privacidade; se existe API oficial de afiliado no Mercado Livre e na Amazon (a Kasso afirma "API
Oficial Shopee & ML" nos relatórios); o que responde o FAQ da Ripply sobre "limites de conexão da API Oficial"; preços
dos planos da Kasso; se os scripts de GA4 e pixels da Ripply carregam antes do aceite de cookies.
