import { readFileSync } from "node:fs";
import { join } from "node:path";

import { screen, waitFor } from "@testing-library/react";
import { createTranslator } from "use-intl/core";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import pt from "../../../messages/pt.json";

import { PlansSection } from "./plans-section";

jest.mock("next-intl/server", () => ({
  getLocale: () => Promise.resolve("pt"),
  getTranslations: (namespace: string) =>
    Promise.resolve(createTranslator({ locale: "pt", messages: pt, namespace } as never)),
}));
jest.mock("@/lib/api", () => ({ __esModule: true, default: { get: jest.fn() } }));

global.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
  root = null;
  rootMargin = "";
  thresholds = [];
};

const LOCALES = ["pt", "en", "es", "ja", "ko", "zh", "ar"];
const MONEY = /R\$|US\$|\$\d|€|£|¥|\d[.,]\d\d/i;
const sourcePath = join(__dirname, "plans-section.tsx");
const plans = (l: string): Record<string, string> =>
  (
    JSON.parse(readFileSync(join(__dirname, `../../../messages/${l}.json`), "utf8")) as {
      Plans: Record<string, string>;
    }
  ).Plans;

const plan = (over: object) => ({
  id: "p",
  tier: "STARTER",
  billingCycle: "MONTHLY",
  name: "x",
  priceInCents: 1234,
  maxAffiliateLinksPerMonth: 1,
  apiEnabled: false,
  maxApiRequestsPerMonth: null,
  maxPublicationsPerMonth: null,
  maxTeamMembers: 1,
  ...over,
});

async function renderSection() {
  return renderWithIntl(await PlansSection());
}

describe("PlansSection", () => {
  afterEach(() => jest.resetAllMocks());

  it("tem o CTA Começar grátis para /register e o link para /precos", async () => {
    (api.get as jest.Mock).mockRejectedValue(new Error("x"));
    await renderSection();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveTextContent(pt.Nav.ctaPrimary);
    expect(links[0]).toHaveAttribute("href", "/register");
    expect(links[1]).toHaveAttribute("href", "/precos");
  });

  it("mostra 'A partir de' com o menor preço pago mensal vindo da API", async () => {
    (api.get as jest.Mock).mockResolvedValue({
      data: [
        plan({ id: "free", tier: "FREE", priceInCents: 0 }),
        plan({ id: "pro", tier: "PRO", priceInCents: 4321 }),
        plan({ id: "st", priceInCents: 1234 }),
        plan({ id: "st-y", billingCycle: "YEARLY", priceInCents: 100 }),
      ],
    });
    await renderSection();
    expect(await screen.findByText(/A partir de.*12,34.*\/mês/)).toBeInTheDocument();
  });

  it("não mostra nada de preço se a API falhar", async () => {
    (api.get as jest.Mock).mockRejectedValue(new Error("x"));
    await renderSection();
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByText(/A partir de/)).toBeNull();
  });

  it("não mostra nada sem plano pago nem com resposta inesperada", async () => {
    (api.get as jest.Mock).mockResolvedValue({ data: [plan({ tier: "FREE", priceInCents: 0 })] });
    const { unmount } = await renderSection();
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByText(/A partir de/)).toBeNull();
    unmount();
    (api.get as jest.Mock).mockResolvedValue({ data: { count: 0 } });
    await renderSection();
    expect(screen.queryByText(/A partir de/)).toBeNull();
  });

  it("não tem valor monetário digitado no código nem nas mensagens", () => {
    expect(readFileSync(sourcePath, "utf8")).not.toMatch(MONEY);
    expect(readFileSync(join(__dirname, "starting-price.tsx"), "utf8")).not.toMatch(MONEY);
    for (const l of LOCALES) {
      expect(JSON.stringify(plans(l))).not.toMatch(MONEY);
    }
  });

  it("existe nos 7 idiomas", () => {
    for (const l of LOCALES) {
      expect(Object.keys(plans(l))).toEqual(Object.keys(pt.Plans));
    }
  });
});
