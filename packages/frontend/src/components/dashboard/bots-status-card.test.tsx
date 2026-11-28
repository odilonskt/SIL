import { screen } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { BotsStatusCard } from "./bots-status-card";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { get: jest.fn() } }));

const bot = (id: string, isActive: boolean, consecutiveFailures: number) => ({
  connection: { id, platform: "TELEGRAM", label: `Bot ${id}`, isActive },
  sent: 3,
  consecutiveFailures,
  lastSentAt: null,
});

describe("BotsStatusCard", () => {
  afterEach(() => jest.resetAllMocks());

  it("mostra ativo, pausado e atenção com texto, não só cor", async () => {
    (api.get as jest.Mock).mockResolvedValue({
      data: { bots: [bot("a", true, 0), bot("b", false, 0), bot("c", true, 3)] },
    });
    renderWithIntl(<BotsStatusCard />);

    expect(await screen.findByText("Ativo")).toBeInTheDocument();
    expect(screen.getByText("Pausado")).toBeInTheDocument();
    expect(screen.getByText("Atenção")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Lista de bots" }).children).toHaveLength(3);
  });

  it("403 do plano: aviso com link para planos, sem texto de erro", async () => {
    (api.get as jest.Mock).mockRejectedValue({ isAxiosError: true, response: { status: 403 } });
    renderWithIntl(<BotsStatusCard />);

    expect(await screen.findByRole("link", { name: "Ver planos" })).toHaveAttribute(
      "href",
      "/settings/billing"
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
