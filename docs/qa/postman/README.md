# Postman para QA do back-end

Arquivos: `sil-api.postman_collection.json` (rotas e pastas conforme os controllers (uma pasta por controller), uma por controller) e `sil-local.postman_environment.json`.

## Como usar
1. Postman: **Import** nos dois arquivos e escolha o ambiente **SIL - local**.
2. Suba o back-end (`yarn dev:backend`, porta 3001). Em outro host, troque `baseUrl`: HTTP só vale para `localhost`/`127.0.0.1`; qualquer outro host exige `https://`, senão a senha de QA e o `X-API-Key` seguem sem criptografia.
3. Preencha `qaEmail` e `qaPassword` com uma conta de QA comum, **já confirmada e sem 2FA** (com 2FA o login só devolve o desafio e a pasta 00 falha no cookie e no `/auth/me`; cadastre e confirme o e-mail antes; no dev o Mailpit mostra o link). Para as rotas `public-api/*`, crie uma API key no painel e ponha em `apiKey` (vai no header `X-API-Key`).
4. Rode a pasta **00 - Fluxo de QA** (Run folder): health, 401 sem login, login errado, corpo inválido, login, `/auth/me`, 403 no dashboard com usuário comum. O login grava o cookie `access_token` no cookie jar do Postman e as outras pastas reutilizam. O logout fica na pasta **99 - Encerrar sessão**: rode por último (a pasta `auth` também tem `POST /auth/logout`, que derruba a sessão).
5. Nas demais pastas cada request tem testes básicos (sem 5xx, menos de 2 s, rota pública não responde 401/403, salvo os handlers de `auth`, que decidem o próprio 401). A descrição diz se a rota é pública, autenticada ou restrita a um papel (`roles: ADMIN`).

## Cuidados
- Os corpos são exemplos gerados dos DTOs: `string`, `1`, `<NomeDoEnum>` precisam ser trocados por valores reais. O exemplo gerado pode passar na validação e criar dados (ex.: `POST /categories` com `{"name":"string"}` cria a categoria com um ADMIN). Para testar validação (400), envie um corpo deliberadamente inválido.
- Rotas com `:id` usam `{{id}}` (padrão `1`). POST, PUT, PATCH e DELETE alteram dados (alguns disparam efeitos, como `POST /status/notify`, que pede o envio de e-mails aos inscritos): use banco de dev, nunca produção, e rode essas rotas uma a uma, não a pasta inteira.
- Rotas de admin só se testam com um usuário ADMIN: encerre a sessão do usuário comum (`auth → POST /auth/logout`), troque `qaEmail` e `qaPassword` no ambiente e envie `auth → POST /auth/login` antes de testar rotas restritas (só trocar o ambiente não troca o cookie). Não rode a pasta 00 inteira como ADMIN: o teste do dashboard espera 403 de um usuário comum.
- Não cobertos: webhooks assinados (Mercado Pago, Telegram, Discord), OAuth Google e envio de arquivo (o campo `file` fica vazio, escolha um arquivo na hora).
- A primeira request da pasta 00 limpa o cookie jar do `baseUrl` (o Postman pede para liberar o domínio em *Cookies* na primeira vez); assim uma rodada interrompida antes do logout não deixa sessão ativa. As leituras públicas `GET /categories` e `GET /status` rodam com o cookie jar desligado e exigem 2xx.
- O rate limit pode devolver 429 ao rodar muitas requisições de uma vez; o limite varia por rota (há rotas com limite próprio ou isentas), então não conte com um número único.

## Atualizar quando as rotas mudarem
`node docs/qa/postman/gen-postman.js packages/backend/src docs/qa/postman` relê os controllers e reescreve os dois JSON (os ajustes manuais nos requests se perdem).
