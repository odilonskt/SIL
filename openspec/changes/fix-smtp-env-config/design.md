## Context

`MailService` é opcional por construção: sem `SMTP_HOST` ele só loga e segue (útil em desenvolvimento). Em produção,
isso transforma uma configuração esquecida em falha silenciosa: reset de senha e avisos de segurança deixam de chegar.
A issue #162 deixa aberto o que fazer nesse caso: "falhar a subida (ou ao menos avisar alto)".

## Decisions

- **Parse de `SMTP_SECURE` com `z.preprocess` + mapa fixo**, não `z.coerce.boolean()`: trim e minúsculas, vazio vira
  `undefined`, `true|1` e `false|0` viram booleano, o resto cai em uma issue do Zod com mensagem em pt-BR citando o nome
  da variável e os valores aceitos. Alternativa rejeitada: `z.enum([...]).transform(...)` direto (não trata o vazio
  que os exemplos usam em `SMTP_HOST=""` e que um operador copia para `SMTP_SECURE=""`).
- **Em produção, o aviso mora no `MailService.onModuleInit`, não no `superRefine` do schema.** Assim esta change não
  edita o `superRefine` que `harden-credential-crypto-and-config` está criando (sem conflito de arquivo além da linha
  do `SMTP_SECURE`) e a regra de e-mail fica no módulo dono (`shared/mail`).
- **"Remetente padrão" = `MAIL_FROM` ausente ou com domínio `example.com`** (ou subdomínio), pois é o valor que o
  código usa de fallback (`mail.service.ts:9,15`) e o que o `packages/backend/.env.example` traz hoje.

- **Desvio no compose de produção: `SMTP_PORT: ${SMTP_PORT:-587}`, não `${SMTP_PORT:-}`.** `z.coerce.number().int().positive()` converte `""` em 0 e o schema rejeitaria o boot de quem sobe produção sem SMTP; 587 é o mesmo padrão do `MailService`. As demais variáveis ficam `${VAR:-}`.

## Decisão pendente do dono (confirmar antes de implementar)

**Em `NODE_ENV=production`, sem `SMTP_HOST` ou com `MAIL_FROM` padrão `example.com`, o que o backend faz?**

| | A. Recusar subir (`throw` no boot) | B. Subir e registrar erro alto (`Logger.error`) |
|---|---|---|
| Config errada é detectada | no deploy, impossível ignorar | no log; exige que alguém olhe |
| Efeito de um deploy com variável esquecida | **indisponibilidade total** (API, login, painel, webhooks de pagamento caem por causa de e-mail) | só o e-mail deixa de sair; o resto funciona |
| Rollback | obrigatório e imediato | correção de configuração sem pressa, sem derrubar nada |
| Combina com o restante | `harden-credential-crypto-and-config` já recusa subir, mas por variáveis sem as quais o backend é inseguro ou inoperante (cifra, Redis, CORS) | e-mail é degradação, não risco de dados ou de segurança do backend |
| Risco residual | deploy "verde" que vira queda por detalhe periférico | erro passa despercebido se ninguém monitora o log |

**Recomendação: B (subir e registrar erro alto), por ser a mais segura contra queda de produção num deploy.** Um
backend que deixa de subir por falta de SMTP é uma indisponibilidade que afeta todos os usuários por causa de uma
funcionalidade que degrada de forma contida. O risco da B (passar despercebido) é mitigado por: nível `error` (aparece
em qualquer filtro de alerta por severidade), mensagem objetiva citando a variável e o impacto ("reset de senha e
avisos de segurança não serão enviados"), e a documentação indicando `SMTP_HOST`/`MAIL_FROM` como esperadas em
produção. **Esta é uma decisão do dono: se ele preferir A, trocar o requisito "Produção sem e-mail utilizável gera erro
alto no log" por uma recusa no `superRefine` (coordenando com `harden-credential-crypto-and-config`) e tornar
`SMTP_HOST`/`MAIL_FROM` `${VAR:?}` no compose de produção.** As tasks seguem a opção B; fora as tasks 1.3-1.5 e o
requisito de produção, nada muda se a escolha for A.

## Risks / Trade-offs

- [Erro no log pode passar despercebido] -> ver mitigação acima; um alerta por severidade fica a cargo de quem opera
  (fora do escopo).
- [`SMTP_SECURE="false"` passa a funcionar de verdade] -> comportamento correto; quem tinha o bug mascarado por STARTTLS
  falhando passa a enviar. Sem migração de dados.
- [Sobreposição de arquivos com `harden-credential-crypto-and-config`] -> mitigada no `proposal.md`: sem requisito em
  comum, ordem de aplicação definida, `env.schema.spec.ts` estendido por quem vier depois.
