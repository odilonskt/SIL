# Postman para QA do back-end

Arquivos: `sil-api.postman_collection.json` (rotas e pastas conforme os controllers (uma pasta por controller), uma por controller) e `sil-local.postman_environment.json`.

## Como usar
1. Postman: **Import** nos dois arquivos e escolha o ambiente **SIL - local**.
2. Suba o back-end (`yarn dev:backend`, porta 3001). Em outro host, troque `baseUrl`.
3. Preencha `qaEmail` e `qaPassword` com uma conta de QA **já confirmada** (cadastre e confirme o e-mail antes; no dev o Mailpit mostra o link). Para as rotas `public-api/*`, crie uma API key no painel e ponha em `apiKey` (vai no header `X-API-Key`).
4. Rode a pasta **00 - Fluxo de QA** (Run folder): health, 401 sem login, login errado, corpo inválido, login, `/auth/me`, 403 de admin com usuário comum, logout. O login grava o cookie `access_token` no cookie jar do Postman e as outras pastas reutilizam.
5. Nas demais pastas cada request tem testes básicos (sem 5xx, menos de 2 s, rota pública não responde 401). A descrição diz se a rota é pública, autenticada ou restrita a um papel (`roles: ADMIN`).

## Cuidados
- Os corpos são exemplos gerados dos DTOs: `string`, `1`, `<NomeDoEnum>` precisam ser trocados por valores reais. Sem isso a resposta esperada é 400, o que também vale como teste de validação.
- Rotas com `:id` usam `{{id}}` (padrão `1`). DELETE/PUT/PATCH mexem em dados da conta de QA: use banco de dev, nunca produção.
- Rotas de admin só se testam com um usuário ADMIN (troque a conta no ambiente) e a pasta 00 espera 403 para usuário comum.
- Não cobertos: webhooks assinados (Stripe, Telegram, Discord), OAuth Google e envio de arquivo (o campo `file` fica vazio, escolha um arquivo na hora).
- O rate limit (120/min por IP) pode devolver 429 ao rodar a coleção inteira de uma vez: rode por pasta.

## Atualizar quando as rotas mudarem
`node docs/qa/postman/gen-postman.js packages/backend/src docs/qa/postman` relê os controllers e reescreve os dois JSON (os ajustes manuais nos requests se perdem).
