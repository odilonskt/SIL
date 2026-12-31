import { act, fireEvent, screen, waitFor } from "@testing-library/react";

import { zapiApi } from "@/components/zapi/zapi-api";
import * as client from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { GettingStarted, NextStep, useGuide } from "./getting-started";

function Guide({ strip = false }: { readonly strip?: boolean }) {
  const guide = useGuide();
  return (
    <>
      <GettingStarted guide={guide} />
      {strip && <NextStep guide={guide} />}
    </>
  );
}

const apiError = (status: number) => ({ isAxiosError: true, response: { status } });

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  getMySubscription: jest.fn(),
  listSocialConnections: jest.fn(),
  listMarketplaceTags: jest.fn(),
  getUserStats: jest.fn(),
  getSalesPosts: jest.fn(),
}));
jest.mock("@/components/zapi/zapi-api", () => ({ zapiApi: { listConnections: jest.fn() } }));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const plan = jest.mocked(client.getMySubscription);

const keys = jest.mocked(client.default.get);
const tags = jest.mocked(client.listMarketplaceTags);
const stats = jest.mocked(client.getUserStats);
const posts = jest.mocked(client.getSalesPosts);
const auto = jest.mocked(client.listSocialConnections);

const zapi = jest.mocked(zapiApi.listConnections);

function setup(
  over: { tags?: unknown[]; active?: boolean; links?: number; tier?: string; used?: boolean } = {}
) {
  plan.mockResolvedValue({
    subscription: over.tier ? { plan: { tier: over.tier } } : null,
  } as never);
  keys.mockResolvedValue({
    data: over.used ? [{ revokedAt: null, lastUsedAt: "2026-12-01T00:00:00.000Z" }] : [],
  });
  tags.mockResolvedValue((over.tags ?? []) as never);
  auto.mockResolvedValue((over.active ? [{ isActive: true }] : []) as never);
  zapi.mockResolvedValue([]);
  stats.mockResolvedValue({ totalLinks: over.links ?? 0 } as never);
  posts.mockResolvedValue([]);
}

beforeEach(() => {
  jest.resetAllMocks();
  window.localStorage.clear();
});

describe("GettingStarted", () => {
  it("mostra o primeiro passo pendente como atual e o progresso", async () => {
    setup({ tags: [{}] });
    renderWithIntl(<Guide />);
    expect(await screen.findByText("1 de 5 passos feitos", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Feito")).toBeInTheDocument();
    const current = screen.getByText("Escolha seu plano").closest("li");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("link", { name: "Conectar IA" })).toHaveAttribute(
      "href",
      "/settings/mcp"
    );
    expect(screen.getByRole("link", { name: "Conectar bots" })).toHaveAttribute("href", "/bots");
  });

  it("plano pago e chave já usada marcam os passos de plano e IA", async () => {
    setup({ tags: [{}], tier: "PRO", used: true });
    renderWithIntl(<Guide />);
    expect(await screen.findByText("3 de 5 passos feitos", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Conecte seus bots").closest("li")).toHaveAttribute(
      "aria-current",
      "step"
    );
  });

  it("mostra skeleton sem passos concluídos enquanto carrega", async () => {
    const gate: { release?: (reason: Error) => void } = {};
    const pending = new Promise<never>((_, reject) => {
      gate.release = reject;
    });
    tags.mockReturnValue(pending);
    auto.mockReturnValue(pending);
    zapi.mockReturnValue(pending);
    stats.mockReturnValue(pending);
    posts.mockReturnValue(pending);
    plan.mockReturnValue(pending);
    keys.mockReturnValue(pending);
    renderWithIntl(<Guide />);
    expect(screen.queryByText("Feito")).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    // As leituras em voo são compartilhadas: encerra para não vazarem para o próximo teste.
    await act(async () => {
      gate.release?.(new Error("fim"));
      await pending.catch(() => undefined);
    });
  });

  it("mostra erro com tentar de novo", async () => {
    setup();
    tags.mockRejectedValueOnce(new Error("x"));
    renderWithIntl(<Guide strip />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    // Guia e faixa dividem a leitura: os dois voltam depois do retry.
    expect(await screen.findAllByText("Configure seu ID de afiliado")).toHaveLength(2);
  });

  it("403 nas conexões mostra os passos e leva o canal aos planos", async () => {
    setup({ tags: [{}] });
    auto.mockRejectedValue(apiError(403));
    renderWithIntl(<Guide strip />);
    const links = await screen.findAllByRole("link", { name: "Ver planos e pagamentos" });
    // Só o passo dos bots vira "ver planos"; o passo do plano é o próximo, na faixa e na lista.
    expect(links).toHaveLength(1);
    links.forEach((link) => expect(link).toHaveAttribute("href", "/settings/billing"));
    expect(screen.getAllByText(/Disponível nos planos com automação/)).toHaveLength(1);
  });

  it("outro erro nas conexões continua oferecendo tentar de novo", async () => {
    setup();
    auto.mockRejectedValue(apiError(500));
    renderWithIntl(<Guide />);
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("dispensar esconde e persiste por usuário", async () => {
    setup();
    const { unmount } = renderWithIntl(<Guide />);
    fireEvent.click(await screen.findByRole("button", { name: "Dispensar" }));
    expect(screen.queryByText("Primeiros passos")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("sil:getting-started-dismissed:u1")).toBe("1");
    unmount();
    renderWithIntl(<Guide />);
    await waitFor(() => expect(auto).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Primeiros passos")).not.toBeInTheDocument();
  });

  it("some quando todos os passos estão feitos", async () => {
    setup({ tags: [{}], active: true, links: 2, tier: "PRO", used: true });
    renderWithIntl(<Guide />);
    await waitFor(() => expect(stats).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Primeiros passos")).not.toBeInTheDocument());
  });
});
