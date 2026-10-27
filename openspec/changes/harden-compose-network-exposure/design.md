## Decisão 1: ordem frente a `fix-prod-compose-runtime`

As duas changes editam `docker-compose.prod.yml` (`backend.environment`, `backend.depends_on`, healthchecks, serviço
`redis`). `fix-prod-compose-runtime` vem primeiro: cria o Redis sem porta e troca os healthchecks por `wget`. Esta change
parte desse resultado. O cenário "Redis declarado e isolado" daquela change fixa `REDIS_URL=redis://redis:6379`; ao
aplicar esta change, esse valor passa a `redis://:${REDIS_PASSWORD}@redis:6379`. Como a spec da outra change só vira
spec principal quando arquivada, o executor atualiza a literal na própria `fix-prod-compose-runtime` se ela ainda
estiver aberta, ou trata como MODIFIED da capability `prod-compose-runtime` se já estiver arquivada.

## Decisão 2: nginx como único ponto de entrada exige TLS pronto

O `nginx.conf` escuta `443 ssl` mas `ssl_certificate` e `ssl_protocols` estão comentados (linhas 72-76), e o serviço
está em `profiles: ['nginx-optional']`. Despublicar `3001`/`3000` e tornar o nginx padrão sem TLS configurado deixaria o
stack sem entrada ou com nginx em falha. Por isso o grupo 4 das tasks só roda depois de `harden-containers-and-nginx`
(TLS ativo, certificado em `./ssl`, provido por ação humana). Enquanto isso não acontece, os grupos 1 a 3 já eliminam
Postgres e Redis expostos e as senhas fracas.

Efeito colateral a tratar no grupo 4: `NEXT_PUBLIC_API_URL` (build arg do frontend, `docker-compose.prod.yml:80,84`)
tem default `http://localhost:3001/api`, que deixa de existir quando o `3001` é despublicado. O valor correto é a
origem pública do nginx. O `.env.production.example:28` aponta para `api.seudominio.com.br`, mas o `nginx.conf` só
tem `server_name seudominio.com.br` e roteia `/api/` no mesmo host; o executor alinha o exemplo ao que o nginx realmente
atende (conferindo antes como `packages/frontend/src/lib/api.ts` monta a URL, já que o backend usa o prefixo `api/v1`).

## Decisão 3: senha sem default; geração pelo `scripts/dev.sh`

| Opção | Veredito |
| --- | --- |
| Manter default fraco e só prender em `127.0.0.1` | descartada: o pedido é eliminar senha fraca repetida e o default vaza para produção por cópia de comando |
| Senha obrigatória (`${VAR:?}`) e o `scripts/dev.sh` gera um `.env` raiz com valores aleatórios | **escolhida**: `docker compose` lê o `.env` da raiz sozinho; `.env` já é ignorado (`.gitignore:4`) |
| Docker secrets / cofre | fora de escopo |

Gerar com hex (`openssl rand -hex 24` ou `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`),
porque a senha entra em URLs (`DATABASE_URL`, `REDIS_URL`) e caracteres como `@`, `:` e `/` quebrariam a URL.

**Volume existente.** O Postgres só aplica `POSTGRES_PASSWORD` quando inicializa um volume vazio. Quem já tem
`postgres_data` continua com a senha antiga mesmo trocando `DB_PASSWORD`, e o backend deixa de conectar. Caminhos, em
ordem de preferência: (1) `docker compose exec postgres psql -U <usuario> -c "ALTER USER <usuario> PASSWORD '<nova>'"`;
(2) pôr no `.env` o valor antigo (mantém o fraco, só em loopback); (3) recriar o volume, **perdendo os dados de dev**
(nunca `down -v` sem o dono confirmar). A task 1.4 documenta (1) e (2). O mesmo vale em produção: trocar a senha de um
banco já em uso exige `ALTER USER`, e é ação HUMANA.

## Decisão 4: acesso ao Postgres de produção sem porta publicada

Backup e manutenção passam a usar `docker compose -f docker-compose.prod.yml exec postgres pg_dump ...` ou
`exec postgres psql ...`. Se o operador precisar de acesso remoto, usa túnel SSH até o host e `exec`, ou um arquivo
`docker-compose.override.yml` local (não versionado) com `127.0.0.1:5432:5432`. Nada disso entra no compose versionado.

## Riscos

- O `127.0.0.1:` no dev quebra quem acessa o dev de outro dispositivo (celular na mesma rede). Aceito; quem precisar
  usa um override local, não versionado.
- Em Docker Desktop/WSL 2 o publicado em `127.0.0.1` do Windows é encaminhado ao host normalmente; o contexto do
  projeto já manda processos do host usarem `127.0.0.1`, não `localhost` (IPv6).
- Redis com senha: BullMQ e o storage do throttler leem `REDIS_URL`; o executor confirma `services.redis: "up"` em
  `/api/v1/status` e a fila `campaigns` funcionando antes de dar por concluído.
