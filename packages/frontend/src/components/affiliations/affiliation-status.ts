import { marketplaceLogoSrc } from "@/components/brand/brand-logos";
import type {
  MarketplaceProvider,
  MarketplaceTagStatus,
  MarketplaceTagSummary,
  MarketplaceTagTestResult,
} from "@/lib/api";

/**
 * Estado exibido no cartão. `connected` só existe quando o servidor devolveu `CONNECTED`; um teste
 * com `verified: false` (loja sem API para checar a tag) vira `unverifiable`, nunca "conectado".
 */
export type AffiliationState =
  "coming_soon" | "not_configured" | "pending" | "unverifiable" | "connected" | "invalid";

export function resolveAffiliationState(
  provider: MarketplaceProvider,
  tag: MarketplaceTagSummary | undefined,
  lastTest: MarketplaceTagTestResult | undefined
): AffiliationState {
  if (provider.availability === "coming_soon") {
    return "coming_soon";
  }
  if (!tag) {
    return "not_configured";
  }
  const status: MarketplaceTagStatus = lastTest?.status ?? tag.status;
  if (status === "CONNECTED") {
    return "connected";
  }
  if (status === "INVALID") {
    return "invalid";
  }
  return lastTest && !lastTest.verified ? "unverifiable" : "pending";
}

/** Logo da loja ou `null` (o cartão mostra a inicial). O mapa fica em `components/brand/brand-logos.ts`. */
export function getMarketplaceLogo(marketplace: string): string | null {
  return marketplaceLogoSrc(marketplace);
}

/** Só links https viram âncora: o `helpUrl` vem do servidor. */
export function safeHelpUrl(url: string | null): string | null {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** Valida um campo pelo esquema do servidor; devolve o motivo ou `null` se válido. */
export function validateFieldValue(
  field: { required: boolean; maxLength: number; pattern: string },
  raw: string
): "required" | "tooLong" | "format" | null {
  const value = raw.trim();
  if (field.required && value.length === 0) {
    return "required";
  }
  if (value.length > field.maxLength) {
    return "tooLong";
  }
  if (value.length > 0) {
    try {
      if (!new RegExp(field.pattern).test(value)) {
        return "format";
      }
    } catch {
      // Padrão que o navegador não entende: o servidor continua sendo a autoridade.
    }
  }
  return null;
}
