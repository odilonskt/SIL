/**
 * Fila `dataLayer` única da página, dividida entre Google Analytics, Google Tag Manager e Google Ads. Todo
 * consentimento nasce negado; cada finalidade libera só o seu.
 */
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

type Consent = Record<string, "granted" | "denied">;

const configured = new WeakMap<object, Set<string>>();

function queue(): NonNullable<Window["gtag"]> {
  if (!window.gtag) {
    window.dataLayer = window.dataLayer ?? [];
    window.gtag = function () {
      // O gtag.js só entende o objeto `arguments`; um array é ignorado.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
    });
    window.gtag("js", new Date());
  }
  return window.gtag;
}

/** Carrega o script uma vez por página; `before` roda só nessa primeira vez. */
function loadOnce(domId: string, path: string, before?: () => void): void {
  if (document.getElementById(domId)) {
    return;
  }
  before?.();
  const script = document.createElement("script");
  script.id = domId;
  script.async = true;
  script.src = `https://www.googletagmanager.com/${path}`;
  document.head.appendChild(script);
}

export function loadGtag(
  id: string,
  consent: Consent,
  config: Record<string, unknown>,
  page: Record<string, unknown>
): NonNullable<Window["gtag"]> {
  const gtag = queue();
  loadOnce("google-gtag", `gtag/js?id=${encodeURIComponent(id)}`);
  gtag("consent", "update", consent);
  gtag("set", page);
  const ids = configured.get(gtag) ?? new Set<string>();
  if (!ids.has(id)) {
    configured.set(gtag, ids.add(id));
    gtag("config", id, config);
  }
  return gtag;
}

/** Contêiner do Tag Manager: as etiquetas ficam no painel dele, aqui só o consentimento e a fila. */
export function loadGtm(id: string, consent: Consent, page: Record<string, unknown>): void {
  const gtag = queue();
  gtag("consent", "update", consent);
  gtag("set", page);
  loadOnce("google-gtm", `gtm.js?id=${encodeURIComponent(id)}`, () =>
    window.dataLayer!.push({ "gtm.start": Date.now(), event: "gtm.js" })
  );
}
