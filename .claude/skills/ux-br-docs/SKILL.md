---
name: ux-br-docs
description: Reúne fatos de fontes oficiais sobre UX de formulários, mensagens de erro, estados vazios e confirmação de ação destrutiva (Nielsen Norman Group), formatos pt-BR (CPF, CNPJ, CEP, telefone, R$, data) e informação de preço, cancelamento e arrependimento no CDC, com o que o SIL já segue e o que falta. Usar ao criar ou revisar formulário, tela de erro, estado vazio, diálogo de confirmação, tela de preço ou checkout, campo CPF/CNPJ ou formato de número e moeda. Layout e espaçamento ficam em ui-responsivo-docs; LGPD em lgpd-docs. Não é parecer jurídico.
---

# ux-br-docs (UX global + público brasileiro, só de fonte oficial)

Lido em 2026-11-30. Leia só a referência da tarefa; cada arquivo traz URL e data no topo.
Se a decisão é de negócio ou de lei, escreva "confirmar com advogado" e não decida no código.

| Tarefa | Referência |
|---|---|
| Heurísticas, desenho de formulário, linguagem simples, rótulo e placeholder | references/heuristicas-e-formularios.md |
| Mensagem de erro, estado vazio e de carga, confirmação e desfazer | references/erros-estados-e-confirmacao.md |
| CPF, CNPJ (alfanumérico), CEP, telefone, R$, data, i18n dos 7 idiomas | references/formatos-pt-br.md |
| Preço, prazo de cancelamento, arrependimento, Pix e boleto, padrão enganoso | references/preco-cancelamento-e-consumidor.md |
| Cor para orientar o usuário (artigo de blog, não oficial) | references/cor-e-navegacao.md |

## 10 armadilhas

1. Placeholder no lugar do rótulo: a NN/g diz que causa "muitos problemas de usabilidade"; rótulo visível, e a regra de formato escrita antes. https://www.nngroup.com/articles/web-form-design/
2. Validar antes de o usuário sair do campo interrompe a digitação; valide ao sair (inline) e mantenha o texto digitado. https://www.nngroup.com/articles/errors-forms-design-guidelines/ (diretrizes 1 e 7)
3. Erro só no resumo do topo, só em tooltip ou só em cor: ponha o texto ao lado do campo, com ícone, e use resumo só como complemento. https://www.nngroup.com/articles/errors-forms-design-guidelines/ (3, 5, 8, 9)
4. "Tem certeza? Sim/Não": o usuário clica sim por reflexo; use botão com o resultado ("Excluir link", "Manter") e foco na ação segura. https://www.nngroup.com/articles/confirmation-dialog/
5. Estado vazio sem caminho: diga o que a tela faz e dê o botão da primeira tarefa; não mostre "nenhum registro" enquanto carrega. https://www.nngroup.com/articles/empty-state-interface-design/
6. Preço ou condição escondida até o pagamento: o CDC exige informação clara, precisa, ostensiva e em português sobre preço (art. 31) e sobre tributos e preço (art. 6, III). https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm
7. Esquecer o arrependimento de 7 dias na compra fora do estabelecimento (art. 49) e o dever de explicá-lo no mesmo meio (Decreto 7.962/2013, art. 5, conforme resumo): se se aplica ao SIL é "confirmar com advogado". https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm
8. Valor sem "R$" antes ou com ponto decimal: a lei manda "R$" antes e vírgula depois da unidade (Lei 9.069/1995, art. 1, §1 e §2). https://www.planalto.gov.br/ccivil_03/leis/l9069.htm
9. Validar CNPJ só com 14 dígitos numéricos: o CNPJ alfanumérico (IN RFB 2.229/2024) tem letras nas 12 primeiras posições e dois dígitos verificadores numéricos; os atuais não mudam. https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2024/outubro/cnpj-tera-letras-e-numeros-a-partir-de-julho-de-2026
10. Padrão enganoso (opção pré-marcada, cancelar mais difícil que assinar, urgência falsa): a Senacon trata dark patterns como violação de transparência e boa-fé (Nota Técnica 14/2026, item 6.6 e nota 14); não há guia da Senacon só de interface de checkout. https://www.gov.br/mj/pt-br/assuntos/seus-direitos/consumidor/defesadoconsumidor/Biblioteca/notas-juridicas-upload/nota-tecnica-2026/2026/nota-tecnica-no-14_2026_cgemm_dpdc_senacon_mj.pdf/@@download/file

## No SIL (conferido em `packages/frontend` e `packages/backend`, 2026-11-30)

Já segue o padrão:
- Cadastro (`components/auth/register-form.tsx`): `noValidate`, rótulo por campo (`FormLabel`), `FormMessage` com `aria-invalid` e `aria-describedby` (`ui/form.tsx:119-120`), `autoComplete`, mensagens do Zod em pt via `Auth.register.*`, regras de senha mostradas antes do erro e medidor de força.
- `ui/confirm-dialog.tsx`: foco inicial no Cancelar, botão com rótulo passado pelo chamador, variante `destructive`.
- `ui/load-error.tsx` com "Tentar de novo"; `Pricing.empty` e `Pricing.loadError` separados do estado de carga (`role="status"`).
- Preço: `pricing-matrix.tsx` mostra valor com `Intl.NumberFormat(locale, { style: "currency", currency: "BRL" })`, "/mês" ou "/ano", economia do plano anual e a nota "Valores em reais (BRL), cobrados em reais." antes do botão "Assinar".
- 7 idiomas (`i18n/config.ts`: pt, en, es, zh, ja, ko, ar; padrão pt; ar é RTL).

Falta ou diverge:
- Nenhuma validação ou campo de CPF/CNPJ: `grep -i "cpf|cnpj"` no frontend dá zero; no backend só um comentário em `global-exception.filter.ts:242`. O Checkout da Stripe é hospedado e o SIL não passa `tax_id_collection` nem `payment_method_types` (`payments/providers/stripe.provider.ts:67-82`); logo CPF/CNPJ só apareceria se a Stripe o pedisse.
- Prazo de cancelamento e arrependimento não aparecem antes do pagamento: nem em `pricing-matrix.tsx`, nem em `settings/billing-page.tsx`, nem em `messages/pt.json` (grep de arrependimento, reembolso, estorno: zero). A única frase está em `app/terms/page.tsx:47` ("pode cancelar a qualquer momento; o acesso permanece até o fim do período já pago"), em texto fixo.
- A frase dos termos fala em cobrança recorrente, mas o provedor cria `mode: 'payment'` (avulsa, `stripe.provider.ts:69`) e o catálogo de regras marca BR-PAY-019 (upgrade, downgrade, cancelamento) e BR-PAY-012 (estorno) como "ausente". Não há botão de cancelar em `billing-page.tsx`. Confirmar com advogado e com o dono antes de mexer no texto.
- `billing-page.tsx` está fora do i18n: textos fixos em pt ("Assinar", "Redirecionando...", `CHECKOUT_STATUS_MESSAGE`) e `Intl.NumberFormat("pt-BR", ...)` fixo; as outras 6 línguas veem português nessa tela.
- Validação de formulário no envio (o `useForm` do cadastro não define `mode`, então vale o padrão do React Hook Form: valida ao enviar e revalida ao digitar); a diretriz da NN/g é validar ao sair do campo.
- Grafia: `Auth.common.email` é "Email" e outras frases usam "e-mail" (`pt.json`).
- `ConfirmDialog` não oferece desfazer nem digitar para confirmar; o texto da consequência vem de cada chamador (não conferi todos).
- `docs/FRONTEND_UI.md` cobre layout e acessibilidade; não trata formatos pt-BR, CPF nem texto de preço.

## Não verificado
- GOV.BR Design System (gov.br/ds): as páginas de componente são renderizadas por script e o WebFetch devolveu só o título. O pouco que entrou (mensagem com 4 finalidades: erro, sucesso, alerta, informação; feedback visual imediato no campo) veio de resumo de busca da página `gov.br/ds/components/input`, sem leitura direta. Não há padrão de CPF lido.
- Guia de Linguagem Simples federal: a Lei 15.263/2025 foi lida (vale para a administração pública, não para empresa privada); o guia do portal gov.br não foi lido (a subpágina devolveu 404).
- Máscara do CPF (000.000.000-00), formato do telefone (Anatel, só por resumo de busca; página bloqueada por anti-spam) e data dd/mm/aaaa (Manual de Redação do Itamaraty, bloqueado): sem leitura direta de fonte oficial.
- Se Pix ou boleto estão ligados na conta Stripe do SIL (decisão do painel, não do código).
- Texto literal do Decreto 7.962/2013 (o WebFetch devolveu só resumo); se o arrependimento se aplica a assinatura de software do SIL, e o prazo de reembolso: confirmar com advogado.
- Qualquer guia da ANPD ou da Senacon só sobre padrões enganosos em interface: não achei página oficial dedicada.
