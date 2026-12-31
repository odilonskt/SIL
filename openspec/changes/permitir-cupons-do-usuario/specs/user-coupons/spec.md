## ADDED Requirements

### Requirement: Usuário gerencia os próprios cupons
O sistema SHALL permitir que o usuário autenticado crie, edite, pause e apague cupons próprios, com as mesmas
validações de valor, datas e endereço do cupom do catálogo, código limitado a letras, números, `_` e `-` (até 40) e
teto de cupons ativos.

#### Scenario: Cadastro válido
- **WHEN** a pessoa informa loja, código, título, tipo, endereço da oferta e validade
- **THEN** o cupom aparece na lista dela marcado como "Meu cupom"

#### Scenario: Código com endereço
- **WHEN** o código enviado é `bit.ly/x`
- **THEN** a resposta é 400

#### Scenario: Endereço de outra loja
- **WHEN** um cupom Amazon aponta para outro domínio
- **THEN** a resposta é 400

#### Scenario: Teto atingido
- **WHEN** a pessoa já tem o máximo de cupons ativos e cria outro
- **THEN** a resposta é o bloqueio do plano e nada é criado

### Requirement: Cupom próprio é privado
Listagem, geração de link, composer, campanha e rotas de admin SHALL NOT ler nem alterar o cupom privado de outra conta.

#### Scenario: Outro usuário
- **WHEN** B lista cupons, chama `share`, `PATCH` ou usa no composer o id de um cupom de A
- **THEN** o cupom não aparece na lista e as demais chamadas respondem 404

#### Scenario: Admin
- **WHEN** um ADMIN lista ou edita em `/admin/coupons`
- **THEN** só há cupons do catálogo

### Requirement: Oferta de produto com cupom
O composer SHALL permitir escolher um cupom válido da mesma loja do produto, próprio ou do catálogo, incluir código e
validade no texto sem calcular preço com desconto, e revalidar no horário de envio.

#### Scenario: Mesmo cupom em dois produtos
- **WHEN** a pessoa monta duas ofertas de produtos diferentes com o mesmo cupom
- **THEN** as duas saem com o código

#### Scenario: Modelo sem variável de cupom
- **WHEN** o modelo escolhido não tem `{cupom}`
- **THEN** o texto final traz a linha do cupom e a validade, além do aviso de link de afiliado

#### Scenario: Venceu antes de aprovar
- **WHEN** o rascunho é aprovado depois do fim da validade do cupom escolhido
- **THEN** a resposta é 409 e nada é enviado

#### Scenario: Loja diferente
- **WHEN** o cupom é de outra loja que a do produto
- **THEN** a resposta é 400

### Requirement: Caminho do cupom até o post
A tela de cupons SHALL oferecer "Divulgar com um produto", que abre o composer com o cupom já escolhido, e SHALL ter
estados de carregando, vazio (com "Adicionar meu cupom"), erro e bloqueio, em 7 idiomas, avisando que o SIL não confere
o código na loja. `/coupons` SHALL redirecionar para a tela de cupons.

#### Scenario: Do cupom ao post
- **WHEN** a pessoa escolhe "Divulgar com um produto" num cupom
- **THEN** o composer abre com esse cupom selecionado e o foco no campo do produto

#### Scenario: Endereço antigo
- **WHEN** alguém abre `/coupons`
- **THEN** chega em `/dashboard/coupons`, sem a tela "Ainda não disponível"

### Requirement: Importação só por API oficial
O sistema SHALL importar cupons apenas por API oficial confirmada na documentação (hoje, Awin), com a credencial do
próprio usuário, como cupons privados, sem duplicar e sem expor o token em resposta ou log.

#### Scenario: Importar duas vezes
- **WHEN** a pessoa importa de novo os mesmos vouchers
- **THEN** não há cupom repetido

#### Scenario: Sem credencial ou falha da Awin
- **WHEN** não há credencial Awin ou a API responde erro
- **THEN** a tela explica o que configurar ou oferece tentar de novo, e o cadastro manual continua disponível
