-- ChannelSignature é amarrada a UMA connectionId específica OU a UMA platform
-- inteira, nunca as duas nem nenhuma (design.md D4). O service já valida
-- isso antes de escrever; este CHECK é defesa em profundidade contra
-- qualquer escrita que não passe pelo service (migração manual, script, etc).
ALTER TABLE "ChannelSignature"
  ADD CONSTRAINT "ChannelSignature_target_check"
  CHECK (
    ("connectionId" IS NOT NULL AND "platform" IS NULL)
    OR
    ("connectionId" IS NULL AND "platform" IS NOT NULL)
  );
