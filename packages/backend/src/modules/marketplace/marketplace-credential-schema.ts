import { Marketplace } from '../../../generated/prisma/client';

export interface CredentialField {
  key: string;
  label: string;
  required: boolean;
  /** Segredo: nunca devolvido nem mostrado de novo. */
  secret: boolean;
  pattern: RegExp;
  maxLength: number;
  helpUrl?: string;
}

export interface CredentialSchema {
  /** `coming_soon`: sem API oficial utilizável hoje; não aceita configuração. */
  availability: 'available' | 'coming_soon';
  /** `json`: valor gravado é um JSON com um campo por chave; `plain`: uma string única. */
  format: 'plain' | 'json';
  fields: CredentialField[];
}

const TAG_FIELD: CredentialField = {
  key: 'tag',
  label: 'ID de afiliado',
  required: true,
  secret: false,
  pattern: /^[A-Za-z0-9._-]+$/,
  maxLength: 100,
};

// Mesmo formato lido por AwinLinkBuilderService (AwinCredential).
const AWIN_FIELDS: CredentialField[] = [
  {
    key: 'apiToken',
    label: 'Token da API Awin',
    required: true,
    secret: true,
    pattern: /^[A-Za-z0-9-]+$/,
    maxLength: 128,
    helpUrl: 'https://ui.awin.com/awin-api',
  },
  {
    key: 'publisherId',
    label: 'ID do publisher',
    required: true,
    secret: false,
    pattern: /^\d+$/,
    maxLength: 12,
  },
  {
    key: 'advertiserId',
    label: 'ID do anunciante',
    required: true,
    secret: false,
    pattern: /^\d+$/,
    maxLength: 12,
  },
];

const COMING_SOON = new Set<Marketplace>([Marketplace.TIKTOK_SHOP, Marketplace.LAZADA]);

const PLAIN = new Set<Marketplace>([
  Marketplace.MERCADO_LIVRE,
  Marketplace.AMAZON,
  Marketplace.ALIEXPRESS,
  Marketplace.SHOPEE,
  Marketplace.EBAY,
  Marketplace.ETSY,
  Marketplace.JD_COM,
  Marketplace.RAKUTEN,
]);

/** Só o formato JSON (Awin) tem verificação remota; os demais apenas montam a URL, sem API para checar a tag. */
export function hasRemoteVerification(marketplace: Marketplace): boolean {
  const schema = getCredentialSchema(marketplace);
  return schema.availability === 'available' && schema.format === 'json';
}

/** Esquema de credenciais do usuário por marketplace (a credencial da plataforma fica em env). */
export function getCredentialSchema(marketplace: Marketplace): CredentialSchema {
  if (COMING_SOON.has(marketplace)) {
    return { availability: 'coming_soon', format: 'plain', fields: [] };
  }
  if (PLAIN.has(marketplace)) {
    return { availability: 'available', format: 'plain', fields: [TAG_FIELD] };
  }
  return { availability: 'available', format: 'json', fields: AWIN_FIELDS };
}

/**
 * Valida o valor recebido e devolve a forma canônica a gravar. Lança Error com o nome do
 * campo inválido (o serviço converte em 400). Campos desconhecidos são descartados.
 */
export function normalizeCredential(marketplace: Marketplace, raw: string): string {
  const schema = getCredentialSchema(marketplace);
  if (schema.availability === 'coming_soon') {
    throw new Error('marketplace');
  }
  if (schema.format === 'plain') {
    return checkField(schema.fields[0], raw.trim());
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('affiliateTag');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('affiliateTag');
  }
  const source = parsed as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const field of schema.fields) {
    const value = source[field.key];
    out[field.key] = checkField(field, typeof value === 'string' ? value.trim() : '');
  }
  return JSON.stringify(out);
}

function checkField(field: CredentialField, value: string): string {
  if (
    (field.required && value.length === 0) ||
    value.length > field.maxLength ||
    (value.length > 0 && !field.pattern.test(value))
  ) {
    throw new Error(field.key);
  }
  return value;
}
