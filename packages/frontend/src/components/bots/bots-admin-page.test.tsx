import { render, screen } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";

import { BotsAdminPage } from "./bots-admin-page";

const mockGet = jest.fn<Promise<unknown>, [string, unknown?]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: (url: string, config?: unknown) => mockGet(url, config) },
}));

function logWith(
  errorMessage: string | null,
  owner: { id: string; name: string; email?: string } = {
    id: "u1",
    name: "Ana",
    email: "ana@exemplo.com",
  }
) {
  return {
    id: "l1",
    status: "FAILED",
    sentAt: null,
    errorMessage,
    salesPost: { id: "p1", message: "Oferta", createdAt: "2026-01-01T00:00:00.000Z" },
    connection: {
      id: "c1",
      platform: "TELEGRAM",
      label: "Canal",
      user: owner,
    },
  };
}

async function renderPage(
  errorMessage: string | null,
  owner?: { id: string; name: string; email?: string }
) {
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

  it("mostra nome e e-mail do dono do log quando o e-mail vem (ADMIN)", async () => {
    await renderPage(null);

    expect(screen.getByText(/^Ana \(ana@exemplo\.com\) ·/)).toBeInTheDocument();
  });

  it("mostra só o nome, sem parênteses vazios, quando o log vem sem e-mail", async () => {
    await renderPage(null, { id: "u1", name: "Ana" });

    const line = screen.getByText(/^Ana/);
    expect(line.textContent).not.toContain("(");
    expect(line.textContent).not.toContain("undefined");
  });
});
