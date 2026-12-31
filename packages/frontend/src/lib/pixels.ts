/**
 * Pixels de anúncios (Meta e Google Ads). Nada roda sem ID válido, sem o consentimento de publicidade (separado do
 * Clarity) e fora das telas de `ADS_PATHS`. Nunca sai e-mail, nome, id de usuário nem query string da tela; só os
 * identificadores de clique que o próprio anúncio põe na URL, sem os quais não há como medir a campanha.
 * Meta usa o pixel de imagem (sem script de terceiro na página, então não há correspondência automática nem leitura
 * de formulários); o Google Ads exige o gtag.
 */
import { readConsent } from "@/lib/consent";
import { loadGtag } from "@/lib/gtag";
import { takeNewPurchases, type PurchasePayment } from "@/lib/purchases";

const ADS_PATHS = ["/", "/precos", "/settings/billing"];
const CLICK_IDS = ["gclid", "gbraid", "wbraid", "fbclid"];
const FBC_KEY = "sil.adsFbc";
const SENT_KEY = "sil.adsPurchases";

export function getAdsConfig() {
  const meta = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? "";
  const google = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim() ?? "";
  const label = process.env.NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL?.trim() ?? "";
  return {
    metaPixelId: /^\d{8,20}$/.test(meta) ? meta : null,
    googleAdsId: /^AW-\d{6,20}$/.test(google) ? google : null,
    googleLabel: /^[\w-]{4,60}$/.test(label) ? label : null,
  };
}

export function hasAds(): boolean {
  const { metaPixelId, googleAdsId } = getAdsConfig();
  return !!metaPixelId || !!googleAdsId;
}

export function adsAllowed(): boolean {
  return hasAds() && readConsent()?.ads === true && ADS_PATHS.includes(window.location.pathname);
}

function pageParams() {
  const url = new URL(window.location.href);
  const clicks = new URLSearchParams(
    [...url.searchParams].filter(([name]) => CLICK_IDS.includes(name))
  ).toString();
  let referrer = "";
  try {
    referrer = new URL(document.referrer).origin;
  } catch {
    // sem referrer
  }
  return {
    page_location: url.origin + url.pathname + (clicks ? `?${clicks}` : ""),
    page_referrer: referrer,
  };
}

function ensureGtag(id: string): NonNullable<Window["gtag"]> {
  return loadGtag(
    id,
    { ad_storage: "granted", ad_user_data: "granted" },
    { send_page_view: false, allow_enhanced_conversions: false },
    { allow_enhanced_conversions: false, ...pageParams() }
  );
}

/** Tela permitida com consentimento: guarda o clique do anúncio Meta e carrega o Google (que lê o dele da URL). */
export function startAds(): void {
  if (!adsAllowed()) {
    return;
  }
  const { metaPixelId, googleAdsId } = getAdsConfig();
  const fbclid = new URLSearchParams(window.location.search).get("fbclid");
  if (metaPixelId && fbclid && /^[\w-]{10,500}$/.test(fbclid)) {
    window.localStorage.setItem(FBC_KEY, `fb.1.${Date.now()}.${fbclid}`);
  }
  if (googleAdsId) {
    ensureGtag(googleAdsId);
  }
}

/** Saiu das telas permitidas ou retirou o consentimento. */
export function stopAds(withdrawn: boolean): void {
  window.gtag?.("consent", "update", { ad_storage: "denied", ad_user_data: "denied" });
  if (withdrawn) {
    window.localStorage.removeItem(FBC_KEY);
  }
}

export type AdEvent =
  | { name: "pricing_view" }
  | { name: "checkout_start"; value: number }
  | { name: "purchase"; value: number; transactionId: string };

const META_EVENT = {
  pricing_view: "ViewContent",
  checkout_start: "InitiateCheckout",
  purchase: "Purchase",
} as const;

export function trackAd(event: AdEvent): void {
  if (!adsAllowed()) {
    return;
  }
  const { metaPixelId, googleAdsId, googleLabel } = getAdsConfig();
  const money = "value" in event ? { value: event.value, currency: "BRL" } : null;

  if (metaPixelId) {
    const query = new URLSearchParams({
      id: metaPixelId,
      ev: META_EVENT[event.name],
      dl: window.location.origin + window.location.pathname,
    });
    if (money) {
      query.set("cd[value]", String(money.value));
      query.set("cd[currency]", money.currency);
    }
    if (event.name === "purchase") {
      query.set("eid", event.transactionId);
    }
    const fbc = window.localStorage.getItem(FBC_KEY);
    if (fbc) {
      query.set("fbc", fbc);
    }
    const pixel = new Image();
    pixel.referrerPolicy = "no-referrer";
    pixel.src = `https://www.facebook.com/tr?${query.toString()}`;
  }

  if (googleAdsId) {
    const gtag = ensureGtag(googleAdsId);
    if (event.name !== "purchase") {
      const name = event.name === "pricing_view" ? "view_item_list" : "begin_checkout";
      gtag("event", name, { send_to: googleAdsId, ...money });
    } else if (googleLabel) {
      gtag("event", "conversion", {
        send_to: `${googleAdsId}/${googleLabel}`,
        transaction_id: event.transactionId,
        ...money,
      });
    }
  }
}

/** Compra: só pagamento que a API mostra confirmado, recente, e uma única vez por transação neste navegador. */
export function trackPurchases(payments: PurchasePayment[]): void {
  if (!adsAllowed()) {
    return;
  }
  for (const payment of takeNewPurchases(SENT_KEY, payments)) {
    trackAd({ name: "purchase", value: Number(payment.amount), transactionId: payment.id });
  }
}
