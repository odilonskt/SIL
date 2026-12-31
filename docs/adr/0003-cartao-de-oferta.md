# 0003: cartão de oferta desenhado sob demanda

Data: 2026-12-31. Issue: #177. Regra: BR-CANV-020.

## Decisão

- O post leva em `imageUrl` uma URL nossa, assinada (HMAC, 45 dias), com os dados do cartão dentro. O PNG é
  desenhado quando o canal ou a tela abre a URL.
- Reaproveita o renderizador do canvas e o `qrcode`; sem tabela, arquivo, fila ou dependência nova.
- A foto só vem das CDNs das lojas, em https, pelo `safe-fetch` (IP validado na conexão, sem redirect, teto e prazo).

## Desvios do texto da #177

- Não há arquivo gerado nem job de limpeza: a URL expira.
- Não há cota por plano (429): vale o limite global de requisições. Criar cota muda valor comercial (dono).
- O QR aponta para o link de afiliado da loja (BR-LINK-009), não para um link curto nosso.

## Consequências

- Cada abertura baixa a foto e desenha de novo. Se pesar, guardar o PNG.
- Se a loja tirar a foto do ar antes do envio, o envio agendado vai sem imagem ou falha no canal.
- Sem `API_BASE_URL` em https (ambiente local) o anúncio sai com a foto da loja e um aviso.
- Trocar `CANVAS_UPLOAD_URL_SECRET` invalida as URLs já gravadas em posts.
