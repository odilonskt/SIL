import { saveConsent } from "@/lib/consent";

import { gaPageParams, getGaId, stopGa, trackGa, trackGaPurchases } from "./ga";

const ID = "G-ABC1234567";

const sent = () => (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
const events = () => sent().filter(([command]) => command === "event");
const disabled = () => (window as unknown as Record<string, boolean>)[`ga-disable-${ID}`];

beforeEach(() => {
  localStorage.clear();
  delete window.gtag;
  delete window.dataLayer;
  process.env.NEXT_PUBLIC_GA_ID = ID;
  window.history.pushState({}, "", "/precos");
});

afterAll(() => {
  delete process.env.NEXT_PUBLIC_GA_ID;
});

describe("Google Analytics", () => {
  it("ID de exemplo ou fora do formato é ignorado", () => {
    process.env.NEXT_PUBLIC_GA_ID = "G-XXXXXXXXXX";
    expect(getGaId()).toBeNull();
    process.env.NEXT_PUBLIC_GA_ID = "G-ABC123&x=1";
    expect(getGaId()).toBeNull();
  });

  it("nada carrega sem consentimento dado num aviso que já citava o GA", () => {
    trackGa({ name: "page_view" });
    saveConsent(true); // "sim" antigo, de quando só havia o Clarity
    trackGa({ name: "page_view" });
    saveConsent(false, undefined, true);
    trackGa({ name: "page_view" });
    expect(window.gtag).toBeUndefined();
  });

  it("com consentimento, configura uma vez e sem page_view automático", () => {
    saveConsent(true, undefined, true);
    trackGa({ name: "page_view" });
    trackGa({ name: "sign_up", params: { method: "email" } });
    const configs = sent().filter(([command]) => command === "config");
    expect(configs).toHaveLength(1);
    expect(configs[0][2]).toMatchObject({ send_page_view: false, allow_google_signals: false });
    expect(events().map(([, name]) => name)).toEqual(["page_view", "sign_up"]);
    expect(sent()[0]).toEqual([
      "consent",
      "default",
      expect.objectContaining({ analytics_storage: "denied", ad_storage: "denied" }),
    ]);
  });

  it("o endereço sai sem token, e-mail nem id; só os parâmetros de campanha ficam", () => {
    window.history.pushState(
      {},
      "",
      "/canvas/3f2b8c1e-9a4d-4f6b-8c2a-1d5e7f9a0b3c?token=segredo&email=a@b.com&utm_source=x"
    );
    expect(gaPageParams().page_location).toBe("http://localhost/canvas/:id?utm_source=x");
  });

  it("admin, staff e telas com token no endereço não são medidos", () => {
    saveConsent(true, undefined, true);
    for (const path of ["/admin/funil", "/staff/support", "/reset-password?token=segredo"]) {
      window.history.pushState({}, "", path);
      trackGa({ name: "page_view" });
    }
    expect(window.gtag).toBeUndefined();
  });

  it("com contêiner do Tag Manager: só após o aceite, sem GA direto e com o evento na fila", () => {
    process.env.NEXT_PUBLIC_GTM_ID = "GTM-ABC1234";
    document.head.innerHTML = "";
    trackGa({ name: "page_view" });
    expect(document.head.querySelector("script")).toBeNull();

    saveConsent(true, undefined, true);
    trackGa({ name: "page_view" });
    trackGa({ name: "sign_up", params: { method: "email" } });
    const scripts = [...document.head.querySelectorAll("script")].map((script) => script.src);
    expect(scripts).toEqual(["https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234"]);
    expect(sent().filter(([command]) => command === "config")).toHaveLength(0);
    expect(window.dataLayer).toContainEqual(
      expect.objectContaining({ event: "sign_up", method: "email" })
    );
    delete process.env.NEXT_PUBLIC_GTM_ID;
  });

  it("compra: só confirmada, uma vez por transação", () => {
    saveConsent(true, undefined, true);
    const paid = {
      id: "tx-1",
      status: "CONFIRMED",
      amount: 49.9,
      createdAt: new Date().toISOString(),
    };
    trackGaPurchases([paid, { ...paid, id: "tx-2", status: "PENDING" }]);
    trackGaPurchases([paid]);
    expect(events()).toHaveLength(1);
    expect(events()[0][2]).toMatchObject({ transaction_id: "tx-1", value: 49.9 });
  });

  it("retirar o consentimento desliga o envio e apaga os cookies do GA", () => {
    document.cookie = "_ga=1; path=/";
    document.cookie = "outro=1; path=/";
    stopGa(true);
    expect(disabled()).toBe(true);
    expect(document.cookie).not.toContain("_ga=");
    expect(document.cookie).toContain("outro=1");
  });
});
