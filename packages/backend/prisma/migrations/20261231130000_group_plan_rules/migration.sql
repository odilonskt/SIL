-- Regras dos planos por grupos pedidas pelo dono em 2026-12-31. Quantidades de bots e de monitor são PROVISÓRIAS.
-- Só mexe em planos que já existem: banco sem as linhas GRUPOS_* (ainda sem seed) não ganha plano nenhum.
UPDATE "Plan" SET "maxActiveBots" = 5 WHERE "tier" = 'GRUPOS_PRO';
UPDATE "Plan" SET "maxActiveBots" = 10, "maxMonitors" = 1, "maxMonitorSources" = 5 WHERE "tier" = 'GRUPOS_MASTER';

-- Anual = 12 mensalidades com 30% de desconto, copiando as demais colunas do mensal.
INSERT INTO "Plan"
SELECT (jsonb_populate_record(p, jsonb_build_object(
    'id', gen_random_uuid()::text,
    'billingCycle', 'YEARLY',
    'priceInCents', round(p."priceInCents" * 12 * 0.7)::int,
    'createdAt', now()
))).*
FROM "Plan" p
WHERE p."tier"::text LIKE 'GRUPOS\_%' AND p."billingCycle" = 'MONTHLY'
ON CONFLICT ("tier", "billingCycle") DO NOTHING;

INSERT INTO "PlanPrice" ("id", "planId", "currency", "amountMinor", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", 'brl', "priceInCents", now(), now()
FROM "Plan"
WHERE "tier"::text LIKE 'GRUPOS\_%' AND "billingCycle" = 'YEARLY'
ON CONFLICT ("planId", "currency") DO NOTHING;
