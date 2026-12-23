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
  listSocialConnections: jest.fn(),
  listMarketplaceTags: jest.fn(),
  getUserStats: jest.fn(),
  getSalesPosts: jest.fn(),
}));
jest.mock("@/components/zapi/zapi-api", () => ({ zapiApi: { listConnections: jest.fn() } }));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const tags = jest.mocked(client.listMarketplaceTags);
const stats = jest.mocked(client.getUserStats);
const posts = jest.mocked(client.getSalesPosts);
const auto = jest.mocked(client.listSocialConnections);
// eslint-disable-next-line @typescript-eslint/unbound-method -- mock, sem `this`
const zapi = jest.mocked(zapiApi.listConnections);

function setup(over: { tags?: unknown[]; active?: boolean; links?: number } = {}) {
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
    expect(await screen.findByText("1 de 3 passos feitos", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Feito")).toBeInTheDocument();
    const current = screen.getByText("Conecte um canal").closest("li");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("link", { name: "Conectar canal" })).toHaveAttribute(
      "href",
      "/automations?tab=campaigns#connections"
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
    expect(links).toHaveLength(2);
    links.forEach((link) => expect(link).toHaveAttribute("href", "/settings/billing"));
    expect(screen.getAllByText(/Disponível nos planos com automação/)).toHaveLength(2);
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

  it("some quando os 3 passos estão feitos", async () => {
    setup({ tags: [{}], active: true, links: 2 });
    renderWithIntl(<Guide />);
    await waitFor(() => expect(stats).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Primeiros passos")).not.toBeInTheDocument());
  });
});
