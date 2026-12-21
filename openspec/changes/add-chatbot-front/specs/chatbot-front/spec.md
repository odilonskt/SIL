## ADDED Requirements

### Requirement: Contrato espelhado e sem identidade do cliente
O front SHALL validar todo evento e mensagem com o espelho zod do contrato do backend e SHALL NOT enviar nem aceitar `userId` (BR-CHAT-003).

#### Scenario: Fixture do backend
- **WHEN** `conversation.fixture.json` do backend é lida pelo teste do front
- **THEN** todas as mensagens e eventos passam no schema e um evento fora do contrato vira erro genérico

### Requirement: Conversa com streaming, histórico e cota
O chat SHALL mostrar o texto em streaming com cancelar, retomar o histórico após recarregar e exibir a cota restante vinda do servidor.

#### Scenario: Cota esgotada
- **WHEN** o servidor responde 429 ou evento `error` com `QUOTA_EXCEEDED`
- **THEN** o envio é bloqueado e aparece a mensagem de cota acabada com o horário de renovação, sem prometer plano

#### Scenario: Erro de rede
- **WHEN** a conexão cai no meio do stream
- **THEN** aparece "tentar de novo" sem texto técnico e a mensagem do usuário é preservada

#### Scenario: Recarregar
- **WHEN** a página é recarregada com conversa existente
- **THEN** o histórico é carregado e o foco volta ao campo de envio

### Requirement: Resultados com fonte e ação "Usar este produto"
Resultados de `pesquisar_produto` e `tendencias_mercado` SHALL aparecer como cartões com imagem, título, preço, loja e fonte, sem afirmar venda ou comissão (BR-CHAT-007).

#### Scenario: Cartão de produto
- **WHEN** chega a fonte de um produto
- **THEN** o cartão mostra imagem com alt, título, preço, loja e fonte, e "Usar este produto" inicia o próximo passo

### Requirement: Passos do agente visíveis
Cada ferramenta usada SHALL aparecer como passo com nome em português, estado e duração.

#### Scenario: Erro de ferramenta
- **WHEN** uma ferramenta termina com erro
- **THEN** o passo mostra mensagem clara e "tentar de novo", sem stack, e o `aria-live` anuncia o passo uma vez, não a cada trecho

### Requirement: Ação com confirmação e desfazer
Ação proposta SHALL exigir Confirmar do usuário antes de qualquer efeito e SHALL oferecer Cancelar e Desfazer (BR-CHAT-004).

#### Scenario: Confirmar e desfazer
- **WHEN** o usuário confirma e depois clica Desfazer
- **THEN** o cartão mostra resumo, depois resultado, depois "desfeita"; sem confirmação nenhuma chamada de efeito é feita

### Requirement: Funil de produto com números reais
A visão do funil SHALL mostrar contagem por etapa (BR-CHAT-005), lista e botão do próximo passo, apenas com dados reais.

#### Scenario: Funil vazio
- **WHEN** o usuário não tem nenhum produto no funil
- **THEN** aparece estado vazio explicativo com o primeiro passo, sem número inventado nem promessa de venda

### Requirement: Roteiro de divulgação
O cartão "Divulgar" SHALL permitir editar o roteiro, escolher destinos com prévia, Enviar agora, Agendar e Cancelar, e mostrar o resultado por destino, respeitando os limites de canal de `docs/BUSINESS_RULES.md`.

#### Scenario: Resultado parcial
- **WHEN** um destino falha e outro é enviado
- **THEN** cada destino mostra seu estado e erro claro, e só o que falhou oferece tentar de novo

### Requirement: Primeira conversa guiada e aviso de IA
A tela inicial SHALL mostrar cartões dos roteiros, "passo X de N" com sair e voltar, estado de plano sem acesso, e o aviso "Gerado por IA, confira antes de divulgar" na primeira conversa e no rodapé.

#### Scenario: Plano sem acesso
- **WHEN** o servidor informa que o plano não inclui o roteiro
- **THEN** o cartão explica e leva ao caminho de upgrade vindo do servidor, sem valores fixos no front

### Requirement: Feedback por resposta
Cada resposta SHALL ter "ajudou" e "não ajudou" com motivo opcional de lista curta e uma frase dizendo que o texto livre não vai a terceiros.

#### Scenario: Não ajudou
- **WHEN** o usuário clica "não ajudou"
- **THEN** a lista de motivos aparece, o envio do motivo é opcional e os botões ficam desabilitados após enviar

### Requirement: Acessibilidade e idiomas
Toda tela do chat SHALL funcionar só com teclado e leitor de tela, em tema escuro, celular de 360px e RTL, com textos nos 7 idiomas em `messages/*.json`.

#### Scenario: Paridade de idiomas
- **WHEN** as chaves `Chat` de `pt.json` são comparadas com as dos outros 6 arquivos
- **THEN** os 7 arquivos têm o mesmo conjunto de chaves
