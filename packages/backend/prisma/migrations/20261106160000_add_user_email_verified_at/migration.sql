-- fix-oauth-account-takeover: marca quando o e-mail de um usuário foi
-- comprovado (provedor OAuth que afirma e-mail verificado, ou primeira
-- redefinição de senha pelo link enviado à caixa de entrada). Nullable,
-- sem default e sem backfill: nenhum usuário existente é marcado como
-- verificado retroativamente (ver design.md da change).
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);
