import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import api from "@/lib/api";

import StatusPage from "./page";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("next-intl", () => ({
  useTranslations: (namespace: string) => {
    const t = (key: string) => `${namespace}.${key}`;
    t.rich = (key: string) => `${namespace}.${key}`;
    return t;
  },
  useFormatter: () => ({ dateTime: () => "10:00:00" }),
}));

// jsdom não tem ResizeObserver, usado pelo Select do Radix.
global.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mockedApi = api as unknown as { get: jest.Mock; post: jest.Mock; patch: jest.Mock };
const mockedUseAuth = useAuth as jest.Mock;

const HEALTH = {
  status: "ok",
  timestamp: "2026-01-01T00:00:00Z",
  services: { api: "up", database: "up", redis: "down" },
};

const INCIDENTS = [
  {
    id: "i1",
    title: "API fora do ar",
    message: "Investigando",
    severity: "MAJOR",
    resolvedAt: null,
    createdAt: "2026-01-01T10:00:00Z",
  },
  {
    id: "i2",
    title: "Lentidão",
    message: "Normalizado",
    severity: "INFO",
    resolvedAt: "2026-01-01T12:00:00Z",
    createdAt: "2026-01-01T09:00:00Z",
  },
];

function mockGets(incidents: unknown[] = INCIDENTS) {
  mockedApi.get.mockImplementation((url: string) =>
    Promise.resolve({ data: url === "/status" ? HEALTH : incidents })
  );
}

const getCalls = (url: string): string[][] =>
  (mockedApi.get.mock.calls as string[][]).filter(([u]) => u === url);

describe("StatusPage", () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({ user: null });
    mockGets();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  it("consulta /status e lista os serviços com o estado de cada um", async () => {
    render(<StatusPage />);

    expect(await screen.findByText("Status.services.api")).toBeInTheDocument();
    expect(screen.getByText("Status.allOk")).toBeInTheDocument();
    expect(screen.queryByText("Status.checking")).not.toBeInTheDocument();
    expect(screen.getAllByText("Status.operational")).toHaveLength(2);
    expect(screen.getAllByText("Status.down")).toHaveLength(1);
    expect(getCalls("/status")).toHaveLength(1);
  });

  it("antes da 1ª resposta mostra Verificando com Skeleton, sem afirmar falha nem sucesso", () => {
    mockedApi.get.mockImplementation(() => new Promise(() => {}));
    const { container } = render(<StatusPage />);

    expect(screen.getByText("Status.checking")).toBeInTheDocument();
    expect(container.querySelector("[data-slot='skeleton']")).not.toBeNull();
    expect(screen.getByRole("main")).toHaveAttribute("id", "conteudo-principal");
    for (const key of ["allOk", "someDown", "errorTitle", "operational", "down"]) {
      expect(screen.queryByText(`Status.${key}`)).not.toBeInTheDocument();
    }
  });

  it("mostra o erro quando /status falha sem corpo", async () => {
    mockedApi.get.mockImplementation((url: string) =>
      url === "/status" ? Promise.reject(new Error("rede")) : Promise.resolve({ data: [] })
    );
    render(<StatusPage />);

    expect(await screen.findByText("Status.errorTitle")).toBeInTheDocument();
  });

  it("502 com corpo HTML (balanceador) mostra o erro em vez de quebrar a página", async () => {
    mockedApi.get.mockImplementation((url: string) =>
      url === "/status"
        ? Promise.reject(
            Object.assign(new Error("502"), {
              response: { data: "<html><body><h1>502 Bad Gateway</h1></body></html>" },
            })
          )
        : Promise.resolve({ data: [] })
    );
    render(<StatusPage />);

    expect(await screen.findByText("Status.errorTitle")).toBeInTheDocument();
  });

  it("usa o corpo de um 503 como relatório", async () => {
    mockedApi.get.mockImplementation((url: string) =>
      url === "/status"
        ? Promise.reject(
            Object.assign(new Error("503"), {
              response: { data: { ...HEALTH, status: "degraded" } },
            })
          )
        : Promise.resolve({ data: [] })
    );
    render(<StatusPage />);

    expect(await screen.findByText("Status.services.redis")).toBeInTheDocument();
    expect(screen.getByText("Status.someDown")).toBeInTheDocument();
    expect(screen.queryByText("Status.errorTitle")).not.toBeInTheDocument();
  });

  it("repete GET /status a cada 30 s", async () => {
    jest.useFakeTimers();
    render(<StatusPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(getCalls("/status")).toHaveLength(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(29_999);
    });
    expect(getCalls("/status")).toHaveLength(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(getCalls("/status")).toHaveLength(2);
  });

  describe("histórico de incidentes", () => {
    it("lista GET /status/incidents com a variante de severidade", async () => {
      render(<StatusPage />);

      expect(await screen.findByText("Histórico de incidentes")).toBeInTheDocument();
      expect(screen.getByText("API fora do ar")).toBeInTheDocument();
      expect(screen.getByText("Incidente grave").className).toContain("bg-destructive");
      expect(screen.getByText("Informativo").className).toContain("bg-secondary");
      expect(screen.getByText("Em aberto")).toBeInTheDocument();
      expect(screen.getByText("Resolvido")).toBeInTheDocument();
      expect(getCalls("/status/incidents")).toHaveLength(1);
    });

    it("não mostra o histórico quando não há incidentes", async () => {
      mockGets([]);
      render(<StatusPage />);

      await waitFor(() => expect(getCalls("/status/incidents")).toHaveLength(1));
      await screen.findByText("Status.services.api");
      expect(screen.queryByText("Histórico de incidentes")).not.toBeInTheDocument();
    });
  });

  describe("inscrição", () => {
    function subscribe(email: string) {
      fireEvent.change(screen.getByLabelText("Status.subscribe.emailPlaceholder"), {
        target: { value: email },
      });
      fireEvent.click(screen.getByRole("button", { name: "Status.subscribe.submit" }));
    }

    it("envia POST /status/subscribe com { email } e mostra o sucesso", async () => {
      mockedApi.post.mockResolvedValue({ data: {} });
      render(<StatusPage />);

      subscribe("ana@exemplo.com");

      expect(await screen.findByText("Status.subscribe.success")).toBeInTheDocument();
      expect(mockedApi.post).toHaveBeenCalledWith("/status/subscribe", {
        email: "ana@exemplo.com",
      });
      expect(screen.getByLabelText("Status.subscribe.emailPlaceholder")).toHaveValue("");
    });

    it("mostra o erro e mantém o e-mail quando a inscrição falha", async () => {
      mockedApi.post.mockRejectedValue(new Error("falhou"));
      render(<StatusPage />);

      subscribe("ana@exemplo.com");

      const alert = await screen.findByText("Status.subscribe.error");
      expect(alert.closest('[role="alert"]')).toBeInTheDocument();
      expect(screen.getByLabelText("Status.subscribe.emailPlaceholder")).toHaveValue(
        "ana@exemplo.com"
      );
    });
  });

  describe("painel do admin", () => {
    it("não aparece para quem não é ADMIN", async () => {
      render(<StatusPage />);

      await screen.findByText("Histórico de incidentes");
      expect(screen.queryByText("Painel do admin — incidentes")).not.toBeInTheDocument();
    });

    it("publica o incidente com POST /status/incidents e recarrega os abertos", async () => {
      mockedUseAuth.mockReturnValue({ user: { role: "ADMIN" } });
      mockedApi.post.mockResolvedValue({ data: {} });
      render(<StatusPage />);

      await screen.findByText("Painel do admin — incidentes");
      const publish = screen.getByRole("button", { name: "Publicar incidente" });
      expect(publish).toBeDisabled();

      fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Manutenção" } });
      fireEvent.change(screen.getByLabelText("Mensagem"), { target: { value: "Janela curta" } });
      const callsBefore = getCalls("/status/incidents").length;
      fireEvent.click(publish);

      expect(
        await screen.findByText("Incidente publicado e inscritos notificados por e-mail.")
      ).toBeInTheDocument();
      expect(mockedApi.post).toHaveBeenCalledWith("/status/incidents", {
        title: "Manutenção",
        message: "Janela curta",
        severity: "MINOR",
      });
      expect(getCalls("/status/incidents").length).toBeGreaterThan(callsBefore);
      expect(screen.getByLabelText("Título")).toHaveValue("");
    });

    it("resolve o incidente aberto com PATCH /status/incidents/:id/resolve", async () => {
      mockedUseAuth.mockReturnValue({ user: { role: "ADMIN" } });
      mockedApi.patch.mockResolvedValue({ data: {} });
      render(<StatusPage />);

      fireEvent.click(await screen.findByRole("button", { name: "Marcar resolvido" }));

      await waitFor(() =>
        expect(mockedApi.patch).toHaveBeenCalledWith("/status/incidents/i1/resolve")
      );
    });

    it("mostra o erro quando a publicação falha", async () => {
      mockedUseAuth.mockReturnValue({ user: { role: "ADMIN" } });
      mockedApi.post.mockRejectedValue(new Error("falhou"));
      render(<StatusPage />);

      await screen.findByText("Painel do admin — incidentes");
      fireEvent.change(screen.getByLabelText("Título"), { target: { value: "X" } });
      fireEvent.change(screen.getByLabelText("Mensagem"), { target: { value: "Y" } });
      fireEvent.click(screen.getByRole("button", { name: "Publicar incidente" }));

      expect(await screen.findByText("Erro ao publicar o incidente")).toBeInTheDocument();
    });
  });
});
