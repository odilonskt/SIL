import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { BotAnalyticsSection } from "./bot-analytics-section";

const get = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string) => get(url) },
}));

const BOT = {
  botTemplateId: "bot-1",
  name: "Ofertas Tech",
  campaigns: 1,
  sent: 10,
  clicks: 25,
  clicksPerSent: 2.5,
  topProducts: [{ id: "p1", name: "Fone Bluetooth", clicks: 15 }],
};

const respond = (bots: unknown[]) => Promise.resolve({ data: { period: "weekly", bots } });

describe("BotAnalyticsSection", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("mostra envios, cliques, cliques por envio e top produtos, sem falar em conversão", async () => {
    get.mockReturnValue(respond([BOT]));

    const { container } = renderWithIntl(<BotAnalyticsSection />);

    expect(await screen.findByText("Ofertas Tech")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("25")).toBeInTheDocument();
    expect(screen.getByText("Cliques por envio")).toBeInTheDocument();
    expect(screen.getByText("2,5")).toBeInTheDocument();
    expect(screen.getByText(/Fone Bluetooth \(15 cliques\)/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/convers|CTR|venda/i);
    expect(get).toHaveBeenCalledWith("/analytics/bots?period=weekly");
  });

  it("mostra traço quando não há envios", async () => {
    get.mockReturnValue(respond([{ ...BOT, sent: 0, clicksPerSent: null, topProducts: [] }]));

    renderWithIntl(<BotAnalyticsSection />);

    expect(await screen.findByText("—")).toBeInTheDocument();
  });

  it("trocar o período recarrega do backend com o período certo", async () => {
    get.mockReturnValue(respond([BOT]));
    renderWithIntl(<BotAnalyticsSection />);
    await screen.findByText("Ofertas Tech");

    fireEvent.click(screen.getByRole("button", { name: "Últimos 30 dias" }));

    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/analytics/bots?period=monthly"));
    expect(screen.getByRole("button", { name: "Últimos 30 dias" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("estado vazio", async () => {
    get.mockReturnValue(respond([]));

    renderWithIntl(<BotAnalyticsSection />);

    expect(await screen.findByText("Você ainda não ativou nenhum bot.")).toBeInTheDocument();
  });

  it("erro com Tentar novamente que busca de novo", async () => {
    get.mockRejectedValueOnce(new Error("boom"));
    get.mockReturnValue(respond([BOT]));

    renderWithIntl(<BotAnalyticsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Ofertas Tech")).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
