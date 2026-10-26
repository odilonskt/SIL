# Dados Sensíveis: Sempre Cifrados

## Índice
1. A regra e a classificação
2. Hash, cifra ou blind index: qual técnica para cada dado
3. `CryptoService` com chaves versionadas e AAD
4. Blind index: buscar e garantir unicidade sem decifrar
5. Modelagem no Prisma
6. Repositório: cifrar na escrita, decifrar só quando precisa
7. Resposta, logs e mascaramento
8. Rotação de chaves
9. Em trânsito e em outros lugares
10. Testes

---

## 1. A regra e a classificação

**Todo dado sensível é protegido criptograficamente em repouso, sempre.** ACL do banco é necessária, mas não suficiente: backup vazado, réplica mal configurada, dump para debug, SQL injection e acesso indevido de um funcionário leem a coluna em texto puro. Com a coluna cifrada, esse vazamento não expõe o dado.

Todo campo novo no `schema.prisma` recebe uma classificação **antes** do merge, registrada em `docs/data-classification.md` (ver `documentacao.md`):

| Classe | Exemplos | Proteção obrigatória |
|---|---|---|
| **Segredo de autenticação** | senha, token de reset, refresh token, API key emitida pelo sistema | **Hash** (nunca reversível) |
| **Segredo de terceiros** | tokens OAuth, API keys de marketplace, credenciais de integração do cliente, secrets de webhook | **Cifra** (AES-256-GCM) |
| **Pessoal sensível (LGPD art. 5º II) e financeiro** | CPF, RG, dados bancários, PIX, cartão (nunca armazenar PAN; use o token do gateway), saúde | **Cifra** + **blind index** se precisar buscar + máscara na saída |
| **Pessoal** | e-mail, telefone, endereço, data de nascimento, IP, geolocalização | **Cifra** + **blind index** para login/busca + máscara em logs |
| **Interno** | IDs, status, contadores, URLs públicas de afiliado | Sem cripto; ACL + escopo de dono |

Em caso de dúvida sobre a classe, trate o dado como sensível. Rebaixar a classificação depois é fácil; recuperar um vazamento, não.

## 2. Qual técnica para cada dado

| Precisa... | Técnica | Por quê |
|---|---|---|
| Só verificar (senha) | `argon2id` (ou bcrypt ≥ 12) | Lento de propósito, com salt; resiste a força bruta |
| Só verificar um token de alta entropia (API key, reset, refresh) | SHA-256 do token | Já é aleatório; hash rápido basta e permite lookup |
| Ler o valor original (token OAuth, CPF para nota fiscal) | AES-256-GCM | Reversível, autenticado (detecta adulteração) |
| Buscar por igualdade ou garantir unicidade de um campo cifrado | Blind index: HMAC-SHA256 com chave própria | Determinístico, sem revelar o valor |

Nunca:
- Cifrar senha (se é reversível, quem tem a chave tem as senhas).
- Usar AES-CBC/ECB, MD5, SHA-1 para proteger dados, ou algoritmo "caseiro".
- Usar a mesma chave para cifra e para blind index.
- Guardar a chave no mesmo banco que os dados.

## 3. `CryptoService` com chaves versionadas e AAD

```typescript
// common/crypto/crypto.service.ts
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

type KeyVersion = `v${number}`;
export type Ciphertext = string & { readonly __brand: 'Ciphertext' };
export type BlindIndex = string & { readonly __brand: 'BlindIndex' };

@Injectable()
export class CryptoService {
  private readonly keys: ReadonlyMap<KeyVersion, Buffer>;
  private readonly activeVersion: KeyVersion;
  private readonly indexKey: Buffer;

  constructor(config: ConfigService<Env, true>) {
    // ENCRYPTION_KEYS="v2:<64 hex>,v1:<64 hex>"  ENCRYPTION_ACTIVE_KEY="v2"
    this.keys = new Map(
      config.get('ENCRYPTION_KEYS').split(',').map((pair) => {
        const [version, hex] = pair.split(':');
        if (!version || !hex || !/^v\d+$/.test(version) || hex.length !== 64) {
          throw new Error('ENCRYPTION_KEYS inválido');
        }
        return [version as KeyVersion, Buffer.from(hex, 'hex')] as const;
      }),
    );
    this.activeVersion = config.get('ENCRYPTION_ACTIVE_KEY');
    if (!this.keys.has(this.activeVersion)) throw new Error('Chave ativa não encontrada no keyring');
    this.indexKey = Buffer.from(config.get('BLIND_INDEX_KEY'), 'hex'); // chave SEPARADA
  }

  /** aad = contexto que amarra o ciphertext ao registro/campo (ex.: `user:${id}:cpf`) */
  encrypt(plain: string, aad: string): Ciphertext {
    const key = this.keys.get(this.activeVersion);
    if (!key) throw new Error('Chave ativa ausente');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [this.activeVersion, iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join(':') as Ciphertext;
  }

  decrypt(payload: Ciphertext, aad: string): string {
    const [version, iv, tag, enc] = payload.split(':');
    const key = version ? this.keys.get(version as KeyVersion) : undefined;
    if (!key || !iv || !tag || !enc) throw new Error('Ciphertext inválido ou chave desconhecida');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(enc, 'base64')), decipher.final()]).toString('utf8');
  }

  needsReencrypt(payload: Ciphertext): boolean {
    return !payload.startsWith(`${this.activeVersion}:`);
  }

  blindIndex(value: string, field: string): BlindIndex {
    return createHmac('sha256', this.indexKey).update(`${field}:${value}`).digest('hex') as BlindIndex;
  }

  hashToken(token: string): string {
    return createHmac('sha256', this.indexKey).update(`token:${token}`).digest('hex');
  }
}
```

Pontos importantes:
- **AAD** (additional authenticated data): amarra o ciphertext ao dono e ao campo. Se alguém copiar o `cpfEncrypted` do usuário A para a linha do usuário B no banco, a decifragem falha. Use `modelo:id:campo`. Para isso, o `id` precisa existir antes do insert: gere o UUID na aplicação.
- **IV aleatório de 12 bytes por operação.** Nunca reutilize um IV com a mesma chave.
- **Versão no prefixo** permite rotacionar a chave sem perder os dados antigos.
- As chaves vêm de um secret manager ou KMS e são validadas no boot pelo schema de env (`hardening.md`). Com KMS (AWS/GCP), prefira **envelope encryption**: uma data key cifrada pela master key do KMS, que nunca sai do KMS.

## 4. Blind index

Não dá para fazer `WHERE cpf = ?` numa coluna cifrada, porque cada cifragem gera um resultado diferente. O blind index resolve isso:

```typescript
const normalizeCpf = (v: string): string => v.replace(/\D/g, '');
const normalizeEmail = (v: string): string => v.trim().toLowerCase();

// login
const user = await prisma.user.findUnique({
  where: { emailHash: crypto.blindIndex(normalizeEmail(dto.email), 'email') },
});
```

- **Normalize antes** (minúsculas, sem pontuação); senão `a@x.com` e `A@x.com` viram índices diferentes.
- `@unique` no hash garante unicidade sem revelar o valor.
- Blind index só serve para **igualdade**. Busca parcial (`contains`) em dado sensível não é possível e, em geral, não deveria ser.
- Campos de baixa cardinalidade (sexo, UF) não devem ter blind index: com poucos valores possíveis, o índice revela o dado por frequência.

## 5. Modelagem no Prisma

Convenção de nomes explícita, para que a varredura e os revisores reconheçam o padrão:

```prisma
model User {
  id              String  @id @db.Uuid              // gerado na aplicação (necessário para o AAD)
  emailEncrypted  String
  emailHash       String  @unique                   // blind index
  passwordHash    String                            // argon2id
  cpfEncrypted    String?
  cpfHash         String? @unique
  phoneEncrypted  String?
  name            String                            // classificado como pessoal? cifre também, conforme a política
}

model SocialConnection {
  id                    String @id @db.Uuid
  userId                String @db.Uuid
  accessTokenEncrypted  String
  refreshTokenEncrypted String?
  expiresAt             DateTime
}

model ApiKey {
  id        String @id @db.Uuid
  userId    String @db.Uuid
  prefix    String            // 'fp_live_ab12' — visível, para o usuário identificar a chave
  keyHash   String @unique    // hash do token completo; o token só é mostrado uma vez
}
```

Regras:
- Coluna com dado sensível **em texto puro não existe**. Nomes como `cpf`, `email`, `phone`, `token`, `accessToken`, `secret` sem o sufixo `Encrypted`/`Hash` são achados da varredura.
- Colunas cifradas não entram em `@@index` (o índice não serviria para nada); indexe o `*Hash`.
- Migração de uma coluna em texto puro já existente: (1) criar `*Encrypted` + `*Hash`, (2) job em lotes cifrando e preenchendo, (3) código lendo só das novas colunas, (4) remover a coluna antiga, (5) **expurgar backups antigos conforme a política de retenção**, porque eles ainda contêm o texto puro.

## 6. Repositório: cifrar na escrita, decifrar só quando precisa

A cripto fica explícita no repositório, e não escondida. Assim ela é testável e fácil de enxergar na revisão.

```typescript
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: AppPrismaClient, private readonly crypto: CryptoService) {}

  async create(input: { email: string; passwordHash: string; cpf?: string }): Promise<{ id: UserId }> {
    const id = randomUUID() as UserId;
    const email = normalizeEmail(input.email);
    const cpf = input.cpf ? normalizeCpf(input.cpf) : undefined;
    await this.prisma.user.create({
      data: {
        id,
        emailEncrypted: this.crypto.encrypt(email, `user:${id}:email`),
        emailHash: this.crypto.blindIndex(email, 'email'),
        passwordHash: input.passwordHash,
        ...(cpf && {
          cpfEncrypted: this.crypto.encrypt(cpf, `user:${id}:cpf`),
          cpfHash: this.crypto.blindIndex(cpf, 'cpf'),
        }),
      },
    });
    return { id };
  }

  /** Só para casos que realmente precisam do valor (emissão de nota, envio de e-mail). */
  async getCpfForInvoice(userId: UserId): Promise<string | null> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { cpfEncrypted: true } });
    return u?.cpfEncrypted ? this.crypto.decrypt(u.cpfEncrypted as Ciphertext, `user:${userId}:cpf`) : null;
  }
}
```

- **Listagens e views padrão nunca decifram.** Os `select` de visualização não incluem colunas `*Encrypted`.
- Decifrar é uma operação com **motivo**: métodos nomeados pelo uso (`getCpfForInvoice`), e não um `getDecryptedUser` genérico.
- Acesso a dado sensível decifrado por admin/suporte gera **audit log** (quem, qual campo, de quem, por quê).
- Tokens OAuth: decifre só dentro do publisher, imediatamente antes da chamada externa. Nunca coloque o token decifrado em payload de job, cache ou log.

## 7. Resposta, logs e mascaramento

- Resposta de API mostra o dado **mascarado** por padrão: `***.***.***-12`, `j***@dominio.com`, `(**) *****-4321`. O valor completo só aparece em endpoint específico, com necessidade real, reautenticação quando fizer sentido e audit log.
- Mascaramento centralizado em `common/masking.ts` (funções puras, testadas) e usado pelos serializers.
- No Swagger, campos sensíveis de entrada são `writeOnly: true` e nunca aparecem em schemas de resposta (ver `documentacao.md`).
- Logs: `redact` do pino (ver `hardening.md`) inclui todos os campos da classificação. O `redact` não substitui a regra de nunca passar o dado ao logger.

## 8. Rotação de chaves

1. Gerar a chave nova, adicionar ao keyring como `v3` e tornar ativa (`ENCRYPTION_ACTIVE_KEY=v3`). As leituras de `v1`/`v2` continuam funcionando.
2. Job em lotes: para cada linha com `needsReencrypt`, decifrar com a chave antiga e cifrar com a nova (mesmo AAD), com `updateMany` com escopo e checagem de versão para não sobrescrever uma escrita concorrente.
3. Quando nenhuma linha usar mais a versão antiga, removê-la do keyring.
4. Chave comprometida: seguir os passos 1 a 3 com urgência, revisar o audit log e avaliar notificação à ANPD e aos titulares (LGPD art. 48).

Rotacionar a `BLIND_INDEX_KEY` exige recalcular todos os `*Hash`, e isso só é possível decifrando os valores. Portanto, planeje essa rotação como uma migração.

## 9. Em trânsito e em outros lugares

- `DATABASE_URL` com `sslmode=require` (ou `verify-full`); Redis com TLS (`rediss://`) e senha.
- Backups e snapshots com cifra do provedor habilitada e acesso restrito.
- **Payload de job, cache e mensagens de fila nunca contêm dado sensível decifrado.** Use apenas IDs.
- Uploads com dados pessoais (documentos) em bucket privado com SSE e URLs assinadas de curta duração.
- Exportações (CSV para o cliente) geradas sob demanda, com expiração curta e audit log.

## 10. Testes

```typescript
describe('CryptoService', () => {
  it('roundtrip com mesmo AAD', () => {
    const c = crypto.encrypt('123.456.789-00', 'user:1:cpf');
    expect(crypto.decrypt(c, 'user:1:cpf')).toBe('123.456.789-00');
  });
  it('mesmo valor gera ciphertexts diferentes (IV aleatório)', () => {
    expect(crypto.encrypt('x', 'a')).not.toBe(crypto.encrypt('x', 'a'));
  });
  it('AAD diferente falha (ciphertext copiado para outro registro)', () => {
    const c = crypto.encrypt('x', 'user:1:cpf');
    expect(() => crypto.decrypt(c, 'user:2:cpf')).toThrow();
  });
  it('ciphertext adulterado falha', () => {
    const c = crypto.encrypt('x', 'a');
    const parts = c.split(':');
    const tampered = [parts[0], parts[1], parts[2], Buffer.from('lixo').toString('base64')].join(':') as Ciphertext;
    expect(() => crypto.decrypt(tampered, 'a')).toThrow();
  });
  it('decifra versão antiga após rotação', () => { /* keyring com v1 e v2, ativa v2 */ });
  it('blind index é determinístico e separado por campo', () => {
    expect(crypto.blindIndex('a', 'email')).toBe(crypto.blindIndex('a', 'email'));
    expect(crypto.blindIndex('a', 'email')).not.toBe(crypto.blindIndex('a', 'cpf'));
  });
});
```

Integração (banco real):
```typescript
it('CPF não fica em texto puro no banco', async () => {
  const { id } = await usersRepo.create({ email: 'a@t.dev', passwordHash: 'h', cpf: '12345678900' });
  const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`SELECT * FROM "User" WHERE id = ${id}::uuid`;
  expect(JSON.stringify(rows)).not.toMatch(/12345678900|a@t\.dev/);
});
```

E2E: nenhuma resposta contém o valor completo (`expect(JSON.stringify(res.body)).not.toMatch(/12345678900/)`), e o endpoint de valor completo exige a permissão certa e gera audit log.
