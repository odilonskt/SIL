/** Espelha a validação do backend (channel-signature.service.ts) só para UX: o servidor decide. */

export const BRAND_NAME_MAX = 60;
export const BRAND_LINK_MAX = 200;
export const FOOTER_MAX = 300;

export type SignatureError =
  | "required"
  | "tooLong"
  | "control"
  | "formatting"
  | "linkInvalid"
  | "linkCredentials"
  | "forbiddenVariable";

export interface SignatureFields {
  brandName: string;
  brandLink: string;
  body: string;
}

export type SignatureErrors = Partial<Record<keyof SignatureFields, SignatureError>>;

const FORMATTING_CHARS = /[*_~`<>[\]]/;
// Controle exceto \n, mais invisíveis que reordenam ou escondem o texto (igual ao backend; ZWJ/ZWNJ ficam de fora por causa dos emojis).
const CONTROL_CHARS =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;
const FORBIDDEN_VARIABLES = new Set(["link", "preco", "preco_original", "desconto"]);

function checkText(value: string, max: number, singleLine: boolean): SignatureError | undefined {
  if (value.length > max) {
    return "tooLong";
  }
  if (CONTROL_CHARS.test(value) || (singleLine && value.includes("\n"))) {
    return "control";
  }
  if (FORMATTING_CHARS.test(value)) {
    return "formatting";
  }
  return undefined;
}

function checkLink(link: string): SignatureError | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return "linkInvalid";
  }
  if (
    link.length > BRAND_LINK_MAX ||
    /\s/.test(link) ||
    CONTROL_CHARS.test(link) ||
    url.protocol !== "https:"
  ) {
    return "linkInvalid";
  }
  if (url.username || url.password) {
    return "linkCredentials";
  }
  return undefined;
}

function usesForbiddenVariable(body: string): boolean {
  return [...body.matchAll(/\{\s*(\w+)\s*\}/g)].some((m) => FORBIDDEN_VARIABLES.has(m[1]));
}

export function validateSignature({
  brandName,
  brandLink,
  body,
}: SignatureFields): SignatureErrors {
  const errors: SignatureErrors = {};

  if (brandName.trim()) {
    const e = checkText(brandName, BRAND_NAME_MAX, true);
    if (e) {
      errors.brandName = e;
    }
  }
  if (brandLink.trim()) {
    const e = checkLink(brandLink);
    if (e) {
      errors.brandLink = e;
    }
  }
  if (!body.trim()) {
    errors.body = "required";
  } else if (usesForbiddenVariable(body)) {
    errors.body = "forbiddenVariable";
  } else {
    const e = checkText(body, FOOTER_MAX, false);
    if (e) {
      errors.body = e;
    }
  }
  return errors;
}

/** Mesma montagem do backend (nome, link da marca, rodapé; vazios são pulados). */
export function buildSignaturePreview({ brandName, brandLink, body }: SignatureFields): string {
  return [brandName, brandLink, body]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n");
}
