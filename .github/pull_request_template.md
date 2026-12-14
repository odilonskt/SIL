## O que mudou
<!-- Lista curta, em linguagem simples. -->

## Por que mudou
<!-- Problema, issue (#n) ou decisão que motivou. -->

## Onde
<!-- Arquivos/módulos principais e o que cada um passou a fazer. -->

## Para que serve
<!-- O que o usuário ou o time ganha. -->

## Antes / Depois
<!-- UI: capturas antes e depois. Backend: comportamento antes e depois (request/resposta, log). -->

## Resultado
- Verificado: <!-- type-check, testes (nº), navegador -->
- Não verificado: <!-- o que ficou de fora e por quê -->

## Riscos e rollback

## Validação e segurança
- [ ] Critérios de aceite da issue verificados pelo "Como validar"
- [ ] Entrada validada no servidor (DTO/Zod), erro 400 testado
- [ ] Papel e ownership no servidor (`where: { userId }`)
- [ ] Sem segredo em código, log ou descrição do PR
- [ ] Rate limit definido ou herdado do global
- [ ] Dados pessoais conforme LGPD
- [ ] URL do usuário passa pela guarda de saída (SSRF)
- [ ] IA (se houver): texto do usuário saneado, saída validada, limite de tokens e cota, falha do provedor tratada

## Issues
Use `Refs #N`, nunca `Closes`/`Fixes`/`Resolves`.
