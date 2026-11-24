import { fireEvent, screen, waitFor } from "@testing-library/react";

import * as client from "@/lib/api";
import { expectNoA11yViolations } from "@/test-utils/axe";
import { renderWithIntl } from "@/test-utils/intl";

import { ChannelAnalyticsView } from "./channel-analytics-view";

jest.mock("@/lib/api", () => ({
  getChannelAnalytics: jest.fn(),
  getAudienceAnalytics: jest.fn(),
  getCorrelationsAnalytics: jest.fn(),
}));

const channels = jest.mocked(client.getChannelAnalytics);
const audience = jest.mocked(client.getAudienceAnalytics);
const correlations = jest.mocked(client.getCorrelationsAnalytics);

const emptyChannels = (period: "weekly" | "monthly" = "weekly") => ({
  period,
  timezone: "UTC",
  total: 0,
  truncated: false,
  series: [],
});
const emptyAudience = () => ({
  period: "weekly" as const,
  n: 0,
  truncated: false,
  devices: { mobile: 0, desktop: 0, tablet: 0, other: 0 },
  browsers: {},
});
const insufficient = (n: number) => ({
  period: "weekly" as const,
  timezone: "UTC",
  truncated: false,
  hourOfDay: { sufficient: false, n },
  channel: { sufficient: false, n },
});

beforeEach(() => {
  jest.resetAllMocks();
  channels.mockResolvedValue(emptyChannels());
  audience.mockResolvedValue(emptyAudience());
  correlations.mockResolvedValue(insufficient(0));
});

describe("ChannelAnalyticsView", () => {
  it("carregando: esqueletos e anúncio para leitor de tela", () => {
    channels.mockReturnValue(new Promise(() => undefined));
    audience.mockReturnValue(new Promise(() => undefined));
    correlations.mockReturnValue(new Promise(() => undefined));
    const { container } = renderWithIntl(<ChannelAnalyticsView />);

    expect(container.querySelectorAll("[class*='animate-pulse']")).toHaveLength(3);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando análises");
  });

  it("estado vazio real: sem números, sem barras e sem dados inventados", async () => {
    renderWithIntl(<ChannelAnalyticsView />);

    expect(await screen.findByText(/Nenhum clique no período/)).toBeInTheDocument();
    expect(screen.getByText(/Sem cliques no período para mostrar o público/)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    expect(screen.queryByText(/Exemplo/)).not.toBeInTheDocument();
  });

  it("mostra canais com 'Sem origem', total e a tabela por dia como alternativa textual", async () => {
    channels.mockResolvedValue({
      period: "weekly",
      timezone: "UTC",
      total: 8,
      truncated: false,
      series: [
        { bucket: "2026-11-12T00:00:00.000Z", platform: "TELEGRAM", clicks: 5 },
        { bucket: "2026-11-12T00:00:00.000Z", platform: null, clicks: 1 },
        { bucket: "2026-11-13T00:00:00.000Z", platform: "DISCORD", clicks: 2 },
      ],
    });
    const { container } = renderWithIntl(<ChannelAnalyticsView />);

    expect(await screen.findByText("8 cliques no período")).toBeInTheDocument();
    const lists = screen.getAllByRole("list");
    expect(lists[0]).toHaveTextContent("Telegram");
    expect(lists[0]).toHaveTextContent("Discord");
    expect(lists[0]).toHaveTextContent("Sem origem");
    expect(lists[0]).toHaveTextContent("62.5%");

    const table = screen.getByRole("table");
    expect(table).toHaveTextContent("2026-11-12");
    expect(screen.getAllByRole("row")).toHaveLength(4);
    await expectNoA11yViolations(container);
  });

  it("público agregado: dispositivos e navegadores, sem dado pessoal na tela", async () => {
    audience.mockResolvedValue({
      period: "weekly",
      n: 4,
      truncated: false,
      devices: { mobile: 3, desktop: 1, tablet: 0, other: 0 },
      browsers: { Chrome: 3, Other: 1 },
    });
    const { container } = renderWithIntl(<ChannelAnalyticsView />);

    expect(await screen.findByText("Amostra: 4 cliques")).toBeInTheDocument();
    expect(screen.getByText("Celular")).toBeInTheDocument();
    expect(screen.getByText("Computador")).toBeInTheDocument();
    expect(screen.queryByText("Tablet")).not.toBeInTheDocument();
    expect(screen.getByText("Chrome")).toBeInTheDocument();
    expect(screen.getByText("Outro", { selector: "span" })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b|Mozilla/);
  });

  it("amostra insuficiente: mostra 'dados insuficientes' com n, vindo de `sufficient`, sem séries", async () => {
    correlations.mockResolvedValue(insufficient(29));
    renderWithIntl(<ChannelAnalyticsView />);

    expect(
      await screen.findByText("Dados insuficientes: 29 cliques até agora.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Cliques por hora/)).not.toBeInTheDocument();
  });

  it("amostra suficiente: distribuição por hora e canal, com aviso de que correlação não é causalidade", async () => {
    correlations.mockResolvedValue({
      period: "weekly",
      timezone: "UTC",
      truncated: false,
      hourOfDay: {
        sufficient: true,
        n: 30,
        series: [
          { hour: 9, clicks: 0 },
          { hour: 10, clicks: 24 },
          { hour: 23, clicks: 6 },
        ],
      },
      channel: {
        sufficient: true,
        n: 30,
        series: [
          { platform: "TELEGRAM", clicks: 24 },
          { platform: null, clicks: 6 },
        ],
      },
    });
    renderWithIntl(<ChannelAnalyticsView />);

    expect(await screen.findByText("Amostra: 30 cliques")).toBeInTheDocument();
    expect(screen.getByText("10:00")).toBeInTheDocument();
    expect(screen.getByText("23:00")).toBeInTheDocument();
    expect(screen.queryByText("09:00")).not.toBeInTheDocument();
    expect(screen.getByText(/Correlação não é causalidade/)).toBeInTheDocument();
  });

  it("aviso quando a API trunca a janela de cliques", async () => {
    channels.mockResolvedValue({
      ...emptyChannels(),
      total: 100000,
      truncated: true,
      series: [{ bucket: "2026-11-12T00:00:00.000Z", platform: "TELEGRAM", clicks: 100000 }],
    });
    renderWithIntl(<ChannelAnalyticsView />);

    expect(await screen.findByText(/só os mais recentes/)).toBeInTheDocument();
  });

  it("período: grupo de rádios nativo (teclado) e trocar refaz as 3 buscas com monthly", async () => {
    renderWithIntl(<ChannelAnalyticsView />);
    await screen.findByText(/Nenhum clique no período/);

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(2);
    expect(new Set(radios.map((r) => r.getAttribute("name"))).size).toBe(1);
    expect(screen.getByRole("radio", { name: "Últimos 7 dias" })).toBeChecked();
    expect(channels).toHaveBeenLastCalledWith("weekly");

    fireEvent.click(screen.getByRole("radio", { name: "Últimos 30 dias" }));

    await waitFor(() => expect(channels).toHaveBeenLastCalledWith("monthly"));
    expect(audience).toHaveBeenLastCalledWith("monthly");
    expect(correlations).toHaveBeenLastCalledWith("monthly");
    expect(screen.getByRole("radio", { name: "Últimos 30 dias" })).toBeChecked();
  });

  it("erro numa seção não derruba as outras; tentar de novo busca só ela", async () => {
    channels.mockRejectedValueOnce(new Error("boom"));
    channels.mockResolvedValueOnce({
      period: "weekly",
      timezone: "UTC",
      total: 2,
      truncated: false,
      series: [{ bucket: "2026-11-12T00:00:00.000Z", platform: "DISCORD", clicks: 2 }],
    });
    audience.mockResolvedValue({
      period: "weekly",
      n: 1,
      truncated: false,
      devices: { mobile: 1, desktop: 0, tablet: 0, other: 0 },
      browsers: { Safari: 1 },
    });
    renderWithIntl(<ChannelAnalyticsView />);

    const alert = await screen.findByRole("alert");
    expect(alert).not.toHaveTextContent("boom");
    expect(await screen.findByText("Safari")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("2 cliques no período")).toBeInTheDocument();
    expect(channels).toHaveBeenCalledTimes(2);
    expect(audience).toHaveBeenCalledTimes(1);
  });

  it("textos em inglês também existem (namespace nos dois catálogos)", async () => {
    renderWithIntl(<ChannelAnalyticsView />, "en");
    expect(await screen.findByText(/Share your links to see the channels/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Last 30 days" })).toBeInTheDocument();
  });
});
