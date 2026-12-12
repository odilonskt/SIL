## Why

Quem divulga em grupos quer que a mensagem leve a sua identidade (nome, link do próprio canal, rodapé). Hoje a
`ChannelSignature` (#194, BR-CONT-008) guarda só um texto livre de até 300 caracteres, sem nome nem link
estruturados, sem validação de URL e sem prévia por canal na tela de assinaturas. A issue #684 (QA #781) pede marca por
canal, aplicada na composição, com validação, prévia e envio seguro nos grupos. Refs #684.

## Decisão: estender `ChannelSignature`, sem modelo novo

- `packages/backend/src/modules/content/channel-signature.service.ts` já resolve "conexão exata vence plataforma"
  (`resolveForTarget`), já é por `userId` (`updateOwned`/`deleteOwned`), já tem teto por plano
  (`assertCanCreateChannelSignature`, BR-CONT-009) e já é aplicada na prévia e no envio por
  `publication-message.service.ts` -> `composePublicationMessage` (BR-PUB-011): a mesma função para prévia, composer,
  campanha e publisher. Um modelo novo duplicaria alvo, ownership, limite e composição.
- Mudança: dois campos opcionais em `ChannelSignature` (`prisma/schema.prisma`, modelo na linha ~757): `brandName`
  (String?) e `brandLink` (String?). O rodapé é o `body` atual (renomear seria migração sem ganho).
  `resolveForTarget` passa a montar o bloco (nome, link da marca, rodapé) e devolve uma string; como
  `composePublicationMessage` já recebe `signature: string`, os publishers não mudam.
- Distinção obrigatória: o link da marca é o do canal do usuário, nunca o link de afiliado. `{link}` e preço
  continuam proibidos no rodapé (BR-CONT-008) e o aviso de afiliado (BR-PUB-010) não depende da marca.

## What Changes (fatia MVP)

- Schema: `ChannelSignature.brandName`, `ChannelSignature.brandLink` (nulos), migration nova aditiva.
- Validação no DTO e no service: `brandName` até 60 caracteres, sem quebra de linha; `brandLink` só `https://`,
  até 200 caracteres, sem credencial na URL, sem espaço; rodapé mantém 300 e passa a recusar caracteres de controle e
  marcação de formatação do canal.
- Prévia por canal: `POST /content/preview` (BR-CONT-010) devolve o texto final com a marca do alvo; a tela de
  assinaturas mostra prévia instantânea no cliente com a mesma regra.
- Publicação em grupos: a marca entra pelos caminhos já aprovados, sem alterar suas regras: WhatsApp em grupos
  (opt-in com termo de risco `ZapiConsent`, declaração de bot admin e grupo só-admin-fala, anti-banimento
  BR-CHAN-016/017/018; `docs/ZAPI_WHATSAPP_GRUPOS.md`), Telegram e assistido. Não cria canal, não altera limites e não
  relaxa guarda; o limite de caracteres (BR-CONT-007) vale.
- Fail-closed: marca inválida na revalidação, conexão alheia ou publisher sem aceite de risco recusam o envio.

## Fora de escopo

Imagem/logo da marca; múltiplas marcas por canal; marca por campanha; variáveis novas no rodapé; links curtos ou de
rastreio na marca; novo canal ou novo limite anti-banimento; valores comerciais por plano; mudar
`maxChannelSignatures`.

## Capabilities

- New: `channel-signature-branding` (não existe spec de #194 em `openspec/specs/`; esta spec descreve o comportamento
  estendido da `ChannelSignature`).

## Impact

Backend: `prisma/schema.prisma` + migration nova; `modules/content/channel-signature.service.ts`,
`dto/create-channel-signature.dto.ts`, `publication-message.service.ts`, `content-preview.service.ts`. Frontend: tela
de assinaturas (campos e prévia, `messages/*.json`). Docs: BR-CONT-008, BR-CONT-010, BR-PUB-011 e catálogo no mesmo PR.
Sem variável de ambiente nova.

## Decisões do dono (2026-12-12, "sim tudo" às propostas desta spec)

1. O aceite do termo de risco (`ZapiConsent`) basta para a marca; sem aceite próprio.
2. A marca vale no WhatsApp assistido e no Telegram sem opt-in extra.
3. "Grupos de WhatsApp" = a plataforma ativa resolvida por `resolveForTarget` (hoje o Baileys dentro do módulo `zapi`).
4. Limites `brandName` 60 e `brandLink` 200. O nome pode ficar sem link (não estava explícito na proposta: assumido por padrão; revisar se o dono quiser o contrário).
5. O teto de assinaturas por plano segue como está (BR-CONT-009); nenhum valor comercial muda.
