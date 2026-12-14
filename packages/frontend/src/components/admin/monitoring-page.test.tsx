import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { getAiMonitoring, getHealthMonitoring } from "@/lib/api";
import { intlMock } from "@/test-utils/intl-mock";

import { MonitoringPage } from "./monitoring-page";

jest.mock("next-intl", () => intlMock);
jest.mock("@/lib/api", () => ({
  getAiMonitoring: jest.fn(),
  getHealthMonitoring: jest.fn(),
}));

const mockedAi = getAiMonitoring as jest.Mock;
const mockedHealth = getHealthMonitoring as jest.Mock;

const AI = {
  month: "2026-12",
  calls: 1234,
  promptTokens: 1_500_000,
  outputTokens: 200_000,
  estimatedCostBrl: 12.5,
  budgetBrl: 50,
  usagePercent: 25,
  alert: "ok",
};
const HEALTH = { version: "1.2.3", uptimeSeconds: 90_061, database: "up", redis: "up" };

const REFRESH = "Atualizar";

/** Espera a primeira busca terminar, para nenhum setState vazar para depois do teste. */
async function renderPage() {
  render(<MonitoringPage />);
  await screen.findByText("1.2.3");
}

describe("MonitoringPage", () => {
  beforeEach(() => {
    mockedAi.mockResolvedValue(AI);
    mockedHealth.mockResolvedValue(HEALTH);
  });
  afterEach(() => jest.resetAllMocks());

  it("mostra custo em reais, barra com aria-valuenow, números e saúde", async () => {
    await renderPage();

    expect(await screen.findByText(/R\$\s?12,50/)).toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(screen.getByText("Dentro do orçamento.")).toBeInTheDocument();
    expect(screen.getByText("1.234")).toBeInTheDocument();
    expect(screen.getByText("1.500.000")).toBeInTheDocument();
    expect(screen.getByText("1d 1h 1min")).toBeInTheDocument();
    expect(screen.getByText("1.2.3")).toBeInTheDocument();
    expect(screen.getAllByText("Ativo")).toHaveLength(2);
  });

  it("alerta de 80% aparece em texto", async () => {
    mockedAi.mockResolvedValue({ ...AI, estimatedCostBrl: 40, usagePercent: 80, alert: "warning" });
    await renderPage();

    expect(await screen.findByText(/Atenção: 80% do orçamento mensal/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "80");
  });

  it("estouro limita a barra em 100 e avisa que a geração continua", async () => {
    mockedAi.mockResolvedValue({
      ...AI,
      estimatedCostBrl: 75,
      usagePercent: 150,
      alert: "exceeded",
    });
    await renderPage();

    expect(await screen.findByText(/Orçamento estourado: 150%/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });

  it("erro na IA não derruba a saúde e o botão tenta de novo", async () => {
    mockedAi.mockRejectedValueOnce(new Error("boom"));
    await renderPage();

    expect(await screen.findByText("Erro ao carregar o uso de IA.")).toBeInTheDocument();
    expect(await screen.findByText("1.2.3")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Tentar novamente" })[0]);
    expect(await screen.findByText(/R\$\s?12,50/)).toBeInTheDocument();
    expect(mockedAi).toHaveBeenCalledTimes(2);
  });

  it("Redis fora do ar aparece em texto", async () => {
    mockedHealth.mockResolvedValue({ ...HEALTH, redis: "down" });
    await renderPage();

    expect(await screen.findByText("Fora do ar")).toBeInTheDocument();
    expect(screen.getAllByText("Ativo")).toHaveLength(1);
  });

  it("botão Atualizar busca os dois blocos de novo", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: REFRESH }));
    await waitFor(() => expect(mockedAi).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(mockedHealth).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: REFRESH })).toBeEnabled());
  });

  it("atualiza sozinha a cada 60 s", async () => {
    jest.useFakeTimers();
    try {
      render(<MonitoringPage />);
      await screen.findByText("1.2.3");
      expect(mockedAi).toHaveBeenCalledTimes(1);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });
      expect(mockedAi).toHaveBeenCalledTimes(2);
      expect(mockedHealth).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
