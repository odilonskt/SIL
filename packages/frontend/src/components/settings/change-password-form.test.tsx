import { fireEvent, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { ChangePasswordForm } from "./change-password-form";

const mockPost = jest.fn<Promise<unknown>, [string, unknown]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { post: (url: string, body: unknown) => mockPost(url, body) },
}));
jest.mock("./discord-link-card", () => ({ DiscordLinkCard: () => null }));
jest.mock("./telegram-link-card", () => ({ TelegramLinkCard: () => null }));
jest.mock("./two-factor-card", () => ({ TwoFactorCard: () => null }));

function httpError(status: number, message: string): AxiosError {
  const error = new AxiosError("Request failed");
  error.response = {
    data: { message },
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
  };
  return error;
}

function fill(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function submitValidForm(): void {
  fill("Senha atual", "Antiga#123");
  fill("Nova senha", "Nova#senha1");
  fill("Confirmar nova senha", "Nova#senha1");
  fireEvent.click(screen.getByRole("button", { name: "Alterar senha" }));
}

describe("ChangePasswordForm", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "1" }, isLoading: false });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("401 mostra 'Senha atual incorreta.'", async () => {
    mockPost.mockRejectedValue(httpError(401, "Senha atual incorreta"));
    renderWithIntl(<ChangePasswordForm />);

    submitValidForm();

    expect(await screen.findByRole("alert")).toHaveTextContent("Senha atual incorreta.");
  });

  it("500 mostra o fallback, sem o texto do servidor", async () => {
    mockPost.mockRejectedValue(httpError(500, "connect ECONNREFUSED 10.0.0.5:5432"));
    renderWithIntl(<ChangePasswordForm />);

    submitValidForm();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Erro ao alterar a senha");
    expect(alert).not.toHaveTextContent("ECONNREFUSED");
  });

  it("confirmação divergente: aria-invalid, aria-describedby para role=alert e foco", async () => {
    renderWithIntl(<ChangePasswordForm />);
    const current = screen.getByLabelText("Senha atual");
    const confirm = screen.getByLabelText("Confirmar nova senha");
    fill("Senha atual", "Antiga#123");
    fill("Nova senha", "Nova#senha1");
    fill("Confirmar nova senha", "Outra#senha1");

    fireEvent.click(screen.getByRole("button", { name: "Alterar senha" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("As senhas não coincidem");
    expect(confirm).toHaveAttribute("aria-invalid", "true");
    expect(confirm.getAttribute("aria-describedby")).toContain(alert.id);
    expect(current).toHaveAttribute("aria-invalid", "false");
    await waitFor(() => expect(confirm).toHaveFocus());
  });

  it("sucesso é anunciado em role=status", async () => {
    mockPost.mockResolvedValue({});
    renderWithIntl(<ChangePasswordForm />);

    submitValidForm();

    await waitFor(() =>
      expect(screen.getAllByRole("status").some((r) => r.textContent === "Alterações salvas")).toBe(
        true
      )
    );
  });
});
