import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { AutomationsPage } from "./automations-page";

const mockAuth = { user: { id: "u1" }, isLoading: false };

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() },
}));
jest.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => mockAuth,
}));
jest.mock("@/components/auth/session-required", () => ({
  SessionRequired: () => null,
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("./automation-wizard", () => ({ AutomationWizard: () => null }));
jest.mock("./bot-logs-section", () => ({ BotLogsSection: () => null }));
jest.mock("./connections-section", () => ({ ConnectionsSection: () => null }));
jest.mock("./pending-posts-section", () => ({ PendingPostsSection: () => null }));
jest.mock("./templates-section", () => ({ TemplatesSection: () => null }));
jest.mock("./campaign-edit-dialog", () => ({
  CampaignEditDialog: ({ campaign }: { campaign: { name: string } | null }) =>
    campaign ? <p>Editando {campaign.name}</p> : null,
}));

// jsdom não tem estes recursos, usados pelo DropdownMenu do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const mockedApi = api as unknown as Record<"get" | "patch" | "post", jest.Mock>;
const sampleCampaign = {
  id: "k1",
  name: "Campanha X",
  status: "ACTIVE",
  intervalMinutes: 30,
  approvalMode: "AUTOMATIC",
  products: [],
  connection: { platform: "TELEGRAM", isActive: true },
};

function respond(path: string, campaign: unknown = sampleCampaign): unknown {
  if (path === "/campaigns") {
    return [campaign];
  }
  return path === "/products" ? { products: [] } : [];
}

describe("AutomationsPage menu de ações da campanha", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedApi.get.mockImplementation((path: string) => Promise.resolve({ data: respond(path) }));
  });

  it("Pausar e Editar ficam no menu; Publicar agora continua visível", async () => {
    mockedApi.patch.mockResolvedValue({ data: {} });
    renderWithIntl(<AutomationsPage />);

    expect(await screen.findByRole("button", { name: "Publicar agora" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("button", { name: "Ações de Campanha X" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Pausar" }));
    await waitFor(() => expect(mockedApi.patch).toHaveBeenCalledWith("/campaigns/k1/pause"));

    fireEvent.keyDown(await screen.findByRole("button", { name: "Ações de Campanha X" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar" }));
    expect(await screen.findByText("Editando Campanha X")).toBeInTheDocument();
  });
});

describe("AutomationsPage logo do canal da campanha", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    [true, false],
    [false, true],
  ])("conexão ativa=%s deixa o logo apagado=%s", async (isActive, muted) => {
    const campaign = { ...sampleCampaign, connection: { platform: "TELEGRAM", isActive } };
    mockedApi.get.mockImplementation((path: string) =>
      Promise.resolve({ data: respond(path, campaign) })
    );
    const { container } = renderWithIntl(<AutomationsPage />);

    expect(await screen.findByText("Telegram")).toBeInTheDocument();
    expect(container.querySelector("[data-muted]") !== null).toBe(muted);
  });
});
