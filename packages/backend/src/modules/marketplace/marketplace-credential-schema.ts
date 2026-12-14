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

const ID_PATTERN = /^[A-Za-z0-9._-]+$/;

// Chave por usuário (BR-MKT-002): cada um cadastra as suas; nada vem do env da plataforma.
const idField = (
  key: string,
  label: string,
  secret: boolean,
  maxLength: number,
  required = true,
): CredentialField => ({ key, label, required, secret, pattern: ID_PATTERN, maxLength });

const OWN_API_FIELDS: Partial<Record<Marketplace, CredentialField[]>> = {
  [Marketplace.SHOPEE]: [
    idField('appId', 'App ID', false, 64),
    idField('secret', 'Secret', true, 128),
  ],
  [Marketplace.ALIEXPRESS]: [
    idField('appKey', 'App Key', false, 64),
    idField('appSecret', 'App Secret', true, 128),
    // Opcional: sem ele o link usa o rastreio 'default' do portal.
    idField('trackingId', 'Tracking ID', false, 64, false),
  ],
  // tag = ID de afiliado (vai no link). clientId/clientSecret = aplicativo do próprio usuário no Mercado Livre,
  // opcional: só liga a prévia de produto, que a API do ML exige autenticada.
  [Marketplace.MERCADO_LIVRE]: [
    idField('tag', 'ID de afiliado', false, 100),
    idField('clientId', 'App ID (opcional)', false, 64, false),
    idField('clientSecret', 'Secret Key (opcional)', true, 128, false),
  ],
  [Marketplace.EBAY]: [
    idField('clientId', 'Client ID', false, 128),
    idField('clientSecret', 'Client Secret', true, 128),
  ],
  [Marketplace.RAKUTEN]: [
    idField('affiliateId', 'ID de afiliado', false, 100),
    idField('applicationId', 'Application ID', true, 100),
  ],
  // App próprio do usuário no TikTok Shop Partner Center; o token OAuth vem do fluxo /automation/tiktok.
  [Marketplace.TIKTOK_SHOP]: [
    idField('appKey', 'App Key', false, 64),
    idField('appSecret', 'App Secret', true, 128),
  ],
  [Marketplace.ETSY]: [idField('apiKey', 'API Key (keystring)', true, 128)],
  [Marketplace.JD_COM]: [
    idField('appKey', 'App Key', false, 64),
    idField('appSecret', 'App Secret', true, 128),
    idField('accessToken', 'Access Token', true, 128),
    idField('unionId', 'Union ID', false, 64),
  ],
};

const COMING_SOON = new Set<Marketplace>([Marketplace.LAZADA]);

const PLAIN = new Set<Marketplace>([Marketplace.AMAZON]);

/** Só a Awin tem verificação remota; as chaves próprias (Shopee, AliExpress, eBay, Rakuten, Etsy, JD) não chamam API ao salvar. */
export function hasRemoteVerification(marketplace: Marketplace): boolean {
  const schema = getCredentialSchema(marketplace);
  return (
    schema.availability === 'available' &&
    schema.format === 'json' &&
    !(marketplace in OWN_API_FIELDS)
  );
}

/** Esquema de credenciais do usuário por marketplace (a credencial da plataforma fica em env). */
export function getCredentialSchema(marketplace: Marketplace): CredentialSchema {
  if (COMING_SOON.has(marketplace)) {
    return { availability: 'coming_soon', format: 'plain', fields: [] };
  }
  const own = OWN_API_FIELDS[marketplace];
  if (own) {
    return { availability: 'available', format: 'json', fields: own };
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
  // Cliente antigo manda só a tag do Mercado Livre: vira { tag }.
  if (marketplace === Marketplace.MERCADO_LIVRE && !raw.trim().startsWith('{')) {
    raw = JSON.stringify({ tag: raw.trim() });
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
