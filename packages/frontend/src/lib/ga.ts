/**
 * Google Analytics 4 (BR-SEC-019), direto (`G-`) ou por um contêiner do Tag Manager (`GTM-`, que tem prioridade para
 * não contar em dobro). Nada roda sem ID válido, sem o consentimento de análise dado num aviso que já citava o GA,
 * nem no admin, no staff e nas telas com token no endereço. Nunca sai e-mail, nome ou id de usuário; o endereço vai
 * sem parâmetros (fora os de campanha) e com ids trocados por ":id".
 */
import { getClarityProjectId, isClarityExcludedPath } from "@/lib/clarity";
import { readConsent } from "@/lib/consent";
import { loadGtag, loadGtm } from "@/lib/gtag";
import { takeNewPurchases, type PurchasePayment } from "@/lib/purchases";

const SENT_KEY = "sil.gaPurchases";
const CAMPAIGN_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "gbraid",
  "wbraid",
];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
// Links com segredo na query: o contêiner do Tag Manager lê o endereço sozinho, então nem carrega nelas.
const SECRET_PATHS =
  /^\/(reset-password|verify-email|status\/(confirm|unsubscribe)|auth\/vincular|redeem)(\/|$)/;

export function getGaId(): string | null {
  const id = process.env.NEXT_PUBLIC_GA_ID?.trim() ?? "";
  // "G-XXXXXXXXXX" é o exemplo do .env, não uma propriedade.
  return /^G-(?!X+$)[A-Z0-9]{6,20}$/.test(id) ? id : null;
}

export function getGtmId(): string | null {
  const id = process.env.NEXT_PUBLIC_GTM_ID?.trim() ?? "";
  return /^GTM-(?!X+$)[A-Z0-9]{4,12}$/.test(id) ? id : null;
}

/** ID da etiqueta do Google em uso: o contêiner, se houver, senão o GA4 direto. */
export function getGoogleTagId(): string | null {
  return getGtmId() ?? getGaId();
}

/** Existe alguma ferramenta de análise de uso configurada (o que faz o aviso de cookies perguntar). */
export function hasAnalytics(): boolean {
  return !!getClarityProjectId() || !!getGoogleTagId();
}

export function gaAllowed(): boolean {
  const consent = readConsent();
  const { pathname } = window.location;
  return (
    !!getGoogleTagId() &&
    consent?.analytics === true &&
    consent.ga === true &&
    !isClarityExcludedPath(pathname) &&
    !SECRET_PATHS.test(pathname)
  );
}

export function gaPageParams() {
  const url = new URL(window.location.href);
  const campaign = new URLSearchParams(
    [...url.searchParams].filter(([name]) => CAMPAIGN_PARAMS.includes(name))
  ).toString();
  let referrer = "";
  try {
    referrer = new URL(document.referrer).origin;
  } catch {
    // sem referrer
  }
  return {
    page_location:
      url.origin + url.pathname.replace(UUID, ":id") + (campaign ? `?${campaign}` : ""),
    page_referrer: referrer,
  };
}

function setDisabled(id: string, disabled: boolean): void {
  // Chave oficial de desligamento do gtag.js para uma propriedade.
  (window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = disabled;
}

type GaEvent =
  | { name: "page_view" }
  | { name: "sign_up"; params: { method: "email" } }
  | { name: "begin_checkout"; params: { value: number; currency: "BRL" } }
  | { name: "purchase"; params: { value: number; currency: "BRL"; transaction_id: string } };

export function trackGa(event: GaEvent): void {
  if (!gaAllowed()) {
    return;
  }
  const params = "params" in event ? event.params : {};
  const gtm = getGtmId();
  if (gtm) {
    const page = gaPageParams();
    loadGtm(gtm, { analytics_storage: "granted" }, page);
    // O gatilho do contêiner é um "evento personalizado" com este nome.
    window.dataLayer!.push({ event: event.name, ...page, ...params });
    return;
  }
  const id = getGaId()!;
  setDisabled(id, false);
  const gtag = loadGtag(
    id,
    { analytics_storage: "granted" },
    {
      // O page_view é enviado por nós, com o endereço já limpo.
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      // Cookie só neste host: dá para apagar quando o consentimento é retirado.
      cookie_domain: "none",
    },
    gaPageParams()
  );
  gtag("event", event.name, { send_to: id, ...params });
}

export function trackGaPurchases(payments: PurchasePayment[]): void {
  if (!gaAllowed()) {
    return;
  }
  for (const payment of takeNewPurchases(SENT_KEY, payments)) {
    trackGa({
      name: "purchase",
      params: { value: Number(payment.amount), currency: "BRL", transaction_id: payment.id },
    });
  }
}

/** Saiu para uma tela excluída ou retirou o consentimento: para de enviar e, se retirou, apaga os cookies do GA. */
export function stopGa(withdrawn: boolean): void {
  if (!getGoogleTagId()) {
    return;
  }
  const id = getGaId();
  if (id) {
    setDisabled(id, true);
  }
  if (!withdrawn) {
    return;
  }
  // shortcut: o contêiner já carregado só sai no próximo carregamento; até lá vale o consentimento negado.
  window.gtag?.("consent", "update", { analytics_storage: "denied" });
  const host = window.location.hostname;
  // Etiqueta configurada no contêiner pode gravar o cookie no domínio pai.
  const domains = ["", `; domain=${host}`, `; domain=.${host.split(".").slice(-2).join(".")}`];
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0].trim();
    if (name === "_ga" || name.startsWith("_ga_")) {
      for (const domain of domains) {
        document.cookie = `${name}=; path=/; max-age=0${domain}`;
      }
    }
  }
}
