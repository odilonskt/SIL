## ADDED Requirements

### Requirement: Bloco problema/solução verdadeiro
A landing SHALL exibir um bloco que contrasta o trabalho manual de divulgar (gerar link, escrever texto, postar em cada canal) com o fluxo automatizado do produto, sem números, percentuais, prazos de resultado nem depoimentos que não venham de dados reais do produto.

#### Scenario: Sem métricas inventadas
- **WHEN** o teste de texto da landing percorre o bloco nos 7 idiomas
- **THEN** o bloco não contém dígito seguido de "%" nem de "h"/"horas", e nenhuma das frases do concorrente listadas em `design.md`

#### Scenario: Chaves em todos os idiomas
- **WHEN** `yarn --cwd packages/frontend test messages` roda
- **THEN** as chaves do bloco existem em pt, en, es, ja, ko, zh e ar

### Requirement: FAQ acessível com 10 perguntas
O FAQ SHALL ter 10 perguntas em acordeão acessível: serve para iniciantes, precisa ser afiliado, custo e plano gratuito, tempo para primeiros resultados (sem prometer prazo), configuração, Telegram e WhatsApp (com o limite oficial de grupos), marcas suportadas, modo automático por plano, e dados/API/suporte/integração (as 6 atuais incorporadas sem perda de informação). Respostas SHALL ser verdadeiras para o produto; valores de preço e limite SHALL ser omitidos ou lidos de `GET /payments/plans`.

#### Scenario: Teclado e ARIA
- **WHEN** o usuário foca um gatilho do FAQ e pressiona Enter ou Espaço
- **THEN** o painel abre e o gatilho tem `aria-expanded="true"`; Home/End movem o foco entre gatilhos

#### Scenario: Contagem e ausência de preço digitado
- **WHEN** o teste renderiza o FAQ em pt
- **THEN** existem 10 itens e nenhuma resposta contém "R$" digitado

#### Scenario: WhatsApp sem promessa falsa
- **WHEN** a resposta de WhatsApp é lida
- **THEN** ela não promete publicar em grupos nem monitorar grupos
