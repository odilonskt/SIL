## ADDED Requirements

### Requirement: Produto indisponível não é publicado
Quando o post tem `affiliateLinkId` e o provider do marketplace informa `availability` indicando indisponibilidade, o
`dispatch` SHALL marcar o alvo como `FAILED` com a mensagem fixa "Produto indisponível no marketplace" e SHALL NOT
chamar o publisher do canal.

#### Scenario: Produto esgotado
- **WHEN** o provider devolve `availability` de produto esgotado para o link do post
- **THEN** o alvo termina `FAILED` com essa mensagem e o publisher não é chamado

### Requirement: Preço desatualizado não sai com o valor antigo
Quando o provider informa `price` e ele difere do preço registrado no post além da tolerância configurada, o
`dispatch` SHALL NOT publicar o texto com o preço antigo.

#### Scenario: Preço subiu além da tolerância
- **WHEN** o preço atual é maior que o do post além da tolerância
- **THEN** o alvo não é publicado com o texto antigo e o log registra o motivo

### Requirement: A conferência falha aberta
Se o provider não devolve preço nem disponibilidade, ou a consulta falha (rede, 429, timeout), o `dispatch` SHALL
publicar como hoje e SHALL registrar "não conferido" no log do bot. Erro de terceiro SHALL NOT ser gravado (mensagens
fixas, BR-PUB-007).

#### Scenario: Consulta com 429
- **WHEN** o provider responde 429
- **THEN** o post é publicado e o log mostra "não conferido"

### Requirement: Cupom vencido não sai no texto
No envio, o `dispatch` SHALL revalidar o cupom do link com `coupon-validity.ts` no horário do envio. Cupom vencido,
pausado ou futuro SHALL NOT aparecer no texto publicado, qualquer que seja a origem do post (campanha, compositor ou
rascunho aprovado depois do vencimento).

#### Scenario: Rascunho aprovado depois do vencimento
- **WHEN** um rascunho com cupom é aprovado depois de `expiresAt` do cupom
- **THEN** o texto publicado não contém o cupom (ou a aprovação é recusada, conforme a decisão do dono), e o aviso de link de afiliado continua presente (BR-PUB-010)
