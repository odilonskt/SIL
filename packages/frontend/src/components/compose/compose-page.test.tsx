import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";

import api, {
  composeSalesPost,
  generatePromotion,
  listChannelLists,
  type ComposeResult,
} from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { ComposePage } from "./compose-page";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  composeSalesPost: jest.fn(),
  generatePromotion: jest.fn(),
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
const mockedGenerate = generatePromotion as jest.Mock;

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

  it("um clique: gera o texto sem modelo e envia o texto revisado", async () => {
    mockLoad({ templates: [] });
    mockedGenerate.mockResolvedValue({
      affiliateLink: RESULT.affiliateLink,
      product: RESULT.product,
      text: "Texto gerado",
      textSource: "rules",
      warnings: ["Texto montado sem IA: cota"],
    });
    mockedCompose.mockResolvedValue(RESULT);
    await renderReady();
    fireEvent.change(screen.getByLabelText("Link do produto"), {
      target: { value: "https://www.amazon.com.br/dp/B000" },
    });
    fireEvent.change(screen.getByLabelText("Lista"), { target: { value: "l1" } });

    fireEvent.click(screen.getByRole("button", { name: "Gerar promoção" }));
    const text = await screen.findByLabelText("Texto do anúncio");
    expect(text).toHaveValue("Texto gerado");
    expect(screen.getByText("Texto montado sem IA: cota")).toBeInTheDocument();

    fireEvent.change(text, { target: { value: "Texto revisado" } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    await screen.findByText("Prévia em Grupo Teste");
    expect(mockedCompose).toHaveBeenCalledWith({
      productUrl: "https://www.amazon.com.br/dp/B000",
      text: "Texto revisado",
      channelListId: "l1",
    });
  });

  it("um clique: erro aparece, o formulário continua e trocar o link descarta o texto", async () => {
    mockLoad();
    mockedGenerate.mockRejectedValueOnce(httpError(400, "Loja não suportada")).mockResolvedValue({
      affiliateLink: RESULT.affiliateLink,
      product: null,
      text: "Escreva aqui",
      textSource: "manual",
      warnings: [],
    });
    await renderReady();
    const url = screen.getByLabelText("Link do produto");
    fireEvent.change(url, { target: { value: "https://loja.test/p" } });

    fireEvent.click(screen.getByRole("button", { name: "Gerar promoção" }));
    expect(await screen.findByText("Loja não suportada")).toBeInTheDocument();
    expect(screen.getByLabelText("Modelo de texto")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Gerar promoção" }));
    expect(await screen.findByLabelText("Texto do anúncio")).toHaveValue("Escreva aqui");
    fireEvent.change(url, { target: { value: "https://loja.test/outro" } });
    expect(screen.queryByLabelText("Texto do anúncio")).not.toBeInTheDocument();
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
      "/automations?tab=campaigns#connections"
    );
  });

  it("sem modelos cadastrados, oferece o automático e permite gerar sem templateId", async () => {
    mockLoad({ templates: [] });
    mockedCompose.mockResolvedValue({
      ...RESULT,
      template: { id: "achado-em-destaque", name: "Achado em destaque", automatic: true },
    });
    await renderReady();

    expect(screen.getByLabelText("Modelo de texto")).toHaveDisplayValue("Automático (recomendado)");
    fireEvent.change(screen.getByLabelText("Link do produto"), {
      target: { value: "https://www.amazon.com.br/dp/B000" },
    });
    fireEvent.change(screen.getByLabelText("Lista"), { target: { value: "l1" } });
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    expect(
      await screen.findByText("Modelo escolhido automaticamente: Achado em destaque.")
    ).toBeInTheDocument();
    expect(mockedCompose).toHaveBeenCalledWith({
      productUrl: "https://www.amazon.com.br/dp/B000",
      channelListId: "l1",
    });
  });

  it("com um só modelo pré-selecionado, escolher o automático permanece", async () => {
    mockLoad({ templates: TEMPLATES.slice(0, 1) });
    await renderReady();
    const select = screen.getByLabelText("Modelo de texto");

    expect(select).toHaveValue("t1");
    fireEvent.change(select, { target: { value: "" } });
    expect(select).toHaveValue("");
  });

  it("pedir o cartão envia formato, tema e nome", async () => {
    mockLoad();
    mockedCompose.mockResolvedValue(RESULT);
    await renderReady();
    fillValid();

    expect(screen.queryByLabelText("Tema")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Imagem do anúncio"), { target: { value: "stories" } });
    fireEvent.change(screen.getByLabelText("Tema"), { target: { value: "dark" } });
    fireEvent.change(screen.getByLabelText("Seu nome ou @ (opcional)"), {
      target: { value: " @eu " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    await screen.findByText("Prévia em Grupo Teste");
    expect(mockedCompose).toHaveBeenCalledWith(
      expect.objectContaining({ card: "stories", cardTheme: "dark", cardHandle: "@eu" })
    );
  });

  it("valida campos obrigatórios sem chamar a API e foca o primeiro inválido", async () => {
    mockLoad();
    await renderReady();

    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));

    const url = screen.getByLabelText("Link do produto");
    expect(url).toHaveAttribute("aria-invalid", "true");
    expect(url).toHaveAttribute("aria-describedby", "compose-url-error");
    expect(screen.getByText("Informe o link do produto.")).toHaveAttribute("role", "alert");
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

  async function renderPreview() {
    mockLoad();
    mockedCompose.mockResolvedValueOnce(RESULT);
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    await screen.findByText("Prévia em Grupo Teste");
  }

  it("foca o título do resultado e copia o link de afiliado", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    await renderPreview();
    expect(screen.getByRole("heading", { name: "Produto" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Copiar link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://sil.test/r/a1"));
  });

  it("publica só depois de confirmar, listando os canais, com Idempotency-Key", async () => {
    await renderPreview();
    mockedCompose.mockResolvedValueOnce({
      ...RESULT,
      salesPost: { ...RESULT.salesPost, status: "SCHEDULED" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publicar agora" }));
    expect(screen.getByText("Publicar em 2 grupos?")).toBeInTheDocument();
    expect(mockedCompose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    await screen.findByText(/enviado para publicação em 2 canais/);
    const [body, key] = mockedCompose.mock.calls[1] as [Record<string, unknown>, string];
    expect(body).toMatchObject({ mode: "publish", channelListId: "l1" });
    expect(key.length).toBeGreaterThanOrEqual(8);
  });

  it("em 409 DUPLICATE_POST oferece publicar mesmo assim com confirmDuplicate e a mesma chave", async () => {
    await renderPreview();
    const duplicate = httpError(409);
    (duplicate.response as { data: unknown }).data = { code: "DUPLICATE_POST" };
    mockedCompose.mockRejectedValueOnce(duplicate).mockResolvedValueOnce(RESULT);
    fireEvent.click(screen.getByRole("button", { name: "Publicar agora" }));
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Publicar mesmo assim" }));
    await screen.findByText(/enviado para publicação/);
    const [first, second] = mockedCompose.mock.calls.slice(1) as [
      [unknown, string],
      [Record<string, unknown>, string],
    ];
    expect(second[0]).toMatchObject({ mode: "publish", confirmDuplicate: true });
    expect(second[1]).toBe(first[1]);
  });

  it("agenda com data dd/mm/aaaa válida e recusa formato ou janela inválidos", async () => {
    await renderPreview();
    fireEvent.click(screen.getByRole("button", { name: "Agendar" }));
    const field = screen.getByLabelText(/Data e hora/);
    fireEvent.change(field, { target: { value: "2026-12-10" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Agendar", hidden: false, description: undefined })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("dd/mm/aaaa hh:mm");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(mockedCompose).toHaveBeenCalledTimes(1);

    const at = new Date(Date.now() + 2 * 86_400_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    fireEvent.change(field, {
      target: {
        value: `${pad(at.getDate())}/${pad(at.getMonth() + 1)}/${at.getFullYear()} ${pad(at.getHours())}:${pad(at.getMinutes())}`,
      },
    });
    mockedCompose.mockResolvedValueOnce(RESULT);
    fireEvent.click(screen.getAllByRole("button", { name: "Agendar" }).at(-1) as HTMLElement);
    await screen.findByText(/Agendado para/);
    const sent = (mockedCompose.mock.calls[1] as [{ scheduledAt: string }])[0];
    expect(sent).toMatchObject({ mode: "schedule" });
    expect(sent.scheduledAt).toMatch(/Z$/);
  });

  it("em 429 de cadência mostra o próximo horário livre", async () => {
    await renderPreview();
    const cadence = httpError(429);
    (cadence.response as { data: unknown }).data = {
      code: "CADENCE_TOO_SOON",
      nextAvailableAt: "2026-12-20T15:30:00.000Z",
    };
    mockedCompose.mockRejectedValueOnce(cadence);
    fireEvent.click(screen.getByRole("button", { name: "Publicar agora" }));
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));
    expect(await screen.findByText(/próximo horário livre é/)).toBeInTheDocument();
  });

  it("recusa link que não é http(s) antes de chamar a API", async () => {
    mockLoad();
    await renderReady();
    fillValid();
    fireEvent.change(screen.getByLabelText("Link do produto"), {
      target: { value: "ftp" + "://loja" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("http" + ":// ou https://");
    expect(mockedCompose).not.toHaveBeenCalled();
  });

  it("valida o link ao sair do campo e recusa mais de 2048 caracteres", async () => {
    mockLoad();
    await renderReady();
    const url = screen.getByLabelText("Link do produto");
    fireEvent.change(url, { target: { value: `https://loja.com/${"a".repeat(2048)}` } });
    fireEvent.blur(url);
    expect(url).toHaveAttribute("aria-invalid", "true");
    expect(url).toHaveAttribute("aria-describedby", "compose-url-error");
    fireEvent.change(url, { target: { value: "https://loja.com/p" } });
    fireEvent.blur(url);
    expect(url).not.toHaveAttribute("aria-invalid");
  });

  it("pré-seleciona o único modelo e marca todos os canais ativos", async () => {
    mockLoad();
    await renderReady();
    expect(screen.getByLabelText("Modelo de texto")).toHaveValue("t1");
    fireEvent.click(screen.getByLabelText("Canais avulsos"));
    fireEvent.click(screen.getByRole("button", { name: "Selecionar todos" }));
    expect(screen.getByLabelText(/Grupo Teste/)).toBeChecked();
    expect(screen.getByLabelText(/Servidor Teste/)).toBeChecked();
    expect(screen.getByLabelText(/Conta Parada/)).not.toBeChecked();
  });

  it("mostra erro de rede com próximo passo", async () => {
    mockLoad();
    mockedCompose.mockRejectedValueOnce(new AxiosError("Network Error"));
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    expect(await screen.findByText(/Sem conexão com o servidor/)).toBeInTheDocument();
  });

  it("em 501 (loja sem prévia) mostra o motivo da API, não 'tente novamente'", async () => {
    mockLoad();
    mockedCompose.mockRejectedValueOnce(
      httpError(501, "A prévia de produtos da Amazon ainda não está disponível")
    );
    await renderReady();
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Gerar prévia" }));
    expect(await screen.findByText(/prévia de produtos da Amazon/)).toBeInTheDocument();
    expect(screen.queryByText(/Tente novamente/)).not.toBeInTheDocument();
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
