import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";

import api, { composeSalesPost, listChannelLists, type ComposeResult } from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { ComposePage } from "./compose-page";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  composeSalesPost: jest.fn(),
  listChannelLists: jest.fn(),
  createChannelList: jest.fn(),
  renameChannelList: jest.fn(),
  deleteChannelList: jest.fn(),
  addChannelListItem: jest.fn(),
  removeChannelListItem: jest.fn(),
}));

const mockedGet = (api as unknown as { get: jest.Mock }).get;
const mockedCompose = composeSalesPost as jest.Mock;
const mockedLists = listChannelLists as jest.Mock;

const CONNECTIONS = [
  { id: "c1", platform: "TELEGRAM", label: "Grupo Teste", isActive: true, createdAt: "" },
  { id: "c2", platform: "DISCORD", label: "Servidor Teste", isActive: true, createdAt: "" },
  { id: "c3", platform: "X", label: "Conta Parada", isActive: false, createdAt: "" },
];
const TEMPLATES = [{ id: "t1", name: "Oferta simples", body: "", createdAt: "", updatedAt: "" }];
const LISTS = [
  {
    id: "l1",
    name: "Lista de teste",
    createdAt: "",
    updatedAt: "",
    items: [
      {
        createdAt: "",
        socialConnection: { id: "c1", label: "Grupo Teste", platform: "TELEGRAM", isActive: true },
      },
    ],
  },
];

const RESULT: ComposeResult = {
  salesPost: { id: "p1", status: "DRAFT", message: "texto", imageUrl: null },
  affiliateLink: { id: "a1", marketplace: "AMAZON", shortUrl: "https://sil.test/r/a1" },
  product: {
    title: "Produto de teste",
    price: 10,
    originalPrice: 20,
    imageUrl: "https://img.test/p.png",
    source: "official-api",
  },
  warnings: [],
  previews: [
    {
      connectionId: "c1",
      platform: "TELEGRAM",
      label: "Grupo Teste",
      text: "Texto do canal um",
      charCount: 17,
      warnings: [],
    },
    {
      connectionId: "c2",
      platform: "DISCORD",
      label: "Servidor Teste",
      text: "Texto do canal dois",
      charCount: 19,
      warnings: ["Texto com 2100 caracteres excede o limite de 2000 do canal DISCORD"],
    },
  ],
};

function httpError(status: number, message?: string): AxiosError {
  return new AxiosError("falha", "ERR", undefined, undefined, {
    status,
    data: message ? { message } : {},
    statusText: "",
    headers: {},
    config: {} as never,
  });
}

function mockLoad({
  connections = CONNECTIONS,
  templates = TEMPLATES,
  lists = LISTS,
}: { connections?: unknown[]; templates?: unknown[]; lists?: unknown[] } = {}) {
  mockedGet.mockImplementation((url: string) =>
    Promise.resolve({ data: url === "/content-templates" ? templates : connections })
  );
  mockedLists.mockResolvedValue(lists);
}

async function renderReady() {
  renderWithIntl(<ComposePage />);
  await screen.findByLabelText("Link do produto");
}

function fillValid() {
  fireEvent.change(screen.getByLabelText("Link do produto"), {
    target: { value: "https://www.amazon.com.br/dp/B000" },
  });
  fireEvent.change(screen.getByLabelText("Modelo de texto"), { target: { value: "t1" } });
  fireEvent.change(screen.getByLabelText("Lista"), { target: { value: "l1" } });
}

// jsdom não tem estes recursos, usados pelo Dialog do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe("ComposePage", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("mostra o carregamento anunciado e depois o formulário", async () => {
    mockLoad();
    renderWithIntl(<ComposePage />);

    expect(screen.getByRole("status")).toHaveTextContent("Carregando canais, listas e modelos...");
    expect(await screen.findByLabelText("Link do produto")).toBeInTheDocument();
    expect(mockedGet).toHaveBeenCalledWith("/automation/connections");
    expect(mockedGet).toHaveBeenCalledWith("/content-templates");
  });

  it("mostra LoadError e recarrega ao tentar novamente", async () => {
    mockedGet.mockRejectedValue(new Error("rede"));
    mockedLists.mockResolvedValue([]);
    renderWithIntl(<ComposePage />);

    expect(
      await screen.findByText("Não foi possível carregar seus canais, listas e modelos.")
    ).toBeInTheDocument();

    mockLoad();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByLabelText("Link do produto")).toBeInTheDocument();
  });

  it("mostra o estado vazio sem canais conectados", async () => {
    mockLoad({ connections: [], lists: [] });
    renderWithIntl(<ComposePage />);

    expect(await screen.findByText("Nenhum canal conectado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para Automações" })).toHaveAttribute(
      "href",
      "/automations"
    );
  });

  it("orienta a criar um modelo e desabilita o envio quando não há modelos", async () => {
    mockLoad({ templates: [] });
    await renderReady();

    expect(screen.getByRole("link", { name: "Criar modelo" })).toHaveAttribute(
      "href",
      "/automations"
    );
    expect(screen.getByRole("button", { name: "Gerar prévia" })).toBeDisabled();
  });

  it("valida campos obrigatórios sem chamar a API e foca o primeiro inválido", async () => {
    mockLoad();
    await renderReady();

    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    const url = screen.getByLabelText("Link do produto");
    expect(url).toHaveAttribute("aria-invalid", "true");
    expect(url).toHaveAttribute("aria-describedby", "compose-url-error");
    expect(screen.getByText("Informe o link do produto.")).toHaveAttribute("role", "alert");
    expect(screen.getByText("Escolha um modelo de texto.")).toBeInTheDocument();
    expect(screen.getByText("Escolha uma lista de canais.")).toBeInTheDocument();
    expect(url).toHaveFocus();
    expect(mockedCompose).not.toHaveBeenCalled();
  });

  it("gera a prévia com lista de canais e mostra um cartão por canal com aviso de limite", async () => {
    mockLoad();
    mockedCompose.mockResolvedValue(RESULT);
    await renderReady();
    fillValid();

    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    expect(await screen.findByText("Prévia em Grupo Teste")).toBeInTheDocument();
    expect(mockedCompose).toHaveBeenCalledTimes(1);
    expect(mockedCompose).toHaveBeenCalledWith({
      productUrl: "https://www.amazon.com.br/dp/B000",
      templateId: "t1",
      channelListId: "l1",
    });
    expect(screen.getByText("Prévia em Servidor Teste")).toBeInTheDocument();
    expect(screen.getByText("Texto do canal dois")).toBeInTheDocument();
    expect(screen.getByText("19 caracteres")).toBeInTheDocument();
    expect(
      screen.getByText("Texto com 2100 caracteres excede o limite de 2000 do canal DISCORD")
    ).toBeInTheDocument();
    expect(screen.getByText("Produto de teste")).toBeInTheDocument();
    expect(
      screen.getByText("Rascunho salvo. Este anúncio ainda não foi publicado.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver rascunhos em Automações" })).toHaveAttribute(
      "href",
      "/automations"
    );
  });

  it("mantém publicar e agendar desabilitados e rotulados 'em breve'", async () => {
    mockLoad();
    mockedCompose.mockResolvedValue(RESULT);
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    await screen.findByText("Prévia em Grupo Teste");

    const publish = screen.getByRole("button", { name: /Publicar agora/ });
    const schedule = screen.getByRole("button", { name: /Agendar/ });
    for (const button of [publish, schedule]) {
      expect(button).toBeDisabled();
      expect(button).toHaveTextContent("em breve");
    }
    expect(mockedCompose).toHaveBeenCalledTimes(1);
  });

  it("não mostra preço quando a API não informa", async () => {
    mockLoad();
    mockedCompose.mockResolvedValue({
      ...RESULT,
      product: { ...RESULT.product, price: null, originalPrice: null },
    });
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    expect(
      await screen.findByText("A loja não informou o preço, por isso o anúncio sai sem preço.")
    ).toBeInTheDocument();
    expect(screen.queryByText("Preço")).not.toBeInTheDocument();
  });

  it("envia targetIds com canais avulsos e não oferece canal inativo", async () => {
    mockLoad();
    mockedCompose.mockResolvedValue(RESULT);
    await renderReady();
    fireEvent.change(screen.getByLabelText("Link do produto"), {
      target: { value: "https://www.amazon.com.br/dp/B000" },
    });
    fireEvent.change(screen.getByLabelText("Modelo de texto"), { target: { value: "t1" } });
    fireEvent.click(screen.getByRole("radio", { name: "Canais avulsos" }));

    expect(screen.getByRole("checkbox", { name: /Conta Parada/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Grupo Teste/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Servidor Teste/ }));
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    await screen.findByText("Prévia em Grupo Teste");
    expect(mockedCompose).toHaveBeenCalledWith({
      productUrl: "https://www.amazon.com.br/dp/B000",
      templateId: "t1",
      targetIds: ["c1", "c2"],
    });
  });

  it("desabilita o botão durante o envio", async () => {
    mockLoad();
    let finish: () => void = () => undefined;
    mockedCompose.mockReturnValue(
      new Promise<ComposeResult>((resolve) => {
        finish = () => resolve(RESULT);
      })
    );
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    expect(await screen.findByRole("button", { name: "Gerando prévia..." })).toBeDisabled();
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(await screen.findByText("Prévia em Grupo Teste")).toBeInTheDocument();
  });

  it("mostra a mensagem do servidor em 400, sem prévia", async () => {
    mockLoad();
    mockedCompose.mockRejectedValue(httpError(400, "Não reconhecemos essa loja pela URL."));
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não reconhecemos essa loja pela URL.");
    expect(screen.queryByText(/Prévia em/)).not.toBeInTheDocument();
  });

  it("explica 404 como canal ou lista não encontrado", async () => {
    mockLoad();
    mockedCompose.mockRejectedValue(httpError(404, "Lista não encontrada"));
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    expect(
      await screen.findByText(/Um canal ou a lista escolhida não foi encontrado/)
    ).toBeInTheDocument();
  });

  it("em 403 mostra a mensagem do servidor com link para os planos", async () => {
    mockLoad();
    mockedCompose.mockRejectedValue(httpError(403, "Seu plano atingiu o limite de links."));
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Seu plano atingiu o limite de links.");
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/precos");
  });

  it("usa texto genérico em erro 500 sem vazar a mensagem do servidor", async () => {
    mockLoad();
    mockedCompose.mockRejectedValue(httpError(500, "stack interna"));
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não foi possível gerar a prévia agora. Tente novamente."
      )
    );
    expect(screen.queryByText(/stack interna/)).not.toBeInTheDocument();
  });

  it("'Novo anúncio' volta ao formulário com o link vazio", async () => {
    mockLoad();
    mockedCompose.mockResolvedValue(RESULT);
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    await screen.findByText("Prévia em Grupo Teste");

    fireEvent.click(screen.getByRole("button", { name: "Novo anúncio" }));

    expect(await screen.findByLabelText("Link do produto")).toHaveValue("");
  });
});
