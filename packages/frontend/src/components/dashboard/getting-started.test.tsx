import { fireEvent, screen, waitFor } from "@testing-library/react";

import { zapiApi } from "@/components/zapi/zapi-api";
import api, * as client from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { GettingStarted } from "./getting-started";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  listMarketplaceTags: jest.fn(),
  getUserStats: jest.fn(),
  getSalesPosts: jest.fn(),
}));
jest.mock("@/components/zapi/zapi-api", () => ({ zapiApi: { listConnections: jest.fn() } }));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const tags = jest.mocked(client.listMarketplaceTags);
const stats = jest.mocked(client.getUserStats);
const posts = jest.mocked(client.getSalesPosts);
// eslint-disable-next-line @typescript-eslint/unbound-method -- mock, sem `this`
const auto = jest.mocked(api.get);
// eslint-disable-next-line @typescript-eslint/unbound-method -- mock, sem `this`
const zapi = jest.mocked(zapiApi.listConnections);

function setup(over: { tags?: unknown[]; active?: boolean; links?: number } = {}) {
  tags.mockResolvedValue((over.tags ?? []) as never);
  auto.mockResolvedValue({ data: over.active ? [{ isActive: true }] : [] });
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
    renderWithIntl(<GettingStarted />);
    expect(await screen.findByText("1 de 3 passos feitos", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Feito")).toBeInTheDocument();
    const current = screen.getByText("Conecte um canal").closest("li");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("link", { name: "Conectar canal" })).toHaveAttribute(
      "href",
      "/automations?tab=campaigns#connections"
    );
  });

  it("mostra skeleton sem passos concluídos enquanto carrega", () => {
    tags.mockReturnValue(new Promise(() => undefined));
    auto.mockReturnValue(new Promise(() => undefined));
    zapi.mockReturnValue(new Promise(() => undefined));
    stats.mockReturnValue(new Promise(() => undefined));
    posts.mockReturnValue(new Promise(() => undefined));
    renderWithIntl(<GettingStarted />);
    expect(screen.queryByText("Feito")).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("mostra erro com tentar de novo", async () => {
    setup();
    tags.mockRejectedValueOnce(new Error("x"));
    renderWithIntl(<GettingStarted />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Configure seu ID de afiliado")).toBeInTheDocument();
  });

  it("dispensar esconde e persiste por usuário", async () => {
    setup();
    const { unmount } = renderWithIntl(<GettingStarted />);
    fireEvent.click(await screen.findByRole("button", { name: "Dispensar" }));
    expect(screen.queryByText("Primeiros passos")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("sil:getting-started-dismissed:u1")).toBe("1");
    unmount();
    renderWithIntl(<GettingStarted />);
    await waitFor(() => expect(auto).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Primeiros passos")).not.toBeInTheDocument();
  });

  it("some quando os 3 passos estão feitos", async () => {
    setup({ tags: [{}], active: true, links: 2 });
    renderWithIntl(<GettingStarted />);
    await waitFor(() => expect(stats).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Primeiros passos")).not.toBeInTheDocument());
  });
});
