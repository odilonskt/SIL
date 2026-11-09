-- #76: User.email passa a ser gravado sempre em minúsculas e sem espaços nas pontas (normalizeEmail no código).
-- Só dados. Se dois usuários colidirem depois da normalização, aborta sem alterar nada e informa só a quantidade:
-- um humano resolve as duplicatas antes de reaplicar (openspec/changes/add-email-verification/design.md).
DO $$
DECLARE
  colisoes integer;
BEGIN
  SELECT count(*) INTO colisoes
  FROM (SELECT 1 FROM "User" GROUP BY lower(trim(email)) HAVING count(*) > 1) AS grupos;
  IF colisoes > 0 THEN
    RAISE EXCEPTION 'normalize_user_email: % e-mail(s) colidem sem diferença de caixa; resolva antes de migrar', colisoes;
  END IF;
END $$;

UPDATE "User" SET email = lower(trim(email)) WHERE email <> lower(trim(email));
