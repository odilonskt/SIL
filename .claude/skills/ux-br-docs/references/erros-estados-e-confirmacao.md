# Erros, estados vazios e confirmação de ação destrutiva

Fontes (lidas em 2026-11-30, via WebFetch com resumo de modelo):
- https://www.nngroup.com/articles/errors-forms-design-guidelines/ (publicado em 03/02/2019, revisado em 12/12/2024)
- https://www.nngroup.com/articles/empty-state-interface-design/ (19/09/2021)
- https://www.nngroup.com/articles/confirmation-dialog/ (Jakob Nielsen, 18/02/2018; página indica revisão em 07/08/2026)

## Erros em formulário: 10 diretrizes (NN/g)
1. Validação inline sempre que der: confira o campo ao terminar e mostre o indicador perto. 2. Mostre sucesso em campo complexo (medidor de senha, disponibilidade).
3. Mensagem junto do campo, específica, educada e construtiva. 4. Cor convencional (vermelho erro, laranja ou amarelo aviso, verde ou azul sucesso).
5. Ícone além da cor. 6. Modal só com parcimônia. 7. Não valide antes de o campo estar completo. 8. Resumo no topo nunca como única indicação.
9. Não use tooltip para erro. 10. Erro repetido é problema de desenho: melhore a mensagem e ofereça contato de suporte.

## Estado vazio: 3 funções (NN/g)
- Comunicar o estado do sistema: não mostrar "sem registros" enquanto ainda carrega.
- Dar pistas de aprendizado: dizer o que o recurso faz e como começar.
- Dar caminho direto para a tarefa-chave: botão ou link ("Criar", "Saiba mais"), não só texto.

## Confirmação (Nielsen)
- Só para ação grave ou irreversível; ação rotineira com confirmação treina o clique automático.
- Evite "Tem certeza?". Reafirme o pedido e diga o efeito. Botões com o resultado ("Excluir arquivo" e "Manter arquivo"), sem Sim como padrão.
- Para o caso raro e mais perigoso: passo extra (digitar uma palavra).
- Melhor que confirmar: oferecer desfazer, por exemplo guardar o item excluído por um tempo.

## No SIL
- `ui/confirm-dialog.tsx`: foco inicial em Cancelar, `destructive` muda a variante, `confirmLabel` e `description` vêm do chamador. Falta desfazer e digitar para confirmar; checar se cada chamador usa rótulo com o resultado.
- `ui/load-error.tsx` (mensagem + "Tentar de novo"), usado em `pricing-matrix.tsx`; carga mostra "…" com `role="status"`, e o vazio tem texto próprio (`Pricing.empty`: "Nenhum plano disponível no momento.").
- `Activity.empty`: "Sua atividade vai aparecer aqui assim que você gerar links, publicar posts ou criar campanhas." (dá pista de aprendizado; não conferi se há botão).
- `ui/form.tsx`: `FormMessage` ao lado do campo com `aria-invalid` e `aria-describedby`; validação no envio (padrão do React Hook Form, sem `mode` definido no cadastro). Fonte de mensagem de login: "Credenciais inválidas" (genérica de propósito).
- `billing-page.tsx`: erros de checkout ("Erro ao iniciar o checkout") em texto fixo, fora do i18n.

## Não verificado
- Todos os chamadores de `ConfirmDialog` e todas as telas vazias.
- Comportamento em leitor de tela (só há teste axe em jsdom, sem contraste; ver `docs/FRONTEND_UI.md`).
