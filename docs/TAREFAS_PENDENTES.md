# Tarefas pendentes

Levantadas em 30/12/2026, a partir de uma varredura de segurança por leitura de código e das entregas do mesmo dia
(Mercado Pago e tela de preços). O repositório é público: cada item diz o que fazer, sem o passo a passo da falha.
**[HUMANO]** exige decisão ou acesso do dono.

## Antes do próximo release para a `main`

- [ ] **[HUMANO]** Cadastrar `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` e `PAYMENT_ALERT_EMAIL` no
      cofre de segredos de produção.
- [ ] **[HUMANO]** Concluir a seção "Segredos" do [GO_LIVE.md](GO_LIVE.md).

## Segurança: prioridade alta

- [ ] Aplicar o bloqueio de conta desativada em todas as formas de acesso, inclusive chaves de API (`BR-USER-004`,
      change `enforce-account-deactivation`).
- [ ] **[HUMANO]** Decidir a regra de estorno com renovações acumuladas e implementar (`BR-PAY-012`).

## Segurança: prioridade média e baixa

- [ ] Endurecer a configuração do 2FA (change `harden-two-factor`).
- [ ] Definir limite de requisições próprio nas rotas de 2FA.
- [ ] **[HUMANO]** Revisar o fluxo de verificação de e-mail no cadastro.
- [ ] Restringir o formato do endereço de imagem aceito nos posts.
- [ ] **[HUMANO]** Decidir o limite de chaves de API por conta e como a cota é contada (`BR-PAY-015`, `BR-USER-005`).

## Pipeline e dependências

- [ ] Adicionar verificação de segredos no CI (ex.: `gitleaks`), no começo sem bloquear o merge.
- [ ] Adicionar verificação da imagem Docker no CI (ex.: `trivy`), no começo sem bloquear o merge.
- [ ] Atualizar as dependências apontadas pelo Dependabot.
- [ ] **[HUMANO]** Decidir quando a CSP do frontend sai do modo `Report-Only`.

## Ainda não verificado

- [ ] Segunda varredura: composer, campanhas, suporte, modelos de bot, canvas e ferramentas do chatbot.
- [ ] Dados pessoais em logs, retenção e exclusão (`lgpd-docs`).
- [ ] Teste dinâmico com o app rodando (agente `pentest`, só em ambiente próprio).

## Tela de preços

- [ ] Filtrar os planos por ciclo (mensal ou anual) no back-end.
- [ ] Calcular no back-end o preço "a partir de" mostrado na página inicial.
- [ ] Conferir a tela em árabe (RTL) e com leitor de tela.

## Privacidade, Termos e FAQ (levantado em 31/12/2026)

- [ ] **[HUMANO]** Preencher os campos `[a definir]` de `/privacy`
      (`packages/frontend/src/app/privacy/page.tsx`): controlador, CNPJ ou CPF, endereço, encarregado, e-mail de
      privacidade, provedor de e-mail, fundamento da transferência internacional e prazos de guarda. Repetir em
      [LGPD.md](LGPD.md), que também não diz quem comunica incidentes. Os valores vêm do dono: não inventar.
- [ ] **[HUMANO]** Preencher os `[a definir]` de `/terms` (`packages/frontend/src/app/terms/page.tsx`): identificação,
      e-mail de contato e política de reembolso.
- [ ] **[HUMANO]** Alinhar o que dizemos sobre grupos de WhatsApp. A FAQ da home (`packages/frontend/messages/*.json`,
      pergunta "Posso publicar no Telegram e no WhatsApp?") diz que não oferecemos publicação nem monitoramento em
      grupos. A página `content/docs/canais-sociais.mdx`, a tela do WhatsApp por QR Code e o `CLAUDE.md` tratam o
      recurso como existente (não oficial, com aceite de risco). Confirmar com o dono e corrigir o lado errado; a FAQ
      existe nos 7 idiomas e também alimenta os dados estruturados (`FAQPage`) da home.
