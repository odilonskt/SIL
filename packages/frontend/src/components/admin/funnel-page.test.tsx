import { fireEvent, screen } from "@testing-library/react";

import { getSalesFunnel } from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { FunnelPage } from "./funnel-page";

jest.mock("@/lib/api", () => ({ getSalesFunnel: jest.fn() }));

const api = jest.mocked(getSalesFunnel);

const funnel = {
  days: 30,
  pricingViews: 200,
  subscribeClicks: 40,
  checkoutsCreated: 10,
  paid: 6,
  pending: 2,
  failed: 1,
  expired: 1,
};

afterEach(() => jest.resetAllMocks());

describe("FunnelPage", () => {
  it("mostra as etapas e avisa que acessos não são pessoas", async () => {
    api.mockResolvedValue(funnel);
    renderWithIntl(<FunnelPage />);
    expect(await screen.findByText("200")).toBeInTheDocument();
    expect(screen.getByText(/não pessoas/i)).toBeInTheDocument();
  });

  it("sem dados: estado vazio", async () => {
    api.mockResolvedValue({
      ...funnel,
      pricingViews: 0,
      subscribeClicks: 0,
      checkoutsCreated: 0,
      paid: 0,
    });
    renderWithIntl(<FunnelPage />);
    expect(await screen.findByText(/nenhum acesso/i)).toBeInTheDocument();
  });

  it("erro: tentar de novo busca outra vez", async () => {
    api.mockRejectedValue(new Error("x"));
    renderWithIntl(<FunnelPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(api).toHaveBeenCalledTimes(2);
  });
});
