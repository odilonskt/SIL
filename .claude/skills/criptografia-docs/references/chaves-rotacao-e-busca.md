# Chaves, rotação, envelope e índice de busca (lido em 2026-11-30)

Fontes: OWASP Key Management (https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html);
OWASP Cryptographic Storage (https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html);
Node.js v22 `crypto.createHmac` (https://nodejs.org/docs/latest-v22.x/api/crypto.html).
Fonte secundária (só para o índice de busca): documentação do CipherSweet, da Paragon Initiative (https://ciphersweet.paragonie.com/security). Não é norma.

## Separação de chaves
- NIST (citada pela OWASP Key Management): "uma chave deve ser usada para um só fim" (cifrar, autenticar, embrulhar chaves, assinar). Reusar a mesma chave em processos diferentes "pode enfraquecer a segurança de um ou de ambos" e aumenta o dano se ela vazar.
- OWASP Cryptographic Storage: quando houver várias chaves, "devem ser totalmente independentes entre si". Chaves geradas por função aleatória segura, não derivadas de palavras ou frases comuns.
- A OWASP Key Management não trata de HKDF nem de derivar chaves de uma chave mestra; para isso há outra fonte (o CipherSweet, secundário, deriva uma chave por índice com HKDF-HMAC-SHA256).

## Rotação com versão no texto cifrado
- Gatilhos (OWASP Cryptographic Storage): chave conhecida ou suspeita de vazamento (inclui saída de quem tinha acesso); fim do criptoperíodo (NIST SP 800-57 Parte 1, rev. 5, seção 5.3); limite de uso do modo (2^32 operações por chave no AES-GCM com IV aleatório de 96 bits, ver `cifra-e-iv.md`); mudança relevante na segurança do algoritmo.
- Duas abordagens (OWASP Cryptographic Storage): (a) decifrar e recifrar tudo com a chave nova (preferida); (b) marcar cada item com o ID da chave que o cifrou e manter várias chaves, para ler o dado antigo. Guardar chaves aposentadas por um tempo, para backups antigos.
- Tenha o código e o processo de rotação prontos "antes" de precisar.
- Formato prático, derivado dessas duas abordagens: prefixo de versão no texto cifrado (`v2:iv:tag:dados`), chaves ativa e antigas lidas do ambiente, e um job que recifra o que ainda está na versão velha. A skill `nestjs-seguranca-solid` (seção 3 e 8 de `criptografia-dados-sensiveis.md`) já traz o código; aponte, não copie.
- Criptoperíodo: a OWASP Key Management diz que o período de uso de chaves simétricas de dados pode chegar a 2 anos em uso de baixo volume e a bem menos em alto volume; os números são representativos e devem sair de análise de risco. Não adote "2 anos" como regra do SIL sem decisão do dono.

## Envelope de chave (DEK e KEK)
- A DEK cifra o dado; a KEK cifra a DEK. "A KEK deve ficar guardada separada da DEK"; a DEK cifrada pode ficar junto do dado. A KEK deve ter força igual ou maior que a DEK.
- Para aposentar uma KEK, "reembrulhe" as DEKs com a nova antes de destruir a velha. O reembrulho não muda as DEKs nem zera o criptoperíodo delas; trocar uma DEK exige recifrar o dado.
- Uma KEK derivada de frase-senha (por KDF) permite trocar a frase sem recifrar os dados. Em hospedagem compartilhada, onde as duas chaves acabam juntas, a proteção é limitada.
- Preferir HSM, KMS da nuvem ou cofre; evitar chave no código, no controle de versão e em variável de ambiente; guardar chave em local separado do dado cifrado.

## Índice de busca sobre dado cifrado (HMAC)
- Cifrar com IV aleatório dá resultado diferente a cada vez, então `WHERE campo = ?` não funciona na coluna cifrada. A OWASP Cryptographic Storage **não** cobre índice cego (a página não trata do assunto).
- Fonte secundária (CipherSweet): o índice cego é um hash unidirecional **determinístico** do texto, truncado, usado como filtro de busca; cada índice tem chave própria, derivada da chave mestra por HKDF-HMAC-SHA256.
- O que vaza, segundo a mesma fonte: **igualdade** (textos iguais dão índices iguais); coincidência entre vários índices da mesma linha revela mais; truncar reduz a certeza, com falsos positivos. A fonte pede poucos índices e saída curta. Campo com poucos valores possíveis (UF, sexo) vaza por frequência: é inferência dessa fonte e da lógica de colisões, não afirmação direta da página.
- Regras tiradas do Node e da OWASP: use HMAC (`crypto.createHmac('sha256', chaveDoIndice)`), não hash simples; a chave do índice é **outra** chave, independente da de cifrar (separação, acima); normalize o texto antes (minúsculas, sem pontuação) e inclua o nome do campo na entrada para índices de campos diferentes não coincidirem.
- Só serve para igualdade: busca parcial não funciona.

## O que o SIL faz (código)
- Uma única chave de cifra: `CREDENTIAL_ENCRYPTION_KEY` (`env.schema.ts:154`, opcional, sem tamanho mínimo, sem versão). Sem envelope, sem KMS: a chave vem do ambiente e o KDF é `scryptSync` com salt fixo (ver `cifra-e-iv.md`). O formato `iv:tag:dados` não guarda versão, então **não há rotação** sem migrar os registros; `docs/DEPLOY_AWS.md` (linha 91) registra que a chave "não rotaciona sem migrar as credenciais já salvas".
- Separação de chaves: `CREDENTIAL_ENCRYPTION_KEY` não é usada para mais nada, mas o `JWT_SECRET` serve a dois fins (assinar JWT e assinar o `state` do TikTok Shop, `tiktok-shop.service.ts:238`, `:251`). Cada integração (X, AliExpress, JD, Shopee) usa o próprio segredo de app como o fornecedor exige.
- Índice de busca: não existe no código. Nenhum `createHmac` é usado para buscar dado cifrado; o `createHmac` do SIL só assina requisições de fornecedores e o `state` do TikTok.
- A lista de chaves pelo nome em `env.schema.ts`: `JWT_SECRET` (mínimo 16 caracteres, linha 22), `CREDENTIAL_ENCRYPTION_KEY` (opcional, 154), `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` (obrigatório em produção se houver chave Stripe, 243-248), `TELEGRAM_WEBHOOK_SECRET` (mínimo 32 quando há bot, 239-266), `TIKTOK_SHOP_APP_SECRET`, `JD_UNION_APP_SECRET`, `ANTHROPIC_API_KEY`, `GOOGLE_CLIENT_SECRET` (opcionais).

## Não verificado
- O texto das páginas da OWASP veio de resumo de modelo (WebFetch). O CipherSweet é fonte secundária: o desenho do índice cego não é regra de nenhuma norma lida.
- Se o boot recusa subir sem `CREDENTIAL_ENCRYPTION_KEY` em produção (`docs/DEPLOY_AWS.md` linhas 64-67 citam a variável perto da lista de boot, com "sem ela o cadastro de canais é recusado"): procurei no `env.schema.ts`, `main.ts` e `config/` e não achei checagem de produção para essa variável; o serviço só falha na hora de cifrar ou decifrar (`credential-crypto.service.ts:19-22`).
- Qual cifra o Baileys usa no Redis além do uso do `CredentialCryptoService` (importado em `zapi/infrastructure/baileys-session.manager.ts:3`).
