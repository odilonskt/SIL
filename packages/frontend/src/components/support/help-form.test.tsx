import { fireEvent, screen } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { HelpForm } from "./help-form";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("./admin-tickets-section", () => ({ AdminTicketsSection: () => null }));

const mockedApi = api as unknown as { get: jest.Mock; post: jest.Mock };
const mockedUseAuth = useAuth as jest.Mock;

const TICKET = {
  id: "t1",
  subject: "Link não abre",
  message: "O link gerado não abre no celular",
  status: "IN_PROGRESS",
  createdAt: "2026-12-19T12:00:00Z",
  updatedAt: "2026-12-19T12:00:00Z",
};

beforeEach(() => {
  jest.resetAllMocks();
  mockedUseAuth.mockReturnValue({ user: { id: "u1", role: "USER" }, isLoading: false });
  mockedApi.get.mockResolvedValue({ data: [TICKET] });
});

describe("HelpForm (7 idiomas, tarefa 4.1)", () => {
  it("pt: títulos, campos, botão e status do chamado", async () => {
    renderWithIntl(<HelpForm />);

    expect(screen.getByRole("heading", { name: "Meus chamados" })).toBeInTheDocument();
    expect(screen.getByLabelText("Assunto")).toHaveAttribute(
      "placeholder",
      "Resumo do seu problema"
    );
    expect(screen.getByLabelText("Mensagem")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar chamado" })).toBeInTheDocument();
    expect(await screen.findByText("Em andamento")).toBeInTheDocument();
  });

  it("en: textos e validação no idioma da tela, sem enviar", async () => {
    renderWithIntl(<HelpForm />, "en");

    expect(screen.getByRole("heading", { name: "My tickets" })).toBeInTheDocument();
    expect(await screen.findByText("In progress")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send ticket" }));

    expect(await screen.findByText("Subject is required")).toBeInTheDocument();
    expect(screen.getByText("Message must have at least 10 characters")).toBeInTheDocument();
    expect(mockedApi.post).not.toHaveBeenCalled();
  });

  it("ar: lista vazia traduzida", async () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    renderWithIntl(<HelpForm />, "ar");

    expect(await screen.findByText("لم تفتح أي تذكرة بعد.")).toBeInTheDocument();
  });

  it("sem sessão: link de login dentro da frase traduzida", () => {
    mockedUseAuth.mockReturnValue({ user: null, isLoading: false });
    renderWithIntl(<HelpForm />, "en");

    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
    expect(screen.getByText(/to open a support ticket\./)).toBeInTheDocument();
  });

  it("vindo da política de privacidade, o assunto já vem como pedido LGPD", async () => {
    window.history.pushState({}, "", "/support?pedido=privacidade");
    renderWithIntl(<HelpForm />);

    expect(screen.getByLabelText("Assunto")).toHaveValue("LGPD: pedido sobre meus dados");
    expect(await screen.findByText("Em andamento")).toBeInTheDocument();
    window.history.pushState({}, "", "/support");
  });
});
