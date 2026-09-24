/**
 * Exemplo de Componente usando Design System Tokens
 * Este arquivo mostra como usar os tokens em um componente React
 */

'use client';

import { useTheme } from 'next-themes';
import { getColor, getSpacing, tokens } from './tokens';

interface ExampleButtonProps {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
}

/**
 * Exemplo de botão com tokens
 */
export function ExampleButton({
  label,
  variant = 'primary',
  size = 'md',
  onClick,
}: ExampleButtonProps) {
  const { theme } = useTheme();
  const currentTheme = (theme as 'light' | 'dark') || 'light';

  // Mapear variantes para cores
  const variantColors = {
    primary: {
      bg: getColor('primary', currentTheme),
      text: getColor('text-primary', currentTheme),
      hover: getColor('primary-dark', currentTheme),
    },
    secondary: {
      bg: getColor('surface', currentTheme),
      text: getColor('text-primary', currentTheme),
      hover: getColor('surface-hover', currentTheme),
    },
    danger: {
      bg: getColor('error', currentTheme),
      text: '#ffffff',
      hover: getColor('error', currentTheme),
    },
  };

  const colors = variantColors[variant];

  // Mapear tamanhos para padding
  const sizeSpacing = {
    sm: {
      padding: `${tokens.spacing.xs} ${tokens.spacing.sm}`,
      fontSize: '14px',
    },
    md: {
      padding: `${tokens.spacing.sm} ${tokens.spacing.md}`,
      fontSize: '16px',
    },
    lg: {
      padding: `${tokens.spacing.md} ${tokens.spacing.lg}`,
      fontSize: '18px',
    },
  };

  const spacing = sizeSpacing[size];

  return (
    <button
      onClick={onClick}
      style={{
        // Cores
        backgroundColor: colors.bg,
        color: colors.text,

        // Spacing
        padding: spacing.padding,
        fontSize: spacing.fontSize,

        // Tipografia
        fontFamily: tokens.fonts.sans,
        fontWeight: '600',
        lineHeight: '1.5',

        // Estilo
        borderRadius: tokens.radius.md,
        border: 'none',
        cursor: 'pointer',
        transition: 'all 0.2s ease-in-out',

        // Sombra
        boxShadow: tokens.shadows.get('md', currentTheme),
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = colors.hover;
        e.currentTarget.style.boxShadow = tokens.shadows.get('lg', currentTheme);
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = colors.bg;
        e.currentTarget.style.boxShadow = tokens.shadows.get('md', currentTheme);
      }}
    >
      {label}
    </button>
  );
}

/**
 * Exemplo usando Tailwind (alternativa)
 * Se configurar Tailwind com os tokens do design system
 */
export function ExampleButtonTailwind({
  label,
  variant = 'primary',
  size = 'md',
  onClick,
}: ExampleButtonProps) {
  const variantClasses = {
    primary: 'bg-primary text-black hover:bg-primary-dark',
    secondary: 'bg-surface text-black hover:bg-surface-hover border border-border',
    danger: 'bg-red-500 text-white hover:bg-red-600',
  };

  const sizeClasses = {
    sm: 'px-sm py-xs text-sm',
    md: 'px-md py-sm text-base',
    lg: 'px-lg py-md text-lg',
  };

  return (
    <button
      onClick={onClick}
      className={`
        ${variantClasses[variant]}
        ${sizeClasses[size]}
        font-sans font-semibold
        rounded-md shadow-md
        transition-all duration-200
        hover:shadow-lg
      `}
    >
      {label}
    </button>
  );
}

/**
 * Exemplo de Card usando tokens
 */
export function ExampleCard() {
  const { theme } = useTheme();
  const currentTheme = (theme as 'light' | 'dark') || 'light';

  return (
    <div
      style={{
        backgroundColor: getColor('surface', currentTheme),
        color: getColor('text-primary', currentTheme),
        padding: tokens.spacing.lg,
        borderRadius: tokens.radius.lg,
        boxShadow: tokens.shadows.get('md', currentTheme),
        fontFamily: tokens.fonts.sans,
      }}
    >
      <h3
        style={{
          fontSize: '20px',
          fontWeight: '600',
          marginBottom: tokens.spacing.md,
          color: getColor('primary', currentTheme),
        }}
      >
        Card Title
      </h3>

      <p
        style={{
          fontSize: '14px',
          color: getColor('text-secondary', currentTheme),
          lineHeight: '1.5',
          marginBottom: tokens.spacing.md,
        }}
      >
        This is an example card using design system tokens for colors, spacing,
        and typography.
      </p>

      <ExampleButton
        label="Learn More"
        variant="primary"
        size="md"
        onClick={() => console.log('Card button clicked')}
      />
    </div>
  );
}
