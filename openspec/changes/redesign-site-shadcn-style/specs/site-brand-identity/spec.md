## ADDED Requirements

### Requirement: Logo vem de um único ponto de uso
Toda exibição da marca (cabeçalho, rodapé, autenticação, barras laterais, diagramas e páginas de erro) SHALL usar a
mesma logo, de modo que trocar o arquivo da logo atualize o site inteiro sem editar telas individuais.

#### Scenario: Troca da logo
- **WHEN** o arquivo da logo é substituído pelo novo
- **THEN** cabeçalho, rodapé, telas de login e cadastro e barras laterais exibem a nova logo e nenhuma tela exibe a antiga

#### Scenario: Logo antiga não é mais referenciada
- **WHEN** o código do frontend é pesquisado pelos arquivos e componentes da logo anterior
- **THEN** não há nenhuma referência a eles

### Requirement: Logo legível nos dois temas e em tamanhos pequenos
A logo SHALL ser exibida com contraste mínimo de 3:1 contra o fundo nos temas claro e escuro, em versão compacta
(somente símbolo) abaixo de 24 px de altura e em versão horizontal nos demais tamanhos.

#### Scenario: Tema escuro
- **WHEN** o site é exibido em tema escuro
- **THEN** a logo usa a variante para fundo escuro e é distinguível do fundo

#### Scenario: Barra lateral recolhida
- **WHEN** a barra lateral está recolhida
- **THEN** só o símbolo da logo é exibido, sem cortar nem distorcer a imagem

### Requirement: Logo tem nome acessível único
A logo que funciona como link para a página inicial SHALL ter nome acessível com o nome da marca, e a logo
puramente decorativa ao lado do nome em texto SHALL ser ignorada por leitores de tela, para o nome não ser lido duas
vezes.

#### Scenario: Link da logo no cabeçalho
- **WHEN** um leitor de tela percorre o cabeçalho
- **THEN** encontra um único link para a página inicial com o nome da marca

### Requirement: Favicon e metadados usam a nova marca
O site SHALL expor favicon e ícone de aplicativo derivados da nova logo e título e descrição de página que usam o nome
da marca vigente, em todas as páginas.

#### Scenario: Aba do navegador
- **WHEN** qualquer página do site é aberta
- **THEN** a aba mostra o favicon da nova logo e um título com o nome da marca

#### Scenario: Pedido do favicon sem ícone configurado
- **WHEN** o navegador solicita o favicon
- **THEN** recebe a imagem da nova logo e não um erro 404

### Requirement: Arquivo da logo é conferido antes do uso
A logo enviada SHALL ser aceita apenas em formato de imagem estática (SVG sem scripts ou PNG), com tamanho de até
200 KB, e as variantes claro e escuro SHALL existir antes de a troca ser concluída.

#### Scenario: SVG com script
- **WHEN** o arquivo SVG da logo contém `<script>` ou atributos de evento
- **THEN** o arquivo é rejeitado e a logo anterior permanece até haver um arquivo válido

#### Scenario: Falta variante
- **WHEN** só existe a versão para fundo claro
- **THEN** a troca não é concluída e a pendência é registrada
