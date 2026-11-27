import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { LoginForm } from "./login-form";

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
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

  describe("formato minimalista (cartão centralizado)", () => {
    it("tem um único h1 'Entrar' e nenhum painel visual nem texto de marketing", () => {
      renderWithIntl(<LoginForm />);

      const headings = screen.getAllByRole("heading", { level: 1 });
      expect(headings).toHaveLength(1);
      expect(headings[0]).toHaveTextContent("Entrar");
      expect(screen.queryByText("Atividade da conta")).not.toBeInTheDocument();
      expect(screen.queryByText(/Gere links, automatize/)).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    });

    it("campos têm label associado e autocomplete correto", () => {
      renderWithIntl(<LoginForm />);

      expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
      expect(screen.getByLabelText("Senha")).toHaveAttribute("autocomplete", "current-password");
    });

    it("mostra os três logins sociais antes do separador 'ou continue com e-mail'", () => {
      renderWithIntl(<LoginForm />);

      const google = screen.getByRole("link", { name: "Continuar com Google" });
      expect(screen.getByRole("link", { name: "Continuar com Microsoft" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Continuar com Meta" })).toBeInTheDocument();
      expect(google).toHaveAttribute("href", expect.stringContaining("google"));
      const separator = screen.getByText("ou continue com e-mail");
      expect(
        google.compareDocumentPosition(separator) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(
        separator.compareDocumentPosition(screen.getByLabelText("Email")) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it("tem os links de esqueci a senha (junto ao campo), criar conta, termos e privacidade", () => {
      renderWithIntl(<LoginForm />);

      expect(screen.getByRole("link", { name: "Esqueceu a senha?" })).toHaveAttribute(
        "href",
        "/forgot-password"
      );
      expect(screen.getByRole("link", { name: "Criar conta" })).toHaveAttribute(
        "href",
        "/register"
      );
      expect(screen.getByRole("link", { name: "Termos de uso" })).toHaveAttribute("href", "/terms");
      expect(screen.getByRole("link", { name: "Política de privacidade" })).toHaveAttribute(
        "href",
        "/privacy"
      );
    });

    it("mostra a marca uma única vez, como link para a Home, e um único main", () => {
      renderWithIntl(<LoginForm />);

      const brand = screen.getAllByRole("link", { name: "SIL" });
      expect(brand).toHaveLength(1);
      expect(brand[0]).toHaveAttribute("href", "/");
      expect(screen.getAllByRole("main")).toHaveLength(1);
    });

    it("enquanto envia, o botão principal e os logins sociais ficam desabilitados", async () => {
      login.mockReturnValue(new Promise(() => {}));
      renderWithIntl(<LoginForm />);

      fill("Email", "ana@exemplo.com");
      fill("Senha", "segredo123");
      submit();

      const label = await screen.findByText("Entrando...");
      expect(label.closest("button")).toBeDisabled();
      expect(screen.getByLabelText("Email")).toBeDisabled();
      expect(screen.getByText("Continuar com Google").closest("a")).toHaveAttribute(
        "aria-disabled",
        "true"
      );
    });
  });

  it("envio válido chama login(email, senha)", async () => {
    login.mockResolvedValue({ requires2FA: false });
    renderWithIntl(<LoginForm />);

    fill("Email", "ana@exemplo.com");
    fill("Senha", "segredo123");
    submit();

    await waitFor(() => expect(login).toHaveBeenCalledWith("ana@exemplo.com", "segredo123"));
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

  it("depois de um erro de login devolve o foco ao campo de senha", async () => {
    login.mockRejectedValue(httpError(401, "Credenciais inválidas"));
    renderWithIntl(<LoginForm />);

    fill("Email", "ana@exemplo.com");
    fill("Senha", "errada123");
    submit();

    await screen.findByRole("alert");
    await waitFor(() => expect(screen.getByLabelText("Senha")).toHaveFocus());
  });

  it("'Esqueceu a senha?' fica junto ao campo de senha e a senha não tem placeholder", () => {
    renderWithIntl(<LoginForm />);

    const field = screen.getByLabelText("Senha").closest("div")?.parentElement as HTMLElement;
    expect(field).toContainElement(screen.getByRole("link", { name: "Esqueceu a senha?" }));
    expect(screen.getByLabelText("Senha")).not.toHaveAttribute("placeholder");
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
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Verificação em duas etapas"
    );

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
