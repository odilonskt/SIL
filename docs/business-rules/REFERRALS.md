# Indicação (BR-REF)

Usuário indica outro pelo link `…/register?ref=CODIGO`; o indicado ganha desconto na **primeira** compra; o
indicador só vê contagens. O SIL **não paga comissão nem recompensa** ao indicador (indicação com comissão é v3,
#178, decisão pendente).

Endpoints, regras e limites do v1 estão em [../AFFILIATE_COUPONS.md](../AFFILIATE_COUPONS.md#indicação); aqui ficam
IDs, evidência e o que diverge. Código: `modules/referrals/`, `payments/payments.service.ts`. Modelos:
`ReferralCode`, `ReferralSignup`, `ReferralConversion` (`prisma/schema.prisma:393-430`).

## Regras críticas (forma completa)

### BR-REF-001 — Desconto só no servidor, só na primeira compra do indicado

- **Domínio:** Indicação · **Tipo:** comercial (percentual) + técnica · **Status:** implementada · **Prioridade:** P0
- **Descrição:** o checkout aplica `REFERRAL_DISCOUNT_PERCENT` (padrão 10, de 1 a 50, inteiro) sobre o preço do
  plano, em centavos arredondados para baixo, se o usuário tem `ReferralSignup`, nenhuma conversão e nenhum
  pagamento `CONFIRMED` anterior.
- **Objetivo de negócio:** incentivo de aquisição sem abrir brecha para desconto recorrente.
- **Ator:** usuário indicado no checkout.
- **Validações obrigatórias:** tudo calculado no servidor; nada do cliente altera o valor; preferência do Mercado Pago
  expira em ~60 min para o link com desconto não ser reaproveitado.
- **Fluxos alternativos:** sem indicação, ou já converteu, ou já pagou → desconto 0.
- **Restrições/exceções (aceitas no v1):** dois checkouts pagos dentro da janela de 60 min recebem os dois o desconto
  (só uma conversão; o segundo é auditado); auto-indicação por conta descartável funciona.
- **Impacto no banco:** leitura de `ReferralSignup`, `ReferralConversion`, `Payment`.
- **Impacto na API:** `POST /payments/checkout` (Mercado Pago e Stripe).
- **Evidência:** `referrals/referrals.service.ts:69-99`; `config/env.schema.ts:28-37`; `payments/payments.service.ts:144`.
- **Cenários de teste:** existentes `referrals.service.spec.ts:132-163`; `payments.referral.spec.ts:60-107`;
  `affiliate-coupons.realdb.qa.spec.ts:168` (só roda com `QA_REAL_DB_URL`).

### BR-REF-002 — Conversão registrada uma vez por indicado

- **Domínio:** Indicação · **Tipo:** técnica · **Status:** parcial · **Prioridade:** P1 · **Candidata a OpenSpec**
- **Descrição:** pagamento aprovado do indicado grava uma `ReferralConversion` (upsert por `paymentId`, unique em
  `referredUserId`); valor pago abaixo do preço sem indicação válida grava `AuditLog REFERRAL_DISCOUNT_REUSED` e não
  cria conversão (o plano é ativado mesmo assim).
- **Lacunas:** pagamento pelo **Stripe** aplica o desconto mas **não registra conversão nem auditoria**
  (`payments.service.ts:209-266`); estorno não reverte a conversão; conversão depende do webhook do Mercado Pago, que
  hoje perde aprovações de Pix/boleto (BR-PAY-005).
- **Evidência:** `payments.service.ts:309-315`; `referrals/referrals.service.ts:101-182`.
- **Cenários de teste:** existentes `referrals.service.spec.ts:183-242`; `payments.referral.spec.ts:136-220`.
  Faltam: pagamento Stripe com desconto → 1 conversão; estorno → conversão revertida (se decidido).

## Demais regras (forma compacta)

| ID | Nome | Status | Prior. | Regra / comportamento | Evidência | Testes |
|---|---|---|---|---|---|---|
| BR-REF-003 | Código de indicação | implementada | P2 | 8 caracteres de `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (`crypto.randomInt`), maiúsculos, único; criado ao abrir `GET /referrals/me`, até 5 tentativas | `referrals/referral-code.util.ts:4-14`; `referrals.service.ts:21-43` | `referrals.service.spec.ts:25-72` |
| BR-REF-004 | Validação pública sem enumeração | implementada | P1 | `GET /referrals/validate` público, 10/min por IP, mesma resposta para inexistente e inativo, não revela o dono. Sem `TRUST_PROXY_HOPS` vira balde único do proxy | `referrals.controller.ts:21-26`; `referrals.service.ts:60-67` | `referrals.controller.spec.ts:19-37`; `referrals.service.spec.ts:103,113` |
| BR-REF-005 | Captura no cadastro | parcial | P2 | `ref` opcional; inexistente, inativo ou próprio é ignorado sem erro. A checagem de auto-indicação compara com o usuário recém-criado, que ainda não tem código: na prática não barra nada | `auth/auth.service.ts:186,197-215`; `auth/dto/register.dto.ts:18-19` | `auth.service.spec.ts:312-348` |
| BR-REF-006 | OAuth não captura `ref` | implementada (limite) | P3 | Cadastro por Google/Microsoft/Meta não cria `ReferralSignup` | `auth/auth.service.ts:217-274` | `auth.service.spec.ts:356` |
| BR-REF-007 | Sem recompensa ao indicador | implementada | P1 | Indicador só vê código, link e contagens | `referrals.service.ts:45-58` | `referrals.service.spec.ts:81` |

## Dúvidas para decisão humana

- Percentual do desconto (hoje 10 por padrão, até 50 por variável de ambiente).
- O indicador vai ganhar algo? Quando e quanto? (hoje nada)
- A exposição a auto-indicação e desconto duplo (dentro de 60 min) é aceitável?
- Estorno reverte a conversão?
- Termos e privacidade ainda não cobrem indicação nem cupons (pendência já anotada em `AFFILIATE_COUPONS.md`).
