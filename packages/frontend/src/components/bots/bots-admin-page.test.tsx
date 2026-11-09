import { render, screen } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";

import { BotsAdminPage } from "./bots-admin-page";

const mockGet = jest.fn<Promise<unknown>, [string, unknown?]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string, config?: unknown) => mockGet(url, config) },
}));

interface LogOwner {
  id: string;
  name: string;
  email?: string;
}

const OWNER_WITH_EMAIL: LogOwner = { id: "u1", name: "Ana", email: "ana@exemplo.com" };

function logWith(errorMessage: string | null, owner: LogOwner) {
  return {
    id: "l1",
    status: "FAILED",
    sentAt: null,
    errorMessage,
    salesPost: { id: "p1", message: "Oferta", createdAt: "2026-01-01T00:00:00.000Z" },
    connection: { id: "c1", platform: "TELEGRAM", label: "Canal", user: owner },
  };
}

async function renderPage(errorMessage: string | null, owner: LogOwner = OWNER_WITH_EMAIL) {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: "admin1", role: "ADMIN" },
    isLoading: false,
  });
  mockGet.mockImplementation((url: string) =>
    Promise.resolve({ data: url.endsWith("/logs") ? [logWith(errorMessage, owner)] : [] })
  );
  render(<BotsAdminPage />);
  await screen.findByText(/Oferta/);
}

describe("BotsAdminPage", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("nomeia os filtros de plataforma e de status", async () => {
    await renderPage(null);

    expect(screen.getByRole("combobox", { name: "Filtrar por plataforma" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Filtrar por status" })).toBeInTheDocument();
  });

  it("mostra o nome e o e-mail do dono quando a API devolve o e-mail (admin)", async () => {
    await renderPage(null);

    expect(screen.getByText(/^Ana \(ana@exemplo\.com\) · /)).toBeInTheDocument();
  });

  it("sem e-mail do dono (ANALYST), mostra só o nome, sem parênteses vazios", async () => {
    await renderPage(null, { id: "u1", name: "Ana" });

    const owner = screen.getByText(/^Ana/);
    expect(owner).toHaveTextContent(/^Ana · /);
    expect(owner.textContent).not.toMatch(/[()]/);
    expect(owner.textContent).not.toContain("undefined");
  });

  it("mostra inteiro um errorMessage curto", async () => {
    await renderPage("Credencial de Telegram inválida");

    expect(screen.getByText("Erro: Credencial de Telegram inválida")).toBeInTheDocument();
  });

  it("limita um errorMessage de 500 caracteres a 200, com reticências", async () => {
    await renderPage("x".repeat(500));

    const line = screen.getByText(/^Erro: x+…$/);
    const shown = (line.textContent ?? "").replace("Erro: ", "");
    expect(shown.length).toBeLessThanOrEqual(200);
    expect(shown.endsWith("…")).toBe(true);
  });
});
