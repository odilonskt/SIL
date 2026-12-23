import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { DynamicDashboard } from "./dynamic-dashboard";

const mockGet = jest.fn<Promise<unknown>, [string]>();
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url) },
}));

const STATS = { totalLinks: 10, totalClicks: 25, totalCampaigns: 3, activeCampaigns: 2 };
const PIPELINE = { scheduled: 2, queued: 4, published: 7, failed: 1 };
const ZEROS = { totalLinks: 0, totalClicks: 0, totalCampaigns: 0, activeCampaigns: 0 };
const PIPELINE_ZEROS = { scheduled: 0, queued: 0, published: 0, failed: 0 };

function mockRoutes(routes: { stats: () => Promise<unknown>; pipeline: () => Promise<unknown> }) {
  mockGet.mockImplementation((url: string) =>
    url === "/analytics/stats" ? routes.stats() : routes.pipeline()
  );
}

const ok = (data: unknown) => () => Promise.resolve({ data });
const fail = () => () => Promise.reject(new Error("boom"));

function card(label: string) {
  return within(screen.getByRole("group", { name: label }));
}

describe("DynamicDashboard", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("mostra só os valores devolvidos pela API", async () => {
    mockRoutes({ stats: ok(STATS), pipeline: ok(PIPELINE) });
    render(<DynamicDashboard />);

    await waitFor(() => expect(card("Campanhas ativas").getByText("2")).toBeInTheDocument());
    expect(card("Links gerados").getByText("10")).toBeInTheDocument();
    expect(card("Cliques totais").getByText("25")).toBeInTheDocument();
    expect(card("Posts na fila").getByText("4")).toBeInTheDocument();
    expect(card("Posts publicados").getByText("7")).toBeInTheDocument();
    expect(card("Posts com falha").getByText("1")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("mostra zero como zero, sem erro", async () => {
    mockRoutes({ stats: ok(ZEROS), pipeline: ok(PIPELINE_ZEROS) });
    render(<DynamicDashboard />);

    await waitFor(() => expect(card("Campanhas ativas").getByText("0")).toBeInTheDocument());
    for (const label of [
      "Links gerados",
      "Cliques totais",
      "Posts na fila",
      "Posts publicados",
      "Posts com falha",
    ]) {
      expect(card(label).getByText("0")).toBeInTheDocument();
    }
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("mostra esqueletos e nenhum número enquanto carrega", () => {
    mockRoutes({ stats: () => new Promise(() => {}), pipeline: () => new Promise(() => {}) });
    const { container } = render(<DynamicDashboard />);

    expect(container.querySelectorAll("[data-slot='skeleton']").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();
  });

  it("mostra alerta e 'Tentar novamente' quando as duas APIs falham, sem números", async () => {
    mockRoutes({ stats: fail(), pipeline: fail() });
    render(<DynamicDashboard />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os números agora."
    );
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();
  });

  it("tentar novamente chama as duas rotas de novo e mostra os valores", async () => {
    mockRoutes({ stats: fail(), pipeline: fail() });
    render(<DynamicDashboard />);
    const retry = await screen.findByRole("button", { name: "Tentar novamente" });

    mockRoutes({ stats: ok(STATS), pipeline: ok(PIPELINE) });
    fireEvent.click(retry);

    await waitFor(() => expect(card("Campanhas ativas").getByText("2")).toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockGet.mock.calls.filter(([url]) => url === "/analytics/stats")).toHaveLength(2);
    expect(
      mockGet.mock.calls.filter(([url]) => url === "/automation/pipeline-summary")
    ).toHaveLength(2);
  });

  it("falha parcial: stats continua visível e só o bloco de posts mostra o erro", async () => {
    mockRoutes({ stats: ok(STATS), pipeline: fail() });
    render(<DynamicDashboard />);

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(card("Campanhas ativas").getByText("2")).toBeInTheDocument();
    expect(card("Links gerados").getByText("10")).toBeInTheDocument();
    expect(card("Cliques totais").getByText("25")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Posts na fila" })).not.toBeInTheDocument();
  });

  it("não tem botão sem ação e leva a rotas existentes", async () => {
    mockRoutes({ stats: ok(STATS), pipeline: ok(PIPELINE) });
    render(<DynamicDashboard />);
    await waitFor(() => expect(card("Campanhas ativas").getByText("2")).toBeInTheDocument());

    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("link", { name: /Gerenciar links/ })).toHaveAttribute(
      "href",
      "/affiliate-links"
    );
    expect(screen.getByRole("link", { name: /Ver relatórios/ })).toHaveAttribute(
      "href",
      "/reports"
    );
  });

  it("não exibe texto inventado", async () => {
    mockRoutes({ stats: ok(STATS), pipeline: ok(PIPELINE) });
    render(<DynamicDashboard />);
    await waitFor(() => expect(card("Campanhas ativas").getByText("2")).toBeInTheDocument());

    expect(screen.queryByText(/tempo real/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/taxa de cliques/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/horários de pico/i)).not.toBeInTheDocument();
  });
});
