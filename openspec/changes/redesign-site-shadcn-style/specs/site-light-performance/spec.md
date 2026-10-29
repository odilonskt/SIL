## ADDED Requirements

### Requirement: Linha de base medida antes de mudar
Antes de qualquer alteração visual, a change SHALL registrar em `openspec/changes/redesign-site-shadcn-style/baseline-perf.md`
a medição de `/` e de `/dashboard` com build de produção (`next build` e `next start`): JavaScript da primeira carga
por rota, as cinco maiores contribuições de JavaScript do cliente e, para a Landing em mobile, LCP, CLS e TBT, com o
comando usado para reproduzir. Se a medição da #141 já existir, SHALL ser reaproveitada em vez de repetida.

#### Scenario: Linha de base registrada
- **WHEN** o grupo 1 de `tasks.md` termina
- **THEN** `baseline-perf.md` existe com valores numéricos para `/` e `/dashboard`, o comando de reprodução e a versão do Next medida

#### Scenario: Ferramenta indisponível
- **WHEN** `next analyze` não roda no ambiente
- **THEN** o arquivo registra o motivo e usa a tabela de rotas do `next build` como medida, e a tarefa de orçamento usa o mesmo método antes e depois

### Requirement: Orçamento de JavaScript da primeira carga
O JavaScript da primeira carga (gzip) da Landing SHALL ficar pelo menos 15% abaixo da linha de base e o do `/dashboard`
SHALL NOT ficar acima dela, medidos com o mesmo método e a mesma versão de dependências; nenhuma dependência SHALL ser
adicionada.

#### Scenario: Landing mais leve
- **WHEN** a medição depois da fase 1 é comparada com `baseline-perf.md`
- **THEN** o JavaScript da primeira carga de `/` é pelo menos 15% menor, e o resultado e o cálculo estão em `final-audit.md`

#### Scenario: Dashboard não engorda
- **WHEN** a mesma comparação é feita para `/dashboard`
- **THEN** o JavaScript da primeira carga não é maior que o da linha de base

### Requirement: Core Web Vitals da Landing em mobile
A Landing SHALL atingir LCP abaixo de 2,5 s, CLS abaixo de 0,1 e TBT abaixo de 200 ms no Lighthouse de laboratório
(mobile, build de produção), e o `h1` e a descrição do herói SHALL estar presentes e visíveis no HTML devolvido pelo
servidor, sem `opacity: 0`, `visibility: hidden` nem `filter: blur` inline.

#### Scenario: Título visível no HTML inicial
- **WHEN** `curl -s http://localhost:3000/` é inspecionado no elemento `h1` do herói e em seus ancestrais
- **THEN** o texto do título aparece e nenhum ancestral tem `opacity:0` nem `blur` no `style`

#### Scenario: Valores medidos
- **WHEN** o Lighthouse mobile roda três vezes em `/` e a mediana é registrada
- **THEN** LCP, CLS e TBT medianos atendem os limites, ou `final-audit.md` registra o valor obtido e o motivo de não atender

### Requirement: Efeitos e blocos pesados fora da primeira carga
Seções da Landing SHALL continuar Server Components, e só ilhas de interação ou de efeito SHALL ser Client Components
(`"use client"`). Efeito Magic UI abaixo da primeira dobra e biblioteca de gráfico (`recharts`) SHALL ser carregados
fora do JavaScript inicial (importação dinâmica ou CSS puro), com o espaço reservado na mesma altura do conteúdo final.

#### Scenario: Primeira dobra sem biblioteca de animação
- **WHEN** a análise de bundle (`next analyze`) é lida para a rota `/`
- **THEN** os módulos de `motion` não fazem parte do JavaScript da primeira carga, ou a exceção está justificada e medida em `final-audit.md`

#### Scenario: Gráfico adiado sem salto de layout
- **WHEN** `/dashboard` carrega e o bloco com `recharts` aparece depois
- **THEN** o espaço do bloco já estava reservado (esqueleto de altura fixa) e o CLS da página é menor que 0,1

### Requirement: Uma só fonte web
O site SHALL carregar no máximo uma família de fonte web, auto-hospedada por `next/font`, sem requisição a
`fonts.googleapis.com` em tempo de execução, mantendo fonte de sistema como alternativa.

#### Scenario: Requisições de fonte
- **WHEN** a aba Network lista as requisições de `/` com cache vazio
- **THEN** há no máximo uma família de fonte (arquivos do mesmo domínio) e nenhuma requisição a `fonts.googleapis.com` ou `fonts.gstatic.com`

### Requirement: Medição depois e comparação
Ao fim da fase 1 (Landing e visão geral) e ao fim da change, a medição SHALL ser repetida com o mesmo método e comparada
com a linha de base em `final-audit.md`, junto com a contagem das regras de minimalismo (seções, blocos, correspondências
proibidas, importações de `magicui/`).

#### Scenario: Comparação antes e depois
- **WHEN** a fase 1 é encerrada
- **THEN** `final-audit.md` tem uma tabela antes/depois com KB de JavaScript, LCP, CLS, TBT, número de seções, número de blocos e número de correspondências proibidas para `/` e `/dashboard`
