import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";

import { AutomationWizard } from "./automation-wizard";
import type { SocialConnection } from "./types";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));
jest.mock("./connection-form-dialog", () => ({
  ConnectionFormDialog: ({
    open,
    onCreated: created,
  }: {
    open: boolean;
    onCreated: (connection: SocialConnection) => void;
  }) =>
    open ? (
      <button
        type="button"
        onClick={() =>
          created({
            id: "new-conn",
            label: "Canal novo",
            platform: "DISCORD",
          } as SocialConnection)
        }
      >
        stub-criar-conexao
      </button>
    ) : null,
}));
jest.mock("./template-form-dialog", () => ({
  TemplateFormDialog: ({
    open,
    onCreated: created,
  }: {
    open: boolean;
    onCreated: (template: { id: string; name: string; body: string }) => void;
  }) =>
    open ? (
      <button
        type="button"
        onClick={() => created({ id: "new-tpl", name: "Template novo", body: "corpo" })}
      >
        stub-criar-template
      </button>
    ) : null,
}));

// jsdom não tem estes recursos, usados pelo Select e pelo Checkbox do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const mockedApi = api as unknown as { get: jest.Mock; post: jest.Mock; patch: jest.Mock };
const onCreated = jest.fn();
const onOpenChange = jest.fn();

const CONNECTIONS = [
  { id: "conn-1", platform: "TELEGRAM", label: "Loja Telegram" },
  { id: "conn-tt", platform: "TIKTOK_SHOP", label: "Loja TikTok" },
];
const TEMPLATES = [{ id: "tpl-1", name: "Oferta do dia", body: "Corpo do template" }];
const PRODUCTS = [{ id: "prod-1", name: "Fone Bluetooth", description: "Fone sem fio" }];

function mockGets(): void {
  mockedApi.get.mockImplementation((url: string) => {
    if (url === "/automation/connections") {
      return Promise.resolve({ data: CONNECTIONS });
    }
    if (url === "/content-templates") {
      return Promise.resolve({ data: TEMPLATES });
    }
    return Promise.resolve({ data: { products: PRODUCTS } });
  });
}

function title(step: string): HTMLElement {
  return screen.getByText(`Nova automação — ${step}`);
}

function next(): void {
  fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
}

async function goToProducts(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: /Loja Telegram/ }));
  next();
  await screen.findByText("Nova automação — Produtos");
}

async function goToContent(): Promise<void> {
  await goToProducts();
  fireEvent.click(await screen.findByRole("checkbox", { name: /Fone Bluetooth/ }));
  next();
  await screen.findByText("Nova automação — Conteúdo");
}

async function goToSchedule(): Promise<void> {
  await goToContent();
  fireEvent.click(await screen.findByRole("button", { name: /Oferta do dia/ }));
  next();
  await screen.findByText("Nova automação — Programação");
}

async function goToReview(name = "Minha automação"): Promise<void> {
  await goToSchedule();
  fireEvent.change(screen.getByLabelText("Nome da automação"), { target: { value: name } });
  next();
  await screen.findByText("Nova automação — Revisão");
}

function lastPost(): [string, Record<string, unknown>] {
  return (mockedApi.post.mock.calls as [string, Record<string, unknown>][]).at(-1)!;
}

describe("AutomationWizard", () => {
  beforeEach(async () => {
    mockGets();
    render(<AutomationWizard open onOpenChange={onOpenChange} onCreated={onCreated} />);
    // Espera as três cargas iniciais terminarem, para os setState caírem dentro do act.
    await screen.findByRole("button", { name: /Loja Telegram/ });
    await act(async () => {
      await Promise.resolve();
    });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("ao abrir busca conexões, templates e produtos (limit 100), sem TikTok Shop", async () => {
    expect(await screen.findByRole("button", { name: /Loja Telegram/ })).toBeInTheDocument();

    expect(mockedApi.get.mock.calls).toEqual([
      ["/automation/connections"],
      ["/content-templates"],
      ["/products", { params: { limit: 100 } }],
    ]);
    expect(screen.queryByText("Loja TikTok")).not.toBeInTheDocument();
    expect(title("Canal")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Voltar/ })).toBeDisabled();
  });

  describe("validação por passo", () => {
    it("não avança sem canal", async () => {
      await screen.findByRole("button", { name: /Loja Telegram/ });
      next();

      expect(await screen.findByText("Selecione um canal")).toBeInTheDocument();
      expect(title("Canal")).toBeInTheDocument();
    });

    it("não avança sem produto", async () => {
      await goToProducts();
      next();

      expect(await screen.findByText("Selecione pelo menos um produto")).toBeInTheDocument();
      expect(title("Produtos")).toBeInTheDocument();
    });

    it("não avança sem template", async () => {
      await goToContent();
      next();

      expect(await screen.findByText("Selecione um template")).toBeInTheDocument();
      expect(title("Conteúdo")).toBeInTheDocument();
    });

    it("bloqueia intervalo menor que 5 minutos e nome vazio", async () => {
      await goToSchedule();
      fireEvent.change(screen.getByLabelText("Intervalo entre publicações (minutos)"), {
        target: { value: "4" },
      });
      next();

      expect(await screen.findByText("Mínimo de 5 minutos")).toBeInTheDocument();
      expect(screen.getByText("Dê um nome pra essa automação")).toBeInTheDocument();
      expect(title("Programação")).toBeInTheDocument();
    });

    it("Voltar retorna ao passo anterior", async () => {
      await goToProducts();
      fireEvent.click(screen.getByRole("button", { name: /Voltar/ }));

      expect(await screen.findByText("Nova automação — Canal")).toBeInTheDocument();
    });
  });

  it("cria canal e template pelos diálogos e já os seleciona", async () => {
    fireEvent.click(await screen.findByRole("button", { name: /Conectar novo canal/ }));
    fireEvent.click(await screen.findByText("stub-criar-conexao"));
    expect(await screen.findByRole("button", { name: /Canal novo/ })).toBeInTheDocument();

    next();
    await screen.findByText("Nova automação — Produtos");
    fireEvent.click(await screen.findByRole("checkbox", { name: /Fone Bluetooth/ }));
    next();
    await screen.findByText("Nova automação — Conteúdo");

    fireEvent.click(screen.getByRole("button", { name: /Criar novo template/ }));
    fireEvent.click(await screen.findByText("stub-criar-template"));
    expect(await screen.findByRole("button", { name: /Template novo/ })).toBeInTheDocument();
    next();
    await screen.findByText("Nova automação — Programação");
  });

  it("mostra o resumo na revisão", async () => {
    await goToReview();

    expect(screen.getByText("Loja Telegram (Telegram)")).toBeInTheDocument();
    expect(screen.getByText("1 selecionado(s)")).toBeInTheDocument();
    expect(screen.getByText("Oferta do dia")).toBeInTheDocument();
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.getByText("Semi-automático (requer aprovação)")).toBeInTheDocument();
  });

  describe("salvar", () => {
    it("rascunho: POST /campaigns com números só quando preenchidos", async () => {
      mockedApi.post.mockResolvedValue({ data: { id: "camp-1" } });
      await goToSchedule();
      fireEvent.change(screen.getByLabelText("Nome da automação"), { target: { value: "Auto" } });
      fireEvent.change(screen.getByLabelText("Intervalo entre publicações (minutos)"), {
        target: { value: "15" },
      });
      fireEvent.change(screen.getByLabelText("Preço máximo"), { target: { value: "99.9" } });
      next();
      await screen.findByText("Nova automação — Revisão");

      fireEvent.click(screen.getByRole("button", { name: "Salvar como rascunho" }));

      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      const [url, body] = lastPost();
      expect(url).toBe("/campaigns");
      expect(body).toStrictEqual({
        name: "Auto",
        connectionId: "conn-1",
        templateId: "tpl-1",
        productIds: ["prod-1"],
        intervalMinutes: 15,
        approvalMode: "SEMI_AUTOMATIC",
        minPrice: undefined,
        maxPrice: 99.9,
        minDiscountPercent: undefined,
        minRating: undefined,
      });
      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(mockedApi.patch).not.toHaveBeenCalled();
    });

    it("rascunho: envia todos os filtros preenchidos como número", async () => {
      mockedApi.post.mockResolvedValue({ data: { id: "camp-1" } });
      await goToSchedule();
      fireEvent.change(screen.getByLabelText("Nome da automação"), { target: { value: "Auto" } });
      fireEvent.change(screen.getByLabelText("Preço mínimo"), { target: { value: "10.5" } });
      fireEvent.change(screen.getByLabelText("Preço máximo"), { target: { value: "99" } });
      fireEvent.change(screen.getByLabelText("Desconto mínimo (%)"), { target: { value: "20" } });
      fireEvent.change(screen.getByLabelText("Nota mínima"), { target: { value: "4.5" } });
      next();
      await screen.findByText("Nova automação — Revisão");

      fireEvent.click(screen.getByRole("button", { name: "Salvar como rascunho" }));

      await waitFor(() => expect(mockedApi.post).toHaveBeenCalledTimes(1));
      expect(lastPost()[1]).toMatchObject({
        intervalMinutes: 60,
        minPrice: 10.5,
        maxPrice: 99,
        minDiscountPercent: 20,
        minRating: 4.5,
      });
    });

    it("rascunho: mostra o erro e não fecha quando o POST falha", async () => {
      mockedApi.post.mockRejectedValue(new Error("falhou"));
      await goToReview();

      fireEvent.click(screen.getByRole("button", { name: "Salvar como rascunho" }));

      expect(await screen.findByText("Erro ao criar a automação")).toBeInTheDocument();
      expect(onCreated).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("salvar e ativar: POST /campaigns e depois PATCH /campaigns/:id/activate", async () => {
      mockedApi.post.mockResolvedValue({ data: { id: "camp-9" } });
      mockedApi.patch.mockResolvedValue({ data: {} });
      await goToReview();

      fireEvent.click(screen.getByRole("button", { name: "Salvar e ativar" }));

      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(mockedApi.patch).toHaveBeenCalledWith("/campaigns/camp-9/activate");
      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/não pôde ser ativada/)).not.toBeInTheDocument();
    });

    it("salvar e ativar com falha na ativação: fica rascunho, avisa, chama onCreated e fecha", async () => {
      mockedApi.post.mockResolvedValue({ data: { id: "camp-9" } });
      mockedApi.patch.mockRejectedValue(new Error("falhou"));
      await goToReview();

      fireEvent.click(screen.getByRole("button", { name: "Salvar e ativar" }));

      const warning = await screen.findByText(
        "A automação foi salva como rascunho, mas não pôde ser ativada: erro desconhecido"
      );
      expect(warning.closest('[role="alert"]')).toBeInTheDocument();
      expect(mockedApi.post).toHaveBeenCalledTimes(1);
      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("salvar e ativar: se o POST falha, não tenta ativar", async () => {
      mockedApi.post.mockRejectedValue(new Error("falhou"));
      await goToReview();

      fireEvent.click(screen.getByRole("button", { name: "Salvar e ativar" }));

      expect(await screen.findByText("Erro ao criar a automação")).toBeInTheDocument();
      expect(mockedApi.patch).not.toHaveBeenCalled();
      expect(onCreated).not.toHaveBeenCalled();
    });
  });
});

describe("AutomationWizard com as buscas iniciais falhando", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("segue silencioso: sem erro na tela e com a lista de canais vazia", async () => {
    mockedApi.get.mockImplementation(() => Promise.reject(new Error("falhou")));
    render(<AutomationWizard open onOpenChange={onOpenChange} onCreated={onCreated} />);

    await waitFor(() => expect(mockedApi.get).toHaveBeenCalledTimes(3));
    expect(screen.getByText("Nenhum canal conectado ainda.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
