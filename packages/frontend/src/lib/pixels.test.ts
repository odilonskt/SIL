import { saveConsent } from "@/lib/consent";

import { getAdsConfig, trackAd, trackPurchases } from "./pixels";

const images: string[] = [];

beforeAll(() => {
  Object.defineProperty(window, "Image", {
    value: class {
      referrerPolicy = "";
      set src(value: string) {
        images.push(value);
      }
    },
  });
});

beforeEach(() => {
  images.length = 0;
  localStorage.clear();
  process.env.NEXT_PUBLIC_META_PIXEL_ID = "123456789012345";
  window.history.pushState({}, "", "/settings/billing?status=success&plan=PRO&email=a@b.com");
});

afterAll(() => {
  delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
});

const paid = {
  id: "tx-1",
  status: "CONFIRMED",
  amount: 49.9,
  createdAt: new Date().toISOString(),
};

describe("pixels de anúncios", () => {
  it("ID fora do formato é ignorado", () => {
    process.env.NEXT_PUBLIC_META_PIXEL_ID = "123&ev=x";
    expect(getAdsConfig().metaPixelId).toBeNull();
  });

  it("consentimento só de análise (antigo) não libera anúncio; recusar também não", () => {
    saveConsent(true);
    trackAd({ name: "pricing_view" });
    saveConsent(true, false);
    trackAd({ name: "pricing_view" });
    expect(images).toHaveLength(0);
  });

  it("não envia query string da tela e não roda em tela logada fora da cobrança", () => {
    saveConsent(false, true);
    trackAd({ name: "checkout_start", value: 49.9 });
    expect(images).toHaveLength(1);
    expect(images[0]).not.toMatch(/status|plan=|a%40b|email/);
    window.history.pushState({}, "", "/admin/funil");
    trackAd({ name: "pricing_view" });
    expect(images).toHaveLength(1);
  });

  it("compra: só confirmado e recente, uma vez por transação", () => {
    saveConsent(false, true);
    const old = { ...paid, id: "tx-old", createdAt: "2020-01-01T00:00:00Z" };
    const pending = { ...paid, id: "tx-pending", status: "PENDING" };
    trackPurchases([paid, old, pending]);
    trackPurchases([paid, old, pending]);
    expect(images).toHaveLength(1);
    expect(images[0]).toContain("ev=Purchase");
    expect(images[0]).toContain("eid=tx-1");
  });
});
