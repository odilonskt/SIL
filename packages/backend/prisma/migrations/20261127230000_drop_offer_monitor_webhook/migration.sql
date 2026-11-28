-- O webhook do Omni foi removido: a leitura de grupos passou a vir da sessão Baileys do usuário. A tabela guardava só o
-- segredo de assinatura (cifrado) de cada endpoint; nada mais depende dela. Apaga os segredos (LGPD: menos dado guardado).
-- DROP TABLE remove também o índice único e a chave estrangeira para "User".
DROP TABLE "OfferMonitorWebhook";
