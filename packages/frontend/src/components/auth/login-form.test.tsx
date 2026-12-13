import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { LoginForm } from "./login-form";

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/auth/oauth-buttons", () => ({ OAuthButtons: () => null }));
// fix-oauth-account-takeover: o callback OAuth redireciona pro login com
// `?requires2fa=1` ou `?error=oauth_unavailable` em vez de devolver JSON
// (ver auth.controller.ts). `mockSearchParams` começa com "mock" de
// propósito — é a única forma de uma variável de fora ser referenciada
// dentro do factory de `jest.mock` sem o babel-plugin-jest-hoist reclamar.
let mockSearchParams = new URLSearchParams();
jest.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
}));

// jsdom não tem ResizeObserver, usado pelo checkbox do Radix.
global.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mockedUseAuth = useAuth as jest.Mock;
const login = jest.fn();
const verifyTwoFactorLogin = jest.fn();

function httpError(status: number, message = "texto do servidor"): AxiosError {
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

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /^Entrar/ }));
}

describe("LoginForm", () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ login, verifyTwoFactorLogin });
    mockSearchParams = new URLSearchParams();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("em inglês traduz título, campos, botão e o erro de e-mail inválido", async () => {
    renderWithIntl(<LoginForm />, "en");

    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    fill("Email", "sem-arroba");
    fireEvent.click(screen.getByRole("button", { name: /^Sign in/ }));

    expect(await screen.findByText("Invalid email")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("mostra o divisor de e-mail abaixo do login social", () => {
    renderWithIntl(<LoginForm />, "en");

    expect(screen.getByText("or continue with email")).toBeInTheDocument();
  });

  it("o título da tela é o único h1", () => {
    renderWithIntl(<LoginForm />, "en");

    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
  });

  it("envio válido chama login(email, senha)", async () => {
    login.mockResolvedValue({ requires2FA: false });
    renderWithIntl(<LoginForm />);

    fill("Email", "ana@exemplo.com");
    fill("Senha", "segredo123");
    submit();

    await waitFor(() => expect(login).toHaveBeenCalledWith("ana@exemplo.com", "segredo123"));
  });

  describe("verificação de e-mail (#76)", () => {
    it("?registered=1 mostra o aviso de cadastro feito", async () => {
      mockSearchParams = new URLSearchParams("registered=1");
      renderWithIntl(<LoginForm />);

      expect(await screen.findByRole("status")).toHaveTextContent(/confirmar o e-mail/i);
    });

    it("?verify=1 (retorno do login social) pede a confirmação do e-mail", async () => {
      mockSearchParams = new URLSearchParams("verify=1");
      renderWithIntl(<LoginForm />);

      expect(await screen.findByRole("status")).toHaveTextContent(/Confirme seu e-mail/i);
    });

    it("?link=1 (retorno do Google) avisa que o e-mail de vínculo foi enviado", async () => {
      mockSearchParams = new URLSearchParams("link=1");
      renderWithIntl(<LoginForm />);

      expect(await screen.findByRole("status")).toHaveTextContent(
        /confirmar o vínculo com o Google/i
      );
    });

    it("requiresEmailVerification mostra o aviso e não é tratado como erro de senha", async () => {
      login.mockResolvedValue({ requires2FA: false, requiresEmailVerification: true });
      renderWithIntl(<LoginForm />);

      fill("Email", "ana@exemplo.com");
      fill("Senha", "segredo123");
      submit();

      expect(await screen.findByRole("status")).toHaveTextContent(/Confirme seu e-mail/i);
      expect(screen.queryByText("Credenciais inválidas")).not.toBeInTheDocument();
    });

    it("?next= segue para o login, para a tela de assinatura escolhida no cadastro", async () => {
      mockSearchParams = new URLSearchParams(
        "registered=1&next=%2Fsettings%2Fbilling%3Fplan%3DPRO"
      );
      login.mockResolvedValue({ requires2FA: false });
      renderWithIntl(<LoginForm />);

      fill("Email", "ana@exemplo.com");
      fill("Senha", "segredo123");
      submit();

      await waitFor(() =>
        expect(login).toHaveBeenCalledWith(
          "ana@exemplo.com",
          "segredo123",
          "/settings/billing?plan=PRO"
        )
      );
    });
  });

  it("e-mail inválido marca o campo, associa a mensagem e foca o campo", async () => {
    renderWithIntl(<LoginForm />);

    fill("Email", "invalido");
    fill("Senha", "segredo123");
    submit();

    const email = screen.getByLabelText("Email");
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    const describedBy = (email.getAttribute("aria-describedby") ?? "").split(" ");
    const texts = describedBy.map((id) => document.getElementById(id)?.textContent ?? "");
    expect(texts.some((text) => text.includes("Email inválido"))).toBe(true);
    expect(email).toHaveFocus();
    expect(login).not.toHaveBeenCalled();
  });

  it("401 aparece em role=alert como Credenciais inválidas, preserva o e-mail e limpa a senha", async () => {
    login.mockRejectedValue(httpError(401, "Credenciais inválidas"));
    renderWithIntl(<LoginForm />);

    fill("Email", "ana@exemplo.com");
    fill("Senha", "errada123");
    submit();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Credenciais inválidas");
    expect(screen.getByLabelText("Email")).toHaveValue("ana@exemplo.com");
    await waitFor(() => expect(screen.getByLabelText("Senha")).toHaveValue(""));
  });

  it.each([
    ["500", httpError(500, "connect ECONNREFUSED 10.0.0.5:5432")],
    ["erro de rede", new AxiosError("Network Error", "ERR_NETWORK")],
  ])("%s mostra falha temporária e não 'Credenciais inválidas'", async (_name, failure) => {
    login.mockRejectedValue(failure);
    renderWithIntl(<LoginForm />);

    fill("Email", "ana@exemplo.com");
    fill("Senha", "segredo123");
    submit();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível entrar agora. Tente novamente em instantes.");
    expect(alert).not.toHaveTextContent("Credenciais inválidas");
  });

  it("passo de 2FA mostra o campo de código com one-time-code e teclado numérico", async () => {
    login.mockResolvedValue({ requires2FA: true, pendingToken: "tok" });
    renderWithIntl(<LoginForm />);

    fill("Email", "ana@exemplo.com");
    fill("Senha", "segredo123");
    submit();

    const code = await screen.findByLabelText("Código de verificação");
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    expect(screen.getAllByRole("main")).toHaveLength(1);

    verifyTwoFactorLogin.mockResolvedValue(undefined);
    fireEvent.change(code, { target: { value: " 123456 " } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(verifyTwoFactorLogin).toHaveBeenCalledWith("tok", "123456"));
  });

  it("mostrar senha expõe aria-pressed e o nome descreve a ação", () => {
    renderWithIntl(<LoginForm />);

    const password = screen.getByLabelText("Senha");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");

    const toggle = screen.getByRole("button", { name: "Mostrar senha" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    const hide = screen.getByRole("button", { name: "Ocultar senha" });
    expect(hide).toHaveAttribute("aria-pressed", "true");
    expect(password).toHaveAttribute("type", "text");
  });

  it("o rótulo do checkbox contém o controle (a linha inteira é o alvo de clique)", () => {
    renderWithIntl(<LoginForm />);

    const checkbox = screen.getByRole("checkbox", { name: "Lembrar-me" });
    const label = checkbox.closest("label");
    expect(label).not.toBeNull();
    expect(within(label as HTMLElement).getByText("Lembrar-me")).toBeInTheDocument();
  });

  // fix-oauth-account-takeover (grupo 4): o callback do login social redireciona
  // de volta pra cá com esses dois parâmetros em vez de devolver JSON cru.
  describe("retorno do callback OAuth", () => {
    it("com ?requires2fa=1 abre direto no passo do código, sem pedir e-mail/senha de novo", async () => {
      mockSearchParams = new URLSearchParams("requires2fa=1");
      renderWithIntl(<LoginForm />);

      expect(screen.getByLabelText("Código de verificação")).toBeInTheDocument();
      expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
      expect(login).not.toHaveBeenCalled();

      verifyTwoFactorLogin.mockResolvedValue(undefined);
      fireEvent.change(screen.getByLabelText("Código de verificação"), {
        target: { value: "123456" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

      // Sem pendingToken em JS: o cookie httpOnly do login social é quem carrega
      // isso (ver AuthController.handleOAuthCallback) — o corpo só leva o code.
      await waitFor(() => expect(verifyTwoFactorLogin).toHaveBeenCalledWith(undefined, "123456"));
    });

    it("com ?error=oauth_unavailable mostra uma mensagem genérica (sem dizer se a conta existe)", () => {
      mockSearchParams = new URLSearchParams("error=oauth_unavailable");
      renderWithIntl(<LoginForm />);

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(
        "Não foi possível continuar com esse provedor. Tente entrar com e-mail e senha."
      );
      expect(alert.textContent?.toLowerCase()).not.toMatch(/existe|cadastr|verificad/);
    });
  });
});
