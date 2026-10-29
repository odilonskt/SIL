import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";

import { SessionRequired } from "./session-required";

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));

const MESSAGE = "Você precisa estar logado para ver seus links.";

describe("SessionRequired", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("visitante sem sessão (401): mensagem e link Entrar para /login, sem Tentar novamente", () => {
    (useAuth as jest.Mock).mockReturnValue({ sessionCheckFailed: false, refreshUser: jest.fn() });
    render(<SessionRequired message={MESSAGE} />);

    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("button", { name: "Tentar novamente" })).not.toBeInTheDocument();
  });

  it("falha ao verificar a sessão: avisa e oferece Tentar novamente, sem Entrar", () => {
    (useAuth as jest.Mock).mockReturnValue({ sessionCheckFailed: true, refreshUser: jest.fn() });
    render(<SessionRequired message={MESSAGE} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível verificar sua sessão");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Entrar" })).not.toBeInTheDocument();
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
  });

  it("Tentar novamente refaz a verificação da sessão", async () => {
    const refreshUser = jest.fn().mockResolvedValue(undefined);
    (useAuth as jest.Mock).mockReturnValue({ sessionCheckFailed: true, refreshUser });
    render(<SessionRequired message={MESSAGE} />);

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    await waitFor(() => expect(refreshUser).toHaveBeenCalledTimes(1));
  });
});
