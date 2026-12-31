import { readFileSync } from "node:fs";
import { join } from "node:path";

import { saveConsent } from "@/lib/consent";

import {
  GA_EVENTS,
  gaPageParams,
  getGaId,
  stopGa,
  trackGa,
  trackGaPurchases,
  trackGaRequest,
  type GaEvent,
} from "./ga";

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

describe("registro de eventos (LGPD)", () => {
  const doc = readFileSync(join(process.cwd(), "../../docs/GOOGLE_ANALYTICS.md"), "utf8");
  const PII = /e-?mail|phone|telefone|cpf|cnpj|user_?id|address|endereco|^(name|ip)$/i;

  it.each(Object.entries(GA_EVENTS))(
    "%s: sem dado pessoal e registrado na tabela",
    (name, params) => {
      const row = doc.split("\n").find((line) => line.startsWith(`| \`${name}\` |`)) ?? "";
      expect(row).not.toBe("");
      for (const key of [name, ...params]) {
        expect(key).not.toMatch(PII);
      }
      for (const key of params) {
        expect(row).toContain(`\`${key}\``);
      }
    }
  );

  const sentEvents = () => events().map(([, name, data]) => [name, data]);

  it("da chamada à API só saem o evento e o código; segredo, texto e link não", () => {
    saveConsent(true, undefined, true);
    trackGaRequest("put", "/marketplace-tags", '{"marketplace":"SHOPEE","affiliateTag":"segredo"}');
    trackGaRequest("post", "/automation/connections", '{"platform":"a@b.com","label":"Meu grupo"}');
    trackGaRequest("post", "/sales-posts/compose", '{"text":"oferta","scheduledAt":"2027-01-01"}');
    trackGaRequest("get", "/sales-posts/compose");
    trackGaRequest("post", "/payments/checkout", '{"planId":"x"}');
    expect(sentEvents()).toEqual([
      ["connect_marketplace", { send_to: ID, marketplace: "shopee" }],
      ["connect_channel", { send_to: ID, channel_type: "outro" }],
      ["schedule_post", { send_to: ID }],
    ]);
  });

  it("parâmetro fora do registro ou com e-mail é descartado", () => {
    saveConsent(true, undefined, true);
    trackGa({
      name: "sign_up",
      params: { method: "a@b.com", email: "a@b.com" },
    } as unknown as GaEvent);
    expect(sentEvents()).toEqual([["sign_up", { send_to: ID }]]);
  });

  it("marca a visita que veio de um assistente de IA", () => {
    window.history.pushState({}, "", "/precos?utm_source=chatgpt.com");
    expect(gaPageParams().is_ai_referred).toBe(true);
    window.history.pushState({}, "", "/precos?utm_source=google");
    expect(gaPageParams().is_ai_referred).toBe(false);
  });
});
