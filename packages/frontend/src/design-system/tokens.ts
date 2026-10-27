// Design System Tokens
// Importar este arquivo para acessar cores, tipografia, spacing, etc.

import tokensData from "./tokens.json";

// Tipos
export type Theme = "light" | "dark";
export type ColorName = string;
export type SpacingName = string;
export type RadiusName = string;
export type ShadowName = string;

interface ColorToken {
  name: string;
  value: Record<Theme, string>;
  usage: string;
}

interface TypeStyle {
  name: string;
  fontSize: string;
  lineHeight: string;
  fontWeight: string;
  letterSpacing: string;
  fontStyle: string;
  family: string;
  usage: string;
}

interface Token {
  name: string;
  value: string | Record<Theme, string>;
  usage: string;
}

// Extrair dados do JSON
const colors = tokensData.color.tokens as ColorToken[];
const families = tokensData.type.families;
const typeGroups = tokensData.type.groups;
const spacing = tokensData.spacing.tokens as Token[];
const radii = tokensData.radius.tokens as Token[];
const shadows = tokensData.shadow.tokens as Token[];

/**
 * Obter uma cor para um tema específico
 * @example
 * getColor('primary', 'light') // '#aaff1b'
 */
export function getColor(name: string, theme: Theme = "light"): string {
  const color = colors.find((c) => c.name === name);
  if (!color) {
    console.warn(`Color "${name}" not found in design system`);
    return "#000000";
  }
  return color.value[theme];
}

/**
 * Obter todas as cores para um tema
 * @example
 * getAllColors('light') // { primary: '#aaff1b', ... }
 */
export function getAllColors(theme: Theme = "light"): Record<string, string> {
  const result: Record<string, string> = {};
  colors.forEach((color) => {
    result[color.name] = color.value[theme];
  });
  return result;
}

/**
 * Obter um espaçamento
 * @example
 * getSpacing('md') // '16px'
 */
export function getSpacing(name: string): string {
  const space = spacing.find((s) => s.name === name);
  if (!space) {
    console.warn(`Spacing "${name}" not found in design system`);
    return "0px";
  }
  return space.value as string;
}

/**
 * Obter um border radius
 * @example
 * getRadius('md') // '8px'
 */
export function getRadius(name: string): string {
  const radius = radii.find((r) => r.name === name);
  if (!radius) {
    console.warn(`Radius "${name}" not found in design system`);
    return "0px";
  }
  return radius.value as string;
}

/**
 * Obter uma sombra para um tema específico
 * @example
 * getShadow('md', 'light') // '0 1px 4px...'
 */
export function getShadow(name: string, theme: Theme = "light"): string {
  const shadow = shadows.find((s) => s.name === name);
  if (!shadow) {
    console.warn(`Shadow "${name}" not found in design system`);
    return "none";
  }
  const value = shadow.value as Record<Theme, string>;
  return value[theme];
}

/**
 * Obter um estilo de tipografia
 * @example
 * getTypography('h1') // { fontSize: '32px', fontWeight: '700', ... }
 */
export function getTypography(styleName: string): TypeStyle | undefined {
  for (const group of typeGroups) {
    const style = (group.styles || []).find((s) => s.name === styleName);
    if (style) {
      return style;
    }
  }
  console.warn(`Typography style "${styleName}" not found in design system`);
  return undefined;
}

/**
 * Obter uma família de fontes
 * @example
 * getFontFamily('sans') // "'DM Sans', 'Segoe UI', system-ui, sans-serif"
 */
export function getFontFamily(familyName: string): string {
  return families[familyName as keyof typeof families] || "system-ui, sans-serif";
}

/**
 * Gerar className CSS para um estilo de tipografia
 * @example
 * getTypographyClass('body') // "text-base leading-6 font-normal"
 */
export function getTypographyClass(styleName: string): string {
  const style = getTypography(styleName);
  if (!style) {
    return "";
  }

  const fontSizeMap: Record<string, string> = {
    "14px": "text-sm",
    "16px": "text-base",
    "18px": "text-lg",
    "20px": "text-xl",
    "24px": "text-2xl",
    "32px": "text-4xl",
  };

  const lineHeightMap: Record<string, string> = {
    "1.2": "leading-tight",
    "1.3": "leading-snug",
    "1.4": "leading-relaxed",
    "1.5": "leading-6",
    "1.6": "leading-7",
  };

  const fontWeightMap: Record<string, string> = {
    "400": "font-normal",
    "600": "font-semibold",
    "700": "font-bold",
  };

  const classes = [
    fontSizeMap[style.fontSize] || `text-[${style.fontSize}]`,
    lineHeightMap[style.lineHeight] || `leading-[${style.lineHeight}]`,
    fontWeightMap[style.fontWeight] || `font-[${style.fontWeight}]`,
  ];

  return classes.filter(Boolean).join(" ");
}

/**
 * Objeto com todos os tokens para fácil acesso
 */
export const tokens = {
  colors: {
    get: getColor,
    all: (theme?: Theme) => getAllColors(theme),
  },
  spacing: {
    get: getSpacing,
    xs: getSpacing("xs"),
    sm: getSpacing("sm"),
    md: getSpacing("md"),
    lg: getSpacing("lg"),
    xl: getSpacing("xl"),
    "2xl": getSpacing("2xl"),
  },
  radius: {
    get: getRadius,
    none: getRadius("none"),
    sm: getRadius("sm"),
    md: getRadius("md"),
    lg: getRadius("lg"),
    full: getRadius("full"),
  },
  shadows: {
    get: getShadow,
  },
  typography: {
    get: getTypography,
    class: getTypographyClass,
  },
  fonts: {
    get: getFontFamily,
    sans: getFontFamily("sans"),
    serif: getFontFamily("serif"),
  },
};

// Export raw data
export { tokensData };
