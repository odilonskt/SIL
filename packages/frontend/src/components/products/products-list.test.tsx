import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import pt from "../../../messages/pt.json";

import { ProductsList } from "./products-list";
import type { Product } from "./types";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), delete: jest.fn(), patch: jest.fn() },
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
let mockQuery = "";
const replace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  useRouter: () => ({ replace }),
}));
jest.mock("./categories-manager-dialog", () => ({ CategoriesManagerDialog: () => null }));
jest.mock("./product-form-dialog", () => ({
  ProductFormDialog: ({ open, product }: { open: boolean; product: Product | null }) =>
    open ? <div>{`form-open:${product?.name ?? "novo"}`}</div> : null,
}));

// jsdom não tem estes recursos, usados pelo Select e pelo DropdownMenu do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const mockedApi = api as unknown as { get: jest.Mock; delete: jest.Mock; patch: jest.Mock };
const mockedUseAuth = useAuth as jest.Mock;

const CATEGORIES = [
  { id: "c1", name: "Eletrônicos" },
  { id: "c2", name: "Casa" },
];

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "p1",
    name: "Fone Bluetooth",
    description: "Fone sem fio",
    categoryId: "c1",
    category: CATEGORIES[0],
    status: "PENDING",
    price: 1234.5,
    originalPrice: null,
    imageUrl: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    _count: { feedbacks: 3, views: 7 },
    ...overrides,
  };
}

const STATS = { totalProducts: 11, totalViews: 222, totalFeedbacks: 33 };

function mockGets(products: Product[] = [makeProduct()], totalPages = 1): void {
  mockedApi.get.mockImplementation((url: string) => {
    if (url === "/categories") {
      return Promise.resolve({ data: CATEGORIES });
    }
    if (url === "/products/stats") {
      return Promise.resolve({ data: STATS });
    }
    return Promise.resolve({
      data: { products, meta: { total: products.length, page: 1, limit: 10, totalPages } },
    });
  });
}

type ListParams = { page: number; limit: number; category?: string; search?: string };

function productCalls(): ListParams[] {
  return (mockedApi.get.mock.calls as [string, { params: ListParams }][])
    .filter(([url]) => url === "/products")
    .map(([, config]) => config.params);
}

function getCallUrls(): string[] {
  return (mockedApi.get.mock.calls as [string][]).map(([url]) => url);
}

describe("ProductsList", () => {
  beforeEach(() => {
    mockQuery = "";
    mockedUseAuth.mockReturnValue({ user: { role: "ADMIN" }, isLoading: false });
    mockGets();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.resetAllMocks();
  });

  it("carrega categorias, estatísticas e a primeira página de produtos", async () => {
    renderWithIntl(<ProductsList />);

    expect(await screen.findByText("Fone Bluetooth")).toBeInTheDocument();
    expect(getCallUrls()).toEqual(
      expect.arrayContaining(["/categories", "/products/stats", "/products"])
    );
    expect(productCalls()).toEqual([
      { page: 1, limit: 10, category: undefined, search: undefined },
    ]);
    expect(await screen.findByText("Produtos aprovados")).toBeInTheDocument();
    expect(screen.getByText("11")).toBeInTheDocument();
    expect(screen.getByText("222")).toBeInTheDocument();
    expect(screen.getByText("33")).toBeInTheDocument();
  });

  it("anuncia carregando e depois a contagem de resultados em role=status", async () => {
    renderWithIntl(<ProductsList />);

    expect(screen.getByRole("status")).toHaveTextContent("Carregando...");
    await screen.findByText("Fone Bluetooth");
    expect(screen.getByRole("status")).toHaveTextContent("1 resultados");
  });

  it("localiza os controles por papel e nome acessível", async () => {
    renderWithIntl(<ProductsList />);

    await screen.findByText("Fone Bluetooth");
    // O h1 é do DashboardShell; a lista só traz a descrição.
    expect(screen.getByText(/Catálogo de produtos/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Buscar produtos" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Filtrar por categoria" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Categorias" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Novo produto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Status" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
  });

  it("formata o preço em BRL e usa traço quando não há preço", async () => {
    mockGets([
      makeProduct({ id: "p1", price: 1234.5 }),
      makeProduct({ id: "p2", name: "Sem preço", price: null }),
    ]);
    renderWithIntl(<ProductsList />);

    expect(await screen.findByText(/R\$\s*1\.234,50/)).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("mostra o estado vazio", async () => {
    mockGets([]);
    renderWithIntl(<ProductsList />);

    expect(await screen.findByText("Nenhum produto encontrado.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).not.toBeInTheDocument();
  });

  it("busca de novo quando o ?search= da URL muda com a tela aberta", async () => {
    const view = renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");

    mockQuery = "search=fone";
    view.rerender(
      <NextIntlClientProvider locale="pt" messages={pt}>
        <ProductsList />
      </NextIntlClientProvider>
    );

    expect(screen.getByRole("textbox", { name: "Buscar produtos" })).toHaveValue("fone");
    await waitFor(() => expect(productCalls().at(-1)).toMatchObject({ search: "fone", page: 1 }));
  });

  it("limpa os filtros do estado vazio, a URL e devolve o foco à busca", async () => {
    mockQuery = "search=xyz";
    mockGets([]);
    renderWithIntl(<ProductsList />);

    fireEvent.click(await screen.findByRole("button", { name: "Limpar filtros" }));

    expect(replace).toHaveBeenCalledWith("/products");
    const input = screen.getByRole("textbox", { name: "Buscar produtos" });
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    await waitFor(() => expect(productCalls().at(-1)?.search).toBeUndefined());
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).not.toBeInTheDocument();
  });

  it("mostra o erro quando a carga falha", async () => {
    mockedApi.get.mockImplementation((url: string) =>
      url === "/products"
        ? Promise.reject(new Error("falhou"))
        : Promise.resolve({ data: url === "/categories" ? CATEGORIES : STATS })
    );
    renderWithIntl(<ProductsList />);

    const message = await screen.findByText("Erro ao carregar produtos");
    expect(message.closest('[role="alert"]')).toBeInTheDocument();
  });

  it("não mostra ações de admin nem o status para quem não é ADMIN", async () => {
    mockedUseAuth.mockReturnValue({ user: { role: "USER" }, isLoading: false });
    renderWithIntl(<ProductsList />);

    await screen.findByText("Fone Bluetooth");
    expect(screen.queryByRole("button", { name: "Novo produto" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir" })).not.toBeInTheDocument();
    expect(screen.queryByText("Pendente")).not.toBeInTheDocument();
  });

  it("pede login e não chama a API sem usuário", () => {
    mockedUseAuth.mockReturnValue({ user: null, isLoading: false });
    renderWithIntl(<ProductsList />);

    expect(screen.getByText("Você precisa estar logado para ver os produtos.")).toBeInTheDocument();
    expect(mockedApi.get).not.toHaveBeenCalled();
  });

  it("não mostra a lista enquanto a autenticação carrega", () => {
    mockedUseAuth.mockReturnValue({ user: null, isLoading: true });
    renderWithIntl(<ProductsList />);

    expect(screen.queryByText(/Catálogo de produtos/)).not.toBeInTheDocument();
    expect(screen.queryByText(/precisa estar logado/)).not.toBeInTheDocument();
    expect(mockedApi.get).not.toHaveBeenCalled();
  });

  it("busca só 400 ms depois da última tecla, com search e page 1", async () => {
    jest.useFakeTimers();
    renderWithIntl(<ProductsList />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    const before = productCalls().length;

    const input = screen.getByRole("textbox", { name: "Buscar produtos" });
    fireEvent.change(input, { target: { value: "fo" } });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    fireEvent.change(input, { target: { value: "fone" } });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(399);
    });
    expect(productCalls()).toHaveLength(before);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(productCalls()).toHaveLength(before + 1);
    expect(productCalls().at(-1)).toEqual({
      page: 1,
      limit: 10,
      category: undefined,
      search: "fone",
    });
  });

  it("descarta a resposta antiga quando uma busca mais nova já respondeu e aborta a anterior", async () => {
    jest.useFakeTimers();
    const listOf = (name: string): { data: unknown } => ({
      data: {
        products: [makeProduct({ id: name, name })],
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      },
    });
    let resolveStale!: (value: unknown) => void;
    const signals: AbortSignal[] = [];
    let listCalls = 0;
    mockedApi.get.mockImplementation((url: string, config?: { signal?: AbortSignal }) => {
      if (url === "/categories") {
        return Promise.resolve({ data: CATEGORIES });
      }
      if (url === "/products/stats") {
        return Promise.resolve({ data: STATS });
      }
      listCalls += 1;
      if (config?.signal) {
        signals.push(config.signal);
      }
      if (listCalls === 2) {
        // A busca "fo" fica pendente até o fim do teste (rede lenta).
        return new Promise((resolve) => {
          resolveStale = resolve;
        });
      }
      return Promise.resolve(listOf(listCalls === 1 ? "Inicial" : "Novo"));
    });

    renderWithIntl(<ProductsList />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    const input = screen.getByRole("textbox", { name: "Buscar produtos" });

    fireEvent.change(input, { target: { value: "fo" } });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    fireEvent.change(input, { target: { value: "fone" } });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    expect(screen.getByText("Novo")).toBeInTheDocument();
    expect(signals[1].aborted).toBe(true);

    await act(async () => {
      resolveStale(listOf("Velho"));
      await Promise.resolve();
    });
    expect(screen.queryByText("Velho")).not.toBeInTheDocument();
    expect(screen.getByText("Novo")).toBeInTheDocument();
  });

  it("envia a categoria escolhida como query param, na página 1", async () => {
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Filtrar por categoria" }), {
      key: "Enter",
    });
    fireEvent.keyDown(await screen.findByRole("option", { name: "Casa" }), { key: "Enter" });

    await waitFor(() =>
      expect(productCalls().at(-1)).toEqual({
        page: 1,
        limit: 10,
        category: "c2",
        search: undefined,
      })
    );
  });

  it("pagina com Próxima e Anterior e volta à página 1 ao buscar", async () => {
    mockGets([makeProduct()], 3);
    renderWithIntl(<ProductsList />);

    expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    await waitFor(() => expect(productCalls().at(-1)).toMatchObject({ page: 2 }));

    jest.useFakeTimers();
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar produtos" }), {
      target: { value: "x" },
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    expect(productCalls().at(-1)).toMatchObject({ page: 1, search: "x" });
  });

  it("não mostra paginação com uma única página", async () => {
    renderWithIntl(<ProductsList />);

    await screen.findByText("Fone Bluetooth");
    expect(screen.queryByRole("button", { name: "Próxima" })).not.toBeInTheDocument();
  });

  it("exclui com confirmação: DELETE /products/:id e recarrega a lista", async () => {
    mockedApi.delete.mockResolvedValue({});
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");
    const before = productCalls().length;

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir produto" });
    expect(dialog).toHaveAccessibleDescription(
      'Excluir "Fone Bluetooth"? Essa ação não pode ser desfeita.'
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(productCalls()).toHaveLength(before + 1));
    expect(mockedApi.delete).toHaveBeenCalledWith("/products/p1");
  });

  it("não chama nada quando a confirmação da exclusão é cancelada", async () => {
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");
    const before = productCalls().length;

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancelar" })
    );

    expect(mockedApi.delete).not.toHaveBeenCalled();
    expect(productCalls()).toHaveLength(before);
  });

  it("mostra o erro quando a exclusão falha", async () => {
    mockedApi.delete.mockRejectedValue(new Error("falhou"));
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Excluir" })
    );

    expect(await screen.findByText("Erro ao excluir o produto")).toBeInTheDocument();
  });

  it("aprova com PATCH /products/:id/approve e recarrega a lista", async () => {
    mockedApi.patch.mockResolvedValue({});
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");
    const before = productCalls().length;

    fireEvent.keyDown(screen.getByRole("button", { name: "Status" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Aprovar" }));

    await waitFor(() => expect(mockedApi.patch).toHaveBeenCalledWith("/products/p1/approve"));
    await waitFor(() => expect(productCalls()).toHaveLength(before + 1));
  });

  it("oferece só as ações diferentes do status atual", async () => {
    mockGets([makeProduct({ status: "APPROVED" })]);
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");

    fireEvent.keyDown(screen.getByRole("button", { name: "Status" }), { key: "Enter" });

    expect(await screen.findByRole("menuitem", { name: "Rejeitar" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Arquivar" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Aprovar" })).not.toBeInTheDocument();
  });

  it("abre o formulário para criar e para editar", async () => {
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");

    fireEvent.click(screen.getByRole("button", { name: "Novo produto" }));
    expect(await screen.findByText("form-open:novo")).toBeInTheDocument();
  });

  it("abre o formulário de edição com o produto escolhido", async () => {
    renderWithIntl(<ProductsList />);
    await screen.findByText("Fone Bluetooth");

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(await screen.findByText("form-open:Fone Bluetooth")).toBeInTheDocument();
  });
});
