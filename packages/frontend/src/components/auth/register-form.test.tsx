import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { validateReferral } from "@/lib/api";
import { takePlanChoice } from "@/lib/plan-tier";
import { clearRefCookie } from "@/lib/referral";
import { renderWithIntl } from "@/test-utils/intl";

import { RegisterForm } from "./register-form";

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/auth/oauth-buttons", () => ({ OAuthButtons: () => null }));
jest.mock("next/navigation", () => ({ useSearchParams: jest.fn() }));
jest.mock("@/lib/api", () => ({ validateReferral: jest.fn() }));

// jsdom não tem ResizeObserver, usado pelo checkbox do Radix.
global.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mockedUseAuth = useAuth as jest.Mock;
const registerUser = jest.fn();

const STRONG = "Senha@12345";

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillAll(password = STRONG, confirm = STRONG) {
  fill("Nome completo", "Ana Silva");
  fill("Email", "ana@exemplo.com");
  fill("Senha", password);
  fill("Confirmar senha", confirm);
  fireEvent.click(screen.getByRole("checkbox", { name: /Eu concordo/ }));
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /^Criar conta/ }));
}

function describedByTexts(el: HTMLElement) {
  return (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "");
}

describe("RegisterForm", () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ register: registerUser });
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
    (validateReferral as jest.Mock).mockResolvedValue(true);
    clearRefCookie();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("guarda o plano escolhido no envio, para depois do login", async () => {
    renderWithIntl(<RegisterForm plan="PRO" />);
    fillAll();
    submit();

    await waitFor(() => expect(registerUser).toHaveBeenCalled());
    expect(takePlanChoice()).toBe("/settings/billing?plan=PRO");
    expect(takePlanChoice()).toBeNull();
  });

  it("tem os autoComplete corretos e um único main", () => {
    renderWithIntl(<RegisterForm />);

    expect(screen.getByLabelText("Nome completo")).toHaveAttribute("autocomplete", "name");
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Senha")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByLabelText("Confirmar senha")).toHaveAttribute(
      "autocomplete",
      "new-password"
    );
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it("envio válido chama register(nome, e-mail, senha)", async () => {
    registerUser.mockResolvedValue(undefined);
    renderWithIntl(<RegisterForm />);

    fillAll();
    submit();

    await waitFor(() =>
      expect(registerUser).toHaveBeenCalledWith(
        "Ana Silva",
        "ana@exemplo.com",
        STRONG,
        undefined,
        undefined
      )
    );
  });

  it("com plano válido leva à tela de assinatura (o preço vem do backend)", async () => {
    registerUser.mockResolvedValue(undefined);
    renderWithIntl(<RegisterForm plan="PRO" />);

    fillAll();
    submit();

    await waitFor(() =>
      expect(registerUser).toHaveBeenCalledWith(
        "Ana Silva",
        "ana@exemplo.com",
        STRONG,
        "/settings/billing?plan=PRO",
        undefined
      )
    );
  });

  it("e-mail inválido marca o campo, associa a mensagem e foca o campo", async () => {
    renderWithIntl(<RegisterForm />);

    fillAll();
    fill("Email", "invalido");
    submit();

    const email = screen.getByLabelText("Email");
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    expect(describedByTexts(email).some((t) => t.includes("Email inválido"))).toBe(true);
    expect(email).toHaveFocus();
    expect(registerUser).not.toHaveBeenCalled();
  });

  it("senhas diferentes: o erro fica associado à confirmação e o foco vai para ela", async () => {
    renderWithIntl(<RegisterForm />);

    fillAll(STRONG, "Outra@1234");
    submit();

    const confirm = screen.getByLabelText("Confirmar senha");
    await waitFor(() => expect(confirm).toHaveAttribute("aria-invalid", "true"));
    expect(describedByTexts(confirm).some((t) => t.includes("Senhas não coincidem"))).toBe(true);
    expect(confirm).toHaveFocus();
    expect(screen.getByLabelText("Senha")).toHaveAttribute("aria-invalid", "false");
  });

  it("senha de 9 caracteres é barrada na tela com o mínimo da API (10), sem chamar o servidor", async () => {
    renderWithIntl(<RegisterForm />);

    fillAll("Senha@123", "Senha@123");
    submit();

    const password = screen.getByLabelText("Senha");
    await waitFor(() => expect(password).toHaveAttribute("aria-invalid", "true"));
    expect(
      describedByTexts(password).some((t) => t.includes("Senha deve ter pelo menos 10 caracteres"))
    ).toBe(true);
    expect(registerUser).not.toHaveBeenCalled();
  });

  it("termos não aceitos: o checkbox é marcado como inválido com a mensagem associada", async () => {
    renderWithIntl(<RegisterForm />);

    fillAll();
    fireEvent.click(screen.getByRole("checkbox", { name: /Eu concordo/ }));
    submit();

    const terms = screen.getByRole("checkbox", { name: /Eu concordo/ });
    await waitFor(() => expect(terms).toHaveAttribute("aria-invalid", "true"));
    expect(describedByTexts(terms).some((t) => t.includes("Você deve aceitar"))).toBe(true);
  });

  it("indicador de força é um progressbar com nome, valores coerentes e nível em texto", () => {
    renderWithIntl(<RegisterForm />);

    // Minimalista: a barra só aparece depois que a pessoa começa a digitar a senha.
    expect(screen.queryByRole("progressbar", { name: "Força da senha" })).not.toBeInTheDocument();

    fill("Senha", "abc");
    const bar = screen.getByRole("progressbar", { name: "Força da senha" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "20");
    expect(screen.getByText("Fraca")).toBeInTheDocument();

    fill("Senha", "Abcdefghi1");
    expect(bar).toHaveAttribute("aria-valuenow", "80");
    expect(screen.getByText("Forte")).toBeInTheDocument();

    fill("Senha", STRONG);
    expect(bar).toHaveAttribute("aria-valuenow", "100");
  });

  it("o indicador usa a cor do nível e a lista de requisitos marca atendido ou pendente", () => {
    renderWithIntl(<RegisterForm />);

    expect(screen.queryByText(/Pelo menos 10 caracteres/)).not.toBeInTheDocument();

    fill("Senha", "abc");
    const bar = screen.getByRole("progressbar", { name: "Força da senha" });
    expect(bar.firstElementChild).toHaveClass("bg-destructive");
    const valueText = (): string | null => bar.getAttribute("aria-valuetext");
    expect(valueText()).toBe("Fraca, 20%");
    const lowercase = screen.getByText(/Pelo menos uma letra minúscula/);
    expect(lowercase).toHaveTextContent("(atendido)");
    expect(screen.getByText(/Pelo menos 10 caracteres/)).toHaveTextContent("(pendente)");

    fill("Senha", "Ab1");
    expect(bar.firstElementChild).toHaveClass("bg-warning");
    expect(valueText()).toBe("Média, 60%");

    fill("Senha", STRONG);
    expect(bar.firstElementChild).toHaveClass("bg-success");
    expect(valueText()).toBe("Forte, 100%");
    expect(screen.getByText(/Pelo menos um caractere especial/)).toHaveTextContent("(atendido)");
  });

  it("erro do servidor aparece em role=alert, preserva os campos e limpa as senhas", async () => {
    registerUser.mockRejectedValue(new Error("falhou"));
    renderWithIntl(<RegisterForm />);

    fillAll();
    submit();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Erro ao cadastrar");
    expect(screen.getByLabelText("Nome completo")).toHaveValue("Ana Silva");
    expect(screen.getByLabelText("Email")).toHaveValue("ana@exemplo.com");
    await waitFor(() => expect(screen.getByLabelText("Senha")).toHaveValue(""));
    expect(screen.getByLabelText("Confirmar senha")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: /Eu concordo/ })).toBeChecked();
  });

  it("os dois alternadores de senha expõem aria-pressed e nomes distintos", () => {
    renderWithIntl(<RegisterForm />);

    const toggle = screen.getByRole("button", { name: "Mostrar senha" });
    const toggleConfirm = screen.getByRole("button", { name: "Mostrar confirmação da senha" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggleConfirm).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Ocultar senha" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByLabelText("Senha")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Confirmar senha")).toHaveAttribute("type", "password");
  });

  it("o rótulo do checkbox de termos contém o controle", () => {
    renderWithIntl(<RegisterForm />);

    const label = screen.getByRole("checkbox", { name: /Eu concordo/ }).closest("label");
    expect(label).not.toBeNull();
  });

  describe("indicação (?ref=)", () => {
    it("envia o ref normalizado, avisa que foi aplicado e limpa o cookie", async () => {
      (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams("ref=abcd2345"));
      registerUser.mockResolvedValue(undefined);
      renderWithIntl(<RegisterForm />);

      expect(await screen.findByText(/Código de indicação aplicado/)).toBeInTheDocument();
      expect(document.cookie).toContain("ref=ABCD2345");

      fillAll();
      submit();

      await waitFor(() =>
        expect(registerUser).toHaveBeenCalledWith(
          "Ana Silva",
          "ana@exemplo.com",
          STRONG,
          undefined,
          "ABCD2345"
        )
      );
      await waitFor(() => expect(document.cookie).not.toContain("ref="));
    });

    it("ref que o servidor não reconhece não mostra o aviso", async () => {
      (validateReferral as jest.Mock).mockResolvedValue(false);
      (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams("ref=ABCD2345"));
      renderWithIntl(<RegisterForm />);

      await waitFor(() => expect(validateReferral).toHaveBeenCalled());
      expect(screen.queryByText(/Código de indicação aplicado/)).not.toBeInTheDocument();
    });
  });
});
