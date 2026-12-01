---
name: criptografia-docs
description: Reúne fatos de fontes oficiais (NIST SP 800-38D e 800-63B, OWASP Cheat Sheets, Node.js crypto, RFC 6797, Next.js) sobre cifra AES-GCM e IV, hash de senha e de token, HMAC e índice de busca, chaves e rotação, TLS, HSTS e segredos, e confere com o código do SIL. Usar ao mexer em shared/crypto, em password.util.ts, em hash de token ou API key, em variável de chave no env.schema.ts, em nginx/HSTS ou ao subir a versão do Node. A regra de negócio e o checklist de revisão ficam em nestjs-seguranca-solid.
---

# criptografia-docs (fontes oficiais, lidas em 2026-11-30)

Bases: `O` = https://cheatsheetseries.owasp.org/cheatsheets , `N` = https://nodejs.org/docs/latest-v22.x/api/crypto.html (Node 22, o do `engines` do repo).
Leia só a referência da tarefa. Cada arquivo traz URL, data de leitura e "Não verificado". Pesquisa nova: skill `pesquisa-web`.

| Tarefa | Referência |
|---|---|
| AES-256-GCM, IV, tag, AAD, formato do texto cifrado, `scryptSync` como KDF | references/cifra-e-iv.md |
| Hash de senha (Argon2id, parâmetros, legado bcrypt, rehash), hash de token e API key, tempo constante | references/hash-senha-e-token.md |
| Chaves separadas, versão e rotação, envelope, índice de busca (HMAC), o que vaza | references/chaves-rotacao-e-busca.md |
| TLS, HSTS, segredos fora do código, `NEXT_PUBLIC_`, versão do Node | references/transporte-e-segredos.md |

Segurança de produto, ownership, checklist de revisão e o desenho alvo do `CryptoService`: `.claude/skills/nestjs-seguranca-solid/references/criptografia-dados-sensiveis.md` (aponte para ele, não copie).

## 10 armadilhas

1. IV repetido com a mesma chave expõe o GCM a ataques de falsificação (apêndice A da norma); a exigência é probabilidade de repetir <= 2^-32. NIST SP 800-38D, seção 8: https://csrc.nist.gov/pubs/sp/800/38/d/final
2. IV aleatório de 96 bits: no total, no máximo 2^32 cifragens por chave (todas as instâncias juntas); depois, troque a chave. NIST SP 800-38D, seção 8.3; O/Key_Management_Cheat_Sheet.html
3. Tag: 128, 120, 112, 104 ou 96 bits (64 e 32 só com restrições do apêndice C). No Node, `createCipheriv` devolve 16 bytes por padrão; no decifrar, passe `authTagLength`, porque sem ele tamanho diferente de 128 bits está obsoleto desde Node 22.0.0 e 20.13.0 e deixa de valer no 26. `N` (decipher.setAuthTag)
4. `decipher.update()` pode devolver texto ainda não autenticado; só `final()` confirma a tag. Não use o texto antes do `final()`. `N` (decipher.update)
5. Uma chave para um só fim: não use a mesma chave para cifrar, assinar JWT e indexar. Chaves múltiplas devem ser independentes. O/Key_Management_Cheat_Sheet.html e O/Cryptographic_Storage_Cheat_Sheet.html
6. Senha nunca com cifra reversível; use Argon2id (mínimo m=19456 KiB, t=2, p=1), com o custo na própria string do hash para poder subir depois. O/Password_Storage_Cheat_Sheet.html
7. bcrypt corta em 72 bytes e a página recomenda travar o tamanho; PBKDF2-SHA256 pede 600.000 iterações; scrypt N=2^17, r=8, p=1. O/Password_Storage_Cheat_Sheet.html
8. `timingSafeEqual` exige o mesmo tamanho (lança erro) e não torna seguro o código ao redor. `N` (crypto.timingSafeEqual)
9. `scrypt` do Node: salt aleatório de pelo menos 16 bytes, padrão N=16384, r=8, p=1, `maxmem` 32 MiB. Salt fixo no código não cumpre a recomendação. `N` (crypto.scrypt)
10. `NEXT_PUBLIC_*` é gravado no JavaScript do navegador no `next build` e fica congelado; segredo nunca leva esse prefixo. https://nextjs.org/docs/app/guides/environment-variables

## No SIL (conferido em `packages/backend`, 2026-11-30)
- Cifra (`shared/crypto/credential-crypto.service.ts`): AES-256-GCM, IV de 12 bytes de `randomBytes`, tag de 16 bytes (padrão do Node), sem AAD. Chave = `scryptSync(CREDENTIAL_ENCRYPTION_KEY, salt fixa no código, 32)`, com N=16384, r=8, p=1, recalculada a cada chamada. Formato `iv:tag:dados` em hex, **sem versão**: não rotaciona sem migrar (`docs/DEPLOY_AWS.md` linha 91 já diz isso). Quem usa: credenciais de canais, tag de afiliado, segredo TOTP, sessão do Baileys.
- Senha (`auth/utils/password.util.ts`): Argon2id com os padrões do pacote `argon2` 0.45.2 (m=65536 KiB, t=3, p=4, hash de 32 bytes), acima do mínimo da OWASP. Hash bcrypt antigo ainda verifica e vira Argon2id no login (`auth.service.ts` 103-104). Os parâmetros ficam na string `$argon2id$...`. Sem pepper. Política: 10 a 128 caracteres.
- Token de uso único e sessão: `randomBytes` + SHA-256 em hex; só o hash vai ao banco (reset 608-614, 682; sessão 749; códigos de bot; API key `ak_live_` com `randomBytes(24)`). Busca por igualdade do hash no banco; sem sal, correto para segredo de alta entropia.
- Tempo constante: `timingSafeStringEqual` (compara tamanhos antes, devolve false se diferem) no webhook do Telegram e no `state` OAuth; `timingSafeEqual` direto no `state` do TikTok Shop.
- HSTS: `nginx.conf` 94 e 169, `max-age=31536000; includeSubDomains`, sem `preload`; staging sem HSTS de propósito. `helmet` na API (`main.ts`). Em `nginx.conf` 88-91 os `ssl_*` estão comentados.
- Não há índice de busca (HMAC) no SIL: o e-mail e os demais campos pessoais não são cifrados em repouso; o desenho alvo está na skill `nestjs-seguranca-solid`.
- Frontend: nenhum `NEXT_PUBLIC_*` de segredo nos nomes encontrados (URL, chave publicável do Stripe, ID do Google, GA, DSN do Sentry e flags).

### Usos fracos encontrados (nenhum corrigido aqui)
- `credential-crypto.service.ts:32` e `:41-42`: sem versão no texto cifrado, sem AAD, sem `authTagLength` no decifrar.
- `credential-crypto.service.ts:6` e `:24`: salt do KDF fixo no código; `env.schema.ts:154` deixa `CREDENTIAL_ENCRYPTION_KEY` opcional e sem tamanho mínimo.
- `tiktok-shop.service.ts:238` e `:251`: o `JWT_SECRET` também assina o `state` (mesma chave para dois fins). `env.schema.ts:22` pede só 16 caracteres, e `docs/DEPLOY_AWS.md` diz 32.
- `two-factor.service.ts:63` e `:128`: código de backup com 40 bits (`randomBytes(5)`) guardado com SHA-256 sem sal; um vazamento do banco permite adivinhar offline.
- `shared/mail/pii/hash-recipient.ts:14`, `affiliate-links.service.ts:170`, `products.service.ts:227`: SHA-256 sem sal de e-mail ou IP (espaço pequeno): serve de pseudônimo, não de anonimização.

## Não verificado
- NIST SP 800-38D: o texto do PDF (2007) foi lido; a página do NIST avisa revisão planejada em 2024. Se houver nova edição, reler.
- NIST SP 800-63B: lida a página `pages.nist.gov/800-63-4/sp800-63b.html` (data 2025-08-26 no cabeçalho); número da revisão e data de publicação não aparecem no texto. As 100 mil primeiras letras de 289 mil foram lidas (seções 3.1.1.2 e 3.2.2).
- Parâmetros do `argon2` 0.45.2 foram lidos no `argon2.cjs` instalado, não na doc do pacote. Tamanho do salt do pacote não foi lido.
- O WebFetch devolve resumo de modelo; só o NIST 800-38D foi lido em texto bruto (pdftotext).
- Não conferido: `DATABASE_URL` com `sslmode`, Redis com TLS, TLS do ALB na AWS, o que o Secrets Manager injeta e se há `preload` pedido em hstspreload.org.
- Não conferido: algoritmo de assinatura do JWT (padrão do `@nestjs/jwt`), verificação ed25519 do Discord, cifra do Baileys no Redis além do uso do `CredentialCryptoService`.
