# Logo: regras de uso e acessibilidade

Marca atual: **SIL**. O nome do produto não faz parte do desenho (decisão D3); o texto vem de
`Nav.brand` renderizado como HTML.

## Arquivos (`public/logos/sil/`)

| Arquivo | Uso |
|---|---|
| `sil-icon.svg` | Fonte do símbolo (viewBox 64x64, tudo em `currentColor`). A interface não o carrega como imagem: usa `components/brand/brand-logo.tsx`, que repete os caminhos inline |
| `sil-avatar-v2.svg` | Avatar com cores fixas, para uso como imagem (redes sociais). O favicon é `src/app/icon.svg` |
| `sil-avatar.svg`, `*-preview.png` | Versão anterior do avatar e prévias de revisão |

## Regras

- Um só ponto de uso na interface: `BrandLogo` (`variant="icon"` ou `"horizontal"`). Não importar o SVG em outro lugar.
- O SVG vai inline porque só assim herda `currentColor` (tema claro e escuro) e `--logo-accent` / `--logo-line`
  (declarados em `globals.css`). Sem `#hex` em `.tsx`.
- O laranja do bico é a única cor de marca e é exceção só da logo; o resto da interface é neutro.
- Acessibilidade: ao lado do texto o símbolo é `aria-hidden`; sozinho (`icon` com `label`) tem `role="img"` e
  `aria-label` com o nome. Nunca dois nomes para o mesmo link.
- Contraste: cabeça e pupila usam `currentColor` (foreground) e o olho é vazado por máscara, então o contraste
  acompanha o tema (≥ 4,5:1 nos dois). O bico laranja é decorativo.
- Tamanhos: símbolo de 24 a 28 px no cabeçalho e no menu lateral; favicon de 32 px em `src/app/icon.svg`.
- Arquivo novo de logo: sem `<script`, `on*=` nem `foreignObject`, até 200 KB.
