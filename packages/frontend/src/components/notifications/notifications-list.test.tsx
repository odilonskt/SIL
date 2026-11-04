import { fireEvent, screen, waitFor } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { NotificationsList } from "./notifications-list";

const mockGet = jest.fn<Promise<unknown>, [string]>();
const mockPost = jest.fn<Promise<unknown>, [string]>();
const mockPatch = jest.fn<Promise<unknown>, [string]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string) => mockGet(url),
    post: (url: string) => mockPost(url),
    patch: (url: string) => mockPatch(url),
  },
}));

const NOTIFICATION = {
  id: "n1",
  type: "INFO",
  title: "Bem-vinda",
  message: "Sua conta foi criada",
  readAt: null,
  createdAt: "2026-01-01T12:00:00.000Z",
};

describe("NotificationsList", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "1" }, isLoading: false });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("falha na carga mostra alerta e não o estado vazio", async () => {
    mockGet.mockRejectedValue(new Error("Network Error"));
    renderWithIntl(<NotificationsList />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar as notificações.");
    expect(alert).not.toHaveTextContent("Network Error");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma notificação ainda.")).not.toBeInTheDocument();
  });

  it("anuncia carregando e depois a contagem em role=status", async () => {
    mockGet.mockResolvedValue({ data: [] });
    renderWithIntl(<NotificationsList />);

    expect(screen.getByRole("status")).toHaveTextContent("Carregando...");
    await screen.findByText("Nenhuma notificação ainda.");
    expect(screen.getByRole("status")).toHaveTextContent("0 resultados");
  });

  it("resposta vazia mostra o estado vazio, sem alerta", async () => {
    mockGet.mockResolvedValue({ data: [] });
    renderWithIntl(<NotificationsList />);

    expect(await screen.findByText("Nenhuma notificação ainda.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("tentar novamente recupera e chama a rota duas vezes", async () => {
    mockGet.mockRejectedValueOnce(new Error("Network Error"));
    mockGet.mockResolvedValueOnce({ data: [NOTIFICATION] });
    renderWithIntl(<NotificationsList />);

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Bem-vinda")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it("falha em marcar todas como lidas mostra alerta e reabilita o botão", async () => {
    mockGet.mockResolvedValue({ data: [NOTIFICATION] });
    mockPost.mockRejectedValue(new Error("boom"));
    renderWithIntl(<NotificationsList />);

    const button = await screen.findByRole("button", { name: "Marcar todas como lidas" });
    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível marcar todas como lidas."
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Marcar todas como lidas" })).toBeEnabled()
    );
    expect(screen.getByText("Bem-vinda")).toBeInTheDocument();
  });
});
