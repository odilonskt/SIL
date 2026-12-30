# 0001. O Portão Gemini sugere, não dá push

- Status: aceito
- Data: 2026-12-30

## Contexto

O portão lê título, corpo, diff e log do CI do PR, que são texto não confiável, e escrevia a correção do modelo direto
na branch com `contents: write`. Uma instrução escondida no diff podia levar o modelo a gravar código que ninguém leu.
A lista de caminhos permitidos limitava onde, não o quê.

## Decisão

- O job que fala com o modelo tem `contents: read` e não dá push. A correção vira comentário no PR; uma pessoa aplica.
- O automerge passa a um job separado, com escrita, que roda o script da `develop` e não chama modelo nenhum.

## Consequências

- Correção deixa de ser automática: custa um passo manual.
- Continua aberto (inclui o `automerge.yml` no evento `pull_request`, que roda o `automerge.mjs` da branch do PR com
permissão de escrita; explorar exige acesso de escrita ao repositório): o job do portão executa o `gemini-gate.mjs` da branch do PR e pode aprovar. Só branch do próprio
  repositório roda (quem cria já tem escrita), e o merge continua exigindo o label `automerge`.
