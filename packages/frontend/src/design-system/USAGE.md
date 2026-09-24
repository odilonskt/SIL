# Design System - Como Usar

## Importar os Tokens

```typescript
import { tokens, getColor, getSpacing, getTypography } from '@/design-system/tokens';
```

## Exemplos de Uso

### Cores

```typescript
// Obter uma cor específica
const primary = getColor('primary', 'light');  // '#aaff1b'
const bgDark = getColor('background', 'dark'); // '#000000'

// Obter todas as cores de um tema
const lightColors = tokens.colors.all('light');

// Usar direto do objeto tokens
const textColor = tokens.colors.get('text-primary', 'light');
```

### Em Componentes React

```jsx
import { getColor, getSpacing, tokens } from '@/design-system/tokens';

export function Button({ children }) {
  return (
    <button
      style={{
        backgroundColor: getColor('primary', 'light'),
        color: getColor('text-primary', 'light'),
        padding: getSpacing('md'),
        borderRadius: tokens.radius.md,
        fontFamily: tokens.fonts.sans,
        fontSize: '16px',
        fontWeight: '600',
        cursor: 'pointer',
        border: 'none',
        transition: 'background-color 0.2s',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = getColor('primary-dark', 'light');
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = getColor('primary', 'light');
      }}
    >
      {children}
    </button>
  );
}
```

### Espaçamento

```typescript
const padding = getSpacing('md');        // '16px'
const smallMargin = tokens.spacing.sm;   // '8px'
const largeGap = tokens.spacing.lg;      // '24px'
```

### Tipografia

```typescript
// Obter estilos de tipografia
const h1Styles = getTypography('h1');
// {
//   name: 'h1',
//   fontSize: '32px',
//   fontWeight: '700',
//   lineHeight: '1.2',
//   ...
// }

// Aplicar estilos
const headingClass = tokens.typography.class('h1');
// Retorna: "text-4xl leading-tight font-bold"

// Usar em CSS
const h1Style = {
  fontSize: h1Styles?.fontSize,
  fontWeight: h1Styles?.fontWeight,
  lineHeight: h1Styles?.lineHeight,
};
```

### Sombras

```typescript
const cardShadow = tokens.shadows.get('md', 'light');
// '0 1px 4px 1.3px rgba(0, 0, 0, 0.2)'

const modalShadow = tokens.shadows.get('xl', 'light');
// '0 20px 25px -5px rgba(0, 0, 0, 0.1)'
```

### Fontes

```typescript
const sansFont = tokens.fonts.sans;
// "'DM Sans', 'Segoe UI', system-ui, sans-serif"

const serifFont = tokens.fonts.serif;
// "'Verdana', Georgia, serif"
```

## Em Tailwind CSS

Configure seu `tailwind.config.ts`:

```typescript
import { tokensData } from '@/design-system/tokens';

export default {
  content: [
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: tokensData.color.tokens
          .find(t => t.name === 'primary')?.value.light || '#aaff1b',
        'primary-dark': '#7fb800',
        background: '#f2eaea',
        surface: '#ffffff',
        // ... adicione mais cores
      },
      spacing: {
        xs: '4px',
        sm: '8px',
        md: '16px',
        lg: '24px',
        xl: '32px',
        '2xl': '48px',
      },
      borderRadius: {
        none: '0px',
        sm: '4px',
        md: '8px',
        lg: '12px',
        full: '9999px',
      },
      fontFamily: {
        sans: "'DM Sans', 'Segoe UI', system-ui, sans-serif",
        serif: "'Verdana', Georgia, serif",
      },
      boxShadow: {
        sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        md: '0 1px 4px 1.3px rgba(0, 0, 0, 0.2)',
        lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
        xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
      },
    },
  },
};
```

Depois use com Tailwind:

```jsx
<button className="bg-primary text-black px-md py-sm rounded-md font-sans font-semibold hover:bg-primary-dark shadow-md">
  Click me
</button>
```

## Temas Light/Dark

```typescript
import { useTheme } from 'next-themes';
import { getColor } from '@/design-system/tokens';

export function ThemedButton() {
  const { theme } = useTheme();
  const currentTheme = theme as 'light' | 'dark' || 'light';

  return (
    <button
      style={{
        backgroundColor: getColor('primary', currentTheme),
        color: getColor('text-primary', currentTheme),
      }}
    >
      Themed Button
    </button>
  );
}
```

## Boas Práticas

✅ **Sempre use os tokens** ao invés de hardcoding cores/espaçamentos
✅ **Reutilize combinações** de tokens em componentes
✅ **Documente uso não-óbvio** de tokens
✅ **Mantenha consistência** entre componentes

❌ **Evite** colors hardcoded como `#ff0000`
❌ **Evite** espaçamentos arbitrários como `padding: "13px"`
❌ **Evite** fontes customizadas fora do design system
❌ **Evite** sombras manualmente criadas

## Adicionar Novos Tokens

Se precisar adicionar novos tokens:

1. Edite `src/design-system/tokens.json`
2. Adicione o token à categoria apropriada (color, spacing, etc.)
3. Exporte da página do Design System
4. Importe novamente se necessário: `yarn install` (atualiza o arquivo)
5. Use via `tokens` ou funções helper

## Suporte

Para dúvidas sobre tokens, veja:
- `src/design-system/tokens.ts` - Implementação
- `src/design-system/tokens.json` - Dados brutos
- Design System artifact: https://claude.ai/artifact/2hoSUwJzTJFJV4UxDZaxYR
