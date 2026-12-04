# Cifra simétrica autenticada, IV e tag (lido em 2026-11-30)

Fontes: NIST SP 800-38D (https://csrc.nist.gov/pubs/sp/800/38/d/final, PDF em https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38d.pdf, texto bruto lido);
OWASP Cryptographic Storage (https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html);
Node.js v22 `crypto` (https://nodejs.org/docs/latest-v22.x/api/crypto.html).

## Fatos da norma (NIST SP 800-38D, publicada em novembro de 2007)
- Exigência de unicidade (seção 8): "a probabilidade de a função de cifra autenticada ser chamada com o mesmo IV e a mesma chave em dois conjuntos de dados distintos não pode passar de 2^-32". Um IV repetido pode permitir os ataques de falsificação do apêndice A; a norma diz que esse requisito "é quase tão importante quanto o sigilo da chave".
- IV de 96 bits é o recomendado (seção 5.2.1.1) por interoperabilidade e simplicidade.
- Construção com IV aleatório (RBG, seção 8.2.2): o campo aleatório tem pelo menos 96 bits. Nesse caso o total de cifragens com a mesma chave, somando todas as instâncias, não passa de 2^32 (seção 8.3). A OWASP Key Management repete: no máximo 2^32 operações por chave com IV aleatório de 96 bits.
- Comprimento da tag (seção 5.2.1.2): 128, 120, 112, 104 ou 96 bits; 64 e 32 só para aplicações especiais, com limites de tamanho e de uso da chave (apêndice C).
- A OWASP manda usar AES com chave de pelo menos 128 bits, de preferência 256, e modo autenticado (GCM ou CCM primeiro). ECB só em casos muito específicos. Algoritmo próprio: "não faça".

## Fatos do Node.js (docs v22)
- `createCipheriv('aes-256-gcm', chave, iv)`: em GCM o `authTagLength` é opcional e o padrão é 16 bytes. `getAuthTag()` só vale depois de `cipher.final()`.
- `createDecipheriv` em GCM: `authTagLength` serve para restringir as tags aceitas ao tamanho dado. `setAuthTag()` precisa vir antes de `final()`, só pode ser chamado uma vez e lança erro se o tamanho da tag for inválido segundo a NIST SP 800-38D ou diferente do `authTagLength`.
- Histórico do `setAuthTag()`: usar tag de tamanho diferente de 128 bits sem `authTagLength` está obsoleto desde v20.13.0 e v22.0.0 e deixa de ser permitido na v26.0.0.
- `decipher.update()`: a autenticidade só é estabelecida em `decipher.final()`; o texto devolvido antes disso pode não ser autêntico.
- `setAAD()` vem antes de `update()`. A página diz que o IV deve ser "imprevisível e único, de preferência criptograficamente aleatório"; o comprimento de 12 bytes não está na página do Node (vem da NIST).
- `randomBytes(size)`: dados pseudoaleatórios criptograficamente fortes, `size` até 2^31 - 1; pode bloquear só logo após o boot do sistema.
- Chave de HMAC (`createHmac`): se vier de fonte segura (`randomBytes`, `generateKey`), o tamanho não deve passar do bloco do algoritmo (512 bits para SHA-256).

## O que o SIL faz (código, `shared/crypto/credential-crypto.service.ts`)
- AES-256-GCM (`:5`), IV `randomBytes(12)` por cifragem (`:28`), tag de 16 bytes sem `authTagLength` (`:29-31`), sem `setAAD`.
- Saída: `iv:tag:dados`, cada parte em hex, separadas por `:` (`:32`). Não há versão nem identificador de chave.
- Decifrar (`:35-49`): separa por `:`, `setAuthTag` e `final()`; erro de tag lança exceção. Falta `authTagLength` no `createDecipheriv` (`:41`).
- Chave: `scryptSync(CREDENTIAL_ENCRYPTION_KEY, 'feedback-pro-social-connection-credential', 32)` (`:6`, `:24`): salt fixo, N=16384, r=8, p=1 (padrões do Node), recalculado em toda cifragem e decifragem. A chave é derivada de um texto do ambiente, não de 32 bytes aleatórios; a OWASP pede chaves geradas por função aleatória segura, não derivadas de palavras ou frases comuns.
- Contagem da norma: com um IV aleatório por cifragem e uma só chave, valem os 2^32 da seção 8.3. A escala do SIL não chega perto, mas é o limite que justifica rotacionar.

## Como fazer (a partir das fontes)
- Um IV novo de `randomBytes(12)` por cifragem; guarde o IV junto do texto cifrado (ele não é segredo).
- `authTagLength: 16` no cifrar e no decifrar.
- Use `setAAD` com o contexto do registro (por exemplo `tabela:id:campo`) para o texto cifrado não valer em outra linha; o AAD não está nas fontes lidas como regra da OWASP, é uma capacidade do modo documentada na NIST e no Node. O desenho completo está em `.claude/skills/nestjs-seguranca-solid/references/criptografia-dados-sensiveis.md` (seção 3).
- Não use o resultado de `update()` antes de `final()`.

## Não verificado
- Seção 8.3 foi lida em texto bruto do PDF; a OWASP e o Node, em resumo de modelo (WebFetch).
- A NIST SP 800-38D avisa, na página, que haverá revisão (nota de 2024-03-06); não verifiquei se saiu uma nova edição.
- Quais tamanhos de tag curtos o Node aceita exatamente no Node 22 (a página só diz que o tamanho inválido segundo a norma lança erro).
- Se `authTagLength` no decifrar é suficiente para um registro antigo gravado com outro tamanho: o SIL só grava 16 bytes, não conferi dados reais.
