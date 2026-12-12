# Logos de lojas, canais e parceiros

O logo de outra empresa serve só para **identificar** a loja ou o canal. Nunca sugere parceria, patrocínio
ou endosso. A logo do SIL tem regras próprias em `../LOGO_ACCESSIBILITY_GUIDE.md`.

## Como usar na interface

- Um só ponto de uso: `MarketplaceLogo` e `ChannelLogo` (`src/components/brand/platform-logo.tsx`).
  O mapa de arquivos fica em `src/components/brand/brand-logos.ts`. Não aponte para estes arquivos em outro lugar.
- Tamanhos fixos (16, 24, 32 e 48 px), para não haver salto de layout.
- Em 16 e 24 px só funciona logo **quadrado** (ícone, como o do app da empresa). Logo com o nome escrito por
  extenso (ex.: `amazon.svg`, `mercado-livre.svg`) vira um risco ilegível nesses tamanhos: por isso as telas ainda não
  mostram logo de loja em etiqueta ou seletor. Ao buscar o arquivo novo, traga a versão quadrada.
- Com o nome escrito ao lado (`withName`), o logo é decorativo. Sozinho, ele é anunciado com o nome da empresa.
- `muted` dá a versão monocromática e apagada, para item desabilitado ou pausado.
- Loja ou canal sem arquivo (valor `null` no mapa) mostra a inicial num quadrado neutro, nunca uma imagem quebrada.

## Regra para arquivo novo

1. Baixe o arquivo **da página oficial de marca ou de imprensa da empresa** e confira as diretrizes de uso dela.
2. SVG sem `<script`, atributos `on*=` ou `foreignObject`. `href` só aponta para âncora local (`#id`) ou imagem PNG,
   JPEG, GIF ou WebP embutida (`data:`), conferido depois de decodificar entidades como `&#47;`. Qualquer arquivo até
   200 KB.
3. Salve em `marketplaces/` ou `channels/` com o nome da empresa em minúsculas e hífens.
4. Aponte o arquivo no mapa (`brand-logos.ts`) e registre a origem na tabela abaixo.

O teste `src/components/brand/brand-logos.test.ts` falha quando um arquivo quebra a regra 2, quando o mapa
aponta para um arquivo que não existe, quando um arquivo fica fora do mapa ou desta tabela, ou quando o backend
ganha uma loja ou um canal que o mapa não decidiu.

## Arquivos

A origem dos arquivos abaixo **não foi registrada** quando eles entraram no repositório. Antes do lançamento,
confirme cada um na página oficial de marca da empresa e anote o link na coluna "Origem".

| Arquivo | Empresa | Entrou em | Origem |
| --- | --- | --- | --- |
| `marketplaces/amazon.svg` | Amazon | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/americanas.svg` | Americanas | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/casas-bahia.svg` | Casas Bahia | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/cea.svg` | C&A | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/centauro.svg` | Centauro | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/decathlon.svg` | Decathlon | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/douglas.svg` | Douglas | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/dyson.svg` | Dyson | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/kabum.webp` | KaBuM! | ae41185b (2026-11-07), convertido do PNG | não registrada |
| `marketplaces/magazine-luiza.svg` | Magazine Luiza | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/mercado-livre.svg` | Mercado Livre | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/natura.svg` | Natura | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/netshoes.svg` | Netshoes | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/renner.svg` | Renner | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/sephora.svg` | Sephora | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/tok-stok.png` | Tok&Stok | cc5a13dd (2026-09-18) | não registrada |
| `marketplaces/wayfair.svg` | Wayfair | cc5a13dd (2026-09-18) | não registrada |
| `channels/discord.svg` | Discord | 97f41fb7 (2026-11-27) | não registrada |
| `channels/telegram.svg` | Telegram | 97f41fb7 (2026-11-27) | não registrada |
| `partners/awin.svg` | Awin | cc5a13dd (2026-09-18) | não registrada |

## Ainda sem arquivo (mostram a inicial)

Lojas: AliExpress, Shopee, eBay, Etsy, TikTok Shop, JD.com, Rakuten, Lazada, Dafiti, Fast Shop, Leroy Merlin,
Ikea, Nike, Adidas, Under Armour, Samsung, Expedia, Hilton, Trip.com, Lookfantastic, Vodafone, Sky, NordVPN,
Booking.com, HP e Temu.

Canais: WhatsApp (as três formas de conexão), Instagram, X, TikTok Shop, Postiz, WeChat, Weibo, VK, LINE, Notion e o feed interno do SaaS.
