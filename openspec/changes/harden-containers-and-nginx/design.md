## Decisão 1: como obter só dependências de produção (Yarn 1 + workspaces + nohoist)

`package.json:7-13` declara `workspaces.packages: ["packages/*"]` e `nohoist: ["@projeto-feedback-prod/backend/**"]`:
as dependências do backend ficam em `packages/backend/node_modules`, as do frontend e da raiz em `node_modules`. O
`package.json` raiz lista ferramentas de lint em `dependencies` (`eslint`, `prettier`, ...), então um
`yarn install --production` feito na raiz **não** as remove.

| Opção | Prós | Contras |
| --- | --- | --- |
| A. Estágio `prod-deps`: copiar só o `package.json` do pacote e o `yarn.lock`, rodar `yarn install --production --frozen-lockfile` | resultado enxuto, camada cacheável | Yarn 1 pode reclamar do lockfile com um workspace só; o executor valida e, se preciso, remove o `--frozen-lockfile` apenas neste estágio |
| B. Copiar tudo do `builder` e rodar `yarn install --production --offline` por cima, ou `npm prune --omit=dev` | simples | `prune` em workspace Yarn 1 é pouco confiável |
| C. `output: 'standalone'` no Next (frontend) | imagem mínima | muda `next.config` e a forma de subir; fica para outra change |

Escolha: **A** para backend e frontend (frontend só com `next`, `react` etc., sem a raiz de ferramentas). Critério de
aceite é comportamental, não o método: sem `eslint|jest|prettier|nest` em `.bin` e o serviço `healthy`. Se o `nohoist` se
confirmar, o backend não precisa copiar o `/app/node_modules` da raiz (linha 35 do Dockerfile).

## Decisão 2: migrações sem devDependencies na imagem de runtime

`prisma` (CLI) é `devDependency` (`packages/backend/package.json`, bloco `devDependencies` a partir da linha 73) e
`prisma.config.ts` (que importa `dotenv/config` e `prisma/config`) não está na lista de `COPY` do estágio `production`.
`docs/DEPLOY.md:178` e `:437` mandam rodar `npx prisma migrate deploy` dentro do container de produção.

| Opção | Veredito |
| --- | --- |
| Mover `prisma` e `dotenv` para `dependencies` e copiar `prisma.config.ts` | aumenta a imagem de runtime com o motor de migração (dezenas de MB) e a superfície de ataque; descartada |
| Estágio `migrator` (a partir do `builder` ou `prod-deps` + `prisma`), serviço `migrate` em `docker-compose.prod.yml` sob `profiles: ['tools']`, rodado com `docker compose -f docker-compose.prod.yml run --rm migrate` | **escolhida**: o runtime fica enxuto, a migração é um passo explícito e não sobe junto do stack |
| Rodar `prisma migrate deploy` no host | exige Node e dependências no servidor; descartada |

O comando continua `migrate deploy` (nunca `migrate reset` nem `db push` em produção), conforme a regra do projeto. O
`docs/DEPLOY.md` troca os dois `exec backend npx prisma migrate deploy` pelo novo comando.

## Decisão 3: headers de segurança num arquivo único

`add_header` num `location` substitui os do `server`. Para não repetir cinco linhas em cada bloco (e esquecer um), os
headers vão para `nginx/security-headers.conf`, montado em `/etc/nginx/security-headers.conf` (somente leitura) e
incluído com `include` em cada `location` que declarar `add_header` (estáticos, `/health`). Os blocos que não declaram
`add_header` herdam do `server`, que também inclui o arquivo. Esse arquivo é o ponto onde a CSP de
`harden-frontend-headers-and-csp` entra depois. Alternativa descartada: repetir os `add_header` em cada bloco.

`X-XSS-Protection` está obsoleto e pode ser removido do arquivo (o spec não o exige). O parâmetro `http2` em `listen`
é obsoleto desde o nginx 1.25.1; usar `http2 on;` quando a versão fixada for 1.25.1 ou superior.

## Decisão 4: `location` de estáticos

Hoje o bloco `~* \.(...)$` tem `expires 1y`, `add_header Cache-Control` e nenhuma diretiva de destino. Pela regra de
precedência do nginx (regex vence prefixo comum), ele captura `/_next/static/*.js` e `*.css` antes do `location /`.
Correção: acrescentar `proxy_pass http://frontend;` com os mesmos `proxy_set_header` do `location /`, e restringir o
cache `immutable` a `/_next/static/` (nomes com hash), usando `location ^~ /_next/static/`; imagens e fontes em `public/`
ficam com cache menor. O executor confirma com o nginx no ar antes de editar (cenário "Headers presentes nos estáticos").

## Decisão 5: versão do nginx

Fixar `nginx:X.Y.Z-alpine` com a série estável corrente (conferir na página oficial da imagem no momento da execução;
este documento não fixa o número para não registrar uma versão que pode ter mudado). Atualizar a tag passa a ser um
commit revisável. Digest (`@sha256:...`) é mais estrito e fica opcional.

## Riscos

- **Escrita em disco como não-root.** Backend grava em `process.cwd()/uploads/avatars`
  (`avatar-storage.service.ts:7`) e serve `/uploads/`; `uploads/` hoje não é volume em produção, então os avatares somem
  a cada recriação do container (problema pré-existente, fora de escopo; registrar como follow-up). O Next grava em
  `.next/cache`. Os dois diretórios precisam existir e ser do usuário `node`.
- **Certificado.** Sem DNS e certificado válidos, o `nginx` não sobe com TLS ativo. É ação HUMANA (por exemplo certbot);
  para testar, usar certificado autoassinado gerado localmente fora do repositório.
- **Bind mounts de dev** não são afetados: só os estágios `production` mudam.
