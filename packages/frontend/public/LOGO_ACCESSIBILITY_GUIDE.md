# Logo: regras de uso e acessibilidade

Marca atual: **SIL**. O nome do produto não faz parte do desenho (decisão D3); o texto vem de
`Nav.brand` renderizado como HTML.

## Arquivos (`public/logos/sil/`)

| Arquivo | Uso |
|---|---|
| `sil-icon.svg` | Fonte do símbolo (viewBox 64x64, tudo em `currentColor`). A interface não o carrega como imagem: usa `components/brand/brand-logo.tsx`, que repete os caminhos inline |
| `sil-avatar-v2.svg`, `sil-avatar.svg` | Avatar com cores fixas (círculo), para uso como imagem (e-mails e redes sociais). O favicon é `src/app/icon.svg` |
| `*.png` | Gerados a partir dos SVG: `sil-avatar-v2.png` (e-mails; não renomear) e prévias de revisão |

## Regras

- Um só ponto de uso na interface: `BrandLogo` (`variant="icon"` ou `"horizontal"`). Não importar o SVG em outro lugar.
- O SVG vai inline porque só assim herda `currentColor` (tema claro e escuro). Sem `#hex` em `.tsx`.
- Os verdes (`#3df572`, `#0f9d8a`) aparecem só nos arquivos de imagem (favicon, ícone e avatar); na interface a
  marca é de uma cor só.
- Acessibilidade: ao lado do texto o símbolo é `aria-hidden`; sozinho (`icon` com `label`) tem `role="img"` e
  `aria-label` com o nome. Nunca dois nomes para o mesmo link.
- Contraste: o desenho inteiro usa `currentColor` (foreground) e os recortes são vazados por máscara, então o
  contraste acompanha o tema.
- Tamanhos: símbolo de 24 a 28 px no cabeçalho e no menu lateral; favicon de 32 px em `src/app/icon.svg`.
- Arquivo novo de logo: sem `<script`, `on*=` nem `foreignObject`, até 200 KB.
