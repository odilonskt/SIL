# Preço, cancelamento, arrependimento, Pix e boleto, padrão enganoso

Não é parecer jurídico. Onde a decisão é de negócio ou de advogado: "confirmar com advogado".

Fontes (lidas em 2026-11-30, via WebFetch):
- https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm (CDC, Lei 8.078/1990; texto compilado, citações literais devolvidas pela leitura)
- https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm (Decreto 7.962/2013; só resumo, o literal veio bloqueado)
- https://docs.stripe.com/payments/pix e https://docs.stripe.com/payments/boleto (documentação oficial da Stripe, em pt)
- https://www.gov.br/mj/pt-br/assuntos/seus-direitos/consumidor/defesadoconsumidor/Biblioteca/notas-juridicas-upload/nota-tecnica-2026/2026/nota-tecnica-no-14_2026_cgemm_dpdc_senacon_mj.pdf/@@download/file (Senacon, Nota Técnica 14/2026, assinada em 17/04/2026; PDF extraído com pdftotext)
- https://www.gov.br/governodigital/pt-br/privacidade-e-seguranca/ppsi-2.0/arquivos/guia-sobre-privacidade-desde-a-concepcao-e-por-padrao-v1-1-310826.pdf (Guia PPSI 2.0, versão 1.0 de 31/08/2026)
- https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/IV_RequisitosMinimosparaExperienciadoUsuario.pdf (Banco Central, versão 7.3, dez/2025; a 7.4 vale a partir de 01/03/2027)

## CDC (Lei 8.078/1990)
- Art. 6, III: informação "adequada e clara" sobre produtos e serviços, com especificação correta de quantidade, características, composição, qualidade, tributos incidentes e preço, e riscos.
- Art. 6, IV: proteção contra publicidade enganosa e abusiva, métodos comerciais coercitivos ou desleais, práticas e cláusulas abusivas.
- Art. 31, caput: a oferta e a apresentação devem assegurar informações "corretas, claras, precisas, ostensivas e em língua portuguesa" sobre características, qualidades, quantidade, composição, preço, garantia, prazos de validade e origem, e riscos.
- Art. 49, caput: o consumidor pode desistir do contrato em 7 dias, a contar da assinatura ou do recebimento do produto ou serviço, quando a contratação ocorrer fora do estabelecimento comercial, "especialmente por telefone ou a domicílio". Parágrafo único: valores pagos no prazo de reflexão são devolvidos de imediato, com atualização monetária.
- Se a compra pela internet entra em "fora do estabelecimento" para o SIL, e como o prazo conta para assinatura de software: confirmar com advogado.

## Decreto 7.962/2013 (comércio eletrônico; só resumo)
- Art. 2: o site deve mostrar com destaque nome e CNPJ do fornecedor, contatos, características essenciais, custos adicionais e condições da oferta.
- Art. 4: resumo do contrato antes da contratação, meio de corrigir erro antes de finalizar, confirmação imediata do pedido, contrato salvável, atendimento eletrônico eficaz.
- Art. 5: explicar de forma clara e ostensiva como exercer o arrependimento, de preferência pelo mesmo meio da compra; a administradora do cartão deve ser avisada; confirmar o recebimento do pedido de desistência. Texto literal e aplicação ao SIL: confirmar com advogado.

## Pix e boleto (Stripe, docs.stripe.com)
- Pix: tempo real, só BRL, cliente no Brasil; mínimo R$ 0,50; reembolso total ou parcial em até 90 dias, sem cancelar o reembolso; QR code ou chave copia e cola; checkout fica aberto enquanto o cliente paga no app do banco; recibos em português trazem o IOF quando há compra internacional. Pagamento recorrente exige Pix Automático, em que o cliente autoriza no app do banco.
- Boleto: só BRL, só conta e cliente no Brasil; mín. R$ 5,00, máx. R$ 49.999,99; o cliente informa contato e documento fiscal (tax ID); o voucher expira em 3 dias por padrão (configurável de 0 a 60); confirmação assíncrona, normalmente no dia útil seguinte; sem reembolso nem contestação pela Stripe. O cliente precisa ver o prazo do boleto e que o acesso só libera após a confirmação.
- Banco Central: os "Requisitos mínimos para a experiência do usuário" do Pix valem para aplicativos de pessoas naturais dos PSPs (pagador e recebedor), não para o checkout de um SaaS; não os use como regra do SIL.

## Padrão enganoso (dark patterns)
- Senacon, Nota Técnica 14/2026, item 6.6: dark patterns são padrões de interface aptos a induzir comportamentos, condicionar escolhas ou manipular o consentimento; em vulnerabilidade acentuada (crianças e adolescentes) ganham relevância jurídica pelos deveres de transparência, boa-fé e lealdade. A nota 14 cita Miragem: violação do dever de transparência e da boa-fé objetiva (CDC, art. 4, III). O assunto da nota é plataformas digitais e menores; é fonte indireta para checkout.
- Guia PPSI 2.0, seção 2.6 (Visibilidade e transparência): evitar padrões obscuros que induzam o titular a decisões prejudiciais à sua privacidade. É guia do governo federal, não norma para empresa.
- Não achei guia oficial da Senacon ou da ANPD dedicado a padrões enganosos em interface (a busca deu só material de terceiros, como o Idec).
- Práticas a evitar por prudência: opção paga pré-marcada, cobrança por consentimento escondido, cancelar bem mais difícil que assinar, urgência falsa, botão de recusar disfarçado. Classificação legal: confirmar com advogado.

## No SIL
- Preço antes do pagamento: `components/pricing/pricing-matrix.tsx` mostra valor em R$, "/mês" ou "/ano", economia do anual e a nota de moeda ("Valores em reais (BRL), cobrados em reais."); o botão "Assinar" leva a `/register?plan=...`. `settings/billing-page.tsx` mostra `formatCentsToBRL(plan.priceInCents)` (linha 223) e chama `/payments/checkout`, que abre o Checkout hospedado da Stripe.
- Prazo de cancelamento e arrependimento antes do pagamento: não aparecem na tabela de preços nem em `billing-page.tsx`; grep em `messages/pt.json` por arrependimento, reembolso, estorno e cancel* dá zero resultado útil. Só `app/terms/page.tsx:47`: "Planos pagos são cobrados de forma recorrente conforme o ciclo escolhido [...] Você pode cancelar sua assinatura a qualquer momento; o acesso aos recursos do plano permanece até o fim do período já pago."
- Divergência no código: o provedor usa Checkout Session `mode: 'payment'` (avulsa, `stripe.provider.ts:69`); não há tela de cancelar em `billing-page.tsx`; as regras BR-PAY-019 (cancelamento) e BR-PAY-012 (estorno) estão "ausente" em `docs/business-rules/BUSINESS_RULES_CATALOG.md`. Antes de a tela prometer cancelamento ou reembolso: decisão do dono e confirmar com advogado.
- Pix e boleto: o SIL não passa `payment_method_types` (a Stripe decide pelas configurações do painel); não confirmo se Pix ou boleto estão ligados. Nenhuma tela do SIL menciona Pix ou boleto nas mensagens pt.
- Textos de estado do pagamento em `billing-page.tsx` ("Pagamento aprovado! Seu plano deve atualizar em instantes.", "Pagamento pendente de confirmação.", "O pagamento não foi concluído.") são fixos em pt, fora do i18n.

## Não verificado
- Se o SIL (assinatura de software vendida online) está sujeito ao art. 49 e ao Decreto 7.962/2013, e qual prazo e política de reembolso adotar: confirmar com advogado.
- Texto literal do Decreto 7.962/2013 (arts. 2, 4 e 5): só resumo.
- Se Pix ou boleto estão ativos na conta Stripe; se o SIL passará a cobrar recorrente (Pix Automático) ou manterá pagamento avulso.
- Norma ou guia oficial só de padrões enganosos em checkout.
