import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";

import { useAuth } from "@/components/auth/auth-provider";
import {
  listMarketplaceProviders,
  listMarketplaceTags,
  saveMarketplaceTag,
  testMarketplaceTag,
  type MarketplaceProvider,
  type MarketplaceTagSummary,
} from "@/lib/api";
import { intlMock as mockIntl } from "@/test-utils/intl-mock";

import { AffiliationsPage } from "./affiliations-page";

jest.mock("@/lib/api", () => ({
  listMarketplaceProviders: jest.fn(),
  listMarketplaceTags: jest.fn(),
  saveMarketplaceTag: jest.fn(),
  testMarketplaceTag: jest.fn(),
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("next-intl", () => mockIntl);

global.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const AMAZON: MarketplaceProvider = {
  marketplace: "AMAZON",
  availability: "available",
  requiredFieldCount: 1,
  fields: [
    {
      key: "tag",
      label: "ID de afiliado",
      required: true,
      secret: false,
      maxLength: 100,
      pattern: "^[A-Za-z0-9._-]+$",
      helpUrl: null,
    },
  ],
};
const MAGALU: MarketplaceProvider = {
  marketplace: "MAGAZINE_LUIZA",
  availability: "available",
  requiredFieldCount: 3,
  fields: [
    {
      key: "apiToken",
      label: "Token da API Awin",
      required: true,
      secret: true,
      maxLength: 128,
      pattern: "^[A-Za-z0-9-]+$",
      helpUrl: "https://ui.awin.com/awin-api",
    },
    {
      key: "publisherId",
      label: "ID do publisher",
      required: true,
      secret: false,
      maxLength: 12,
      pattern: "^\\d+$",
      helpUrl: null,
    },
    {
      key: "advertiserId",
      label: "ID do anunciante",
      required: true,
      secret: false,
      maxLength: 12,
      pattern: "^\\d+$",
      helpUrl: null,
    },
  ],
};
const TIKTOK: MarketplaceProvider = {
  marketplace: "TIKTOK_SHOP",
  availability: "coming_soon",
  requiredFieldCount: 0,
  fields: [],
};

function tag(marketplace: string, status: MarketplaceTagSummary["status"]): MarketplaceTagSummary {
  return {
    id: `t-${marketplace}`,
    marketplace,
    updatedAt: "2026-01-01",
    status,
    lastCheckedAt: null,
    lastError: null,
  };
}

function httpError(status: number, message?: string) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status,
    data: { message },
  } as AxiosResponse);
}

function card(name: string): HTMLElement {
  return screen.getByRole("heading", { name }).closest("li") as HTMLElement;
}

async function renderPage(tags: MarketplaceTagSummary[] = []) {
  (listMarketplaceProviders as jest.Mock).mockResolvedValue([AMAZON, MAGALU, TIKTOK]);
  (listMarketplaceTags as jest.Mock).mockResolvedValue(tags);
  render(<AffiliationsPage />);
  await screen.findByRole("heading", { name: "Amazon" });
}

describe("AffiliationsPage", () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: "u1" }, isLoading: false });
  });
  afterEach(() => jest.resetAllMocks());

  it("lista um cartão por provedor com a quantidade de campos obrigatórios", async () => {
    await renderPage();

    expect(within(card("Amazon")).getByText("1 campo obrigatório")).toBeInTheDocument();
    expect(within(card("Magazine Luiza")).getByText("3 campos obrigatórios")).toBeInTheDocument();
    expect(within(card("Amazon")).getByText("Não configurada")).toBeInTheDocument();
    expect(within(card("Amazon")).getByRole("button", { name: /Configurar/ })).toBeInTheDocument();
  });

  it("loja em breve fica sem botão Configurar e com explicação", async () => {
    await renderPage();

    const tiktok = card("TikTok Shop");
    expect(within(tiktok).getByText("Em breve")).toBeInTheDocument();
    expect(within(tiktok).getByText(/ainda não tem integração oficial/)).toBeInTheDocument();
    expect(within(tiktok).queryByRole("button")).toBeNull();
  });

  it("mostra Conectada só quando o servidor devolve CONNECTED", async () => {
    await renderPage([tag("AMAZON", "PENDING"), tag("MAGAZINE_LUIZA", "CONNECTED")]);

    expect(within(card("Amazon")).queryByText("Conectada")).toBeNull();
    expect(within(card("Amazon")).getByText("Pendente")).toBeInTheDocument();
    expect(within(card("Magazine Luiza")).getByText("Conectada")).toBeInTheDocument();
  });

  it("teste com verified:false vira Não verificável, nunca Conectada", async () => {
    (testMarketplaceTag as jest.Mock).mockResolvedValue({
      marketplace: "AMAZON",
      status: "PENDING",
      verified: false,
      message: "sem API",
    });
    await renderPage([tag("AMAZON", "PENDING")]);

    fireEvent.click(within(card("Amazon")).getByRole("button", { name: /Testar conexão/ }));

    await waitFor(() =>
      expect(within(card("Amazon")).getByText("Não verificável")).toBeInTheDocument()
    );
    expect(within(card("Amazon")).queryByText("Conectada")).toBeNull();
    expect(within(card("Amazon")).queryByText("Conexão verificada.")).toBeNull();
  });

  it("teste com limite excedido (429) mostra mensagem clara", async () => {
    (testMarketplaceTag as jest.Mock).mockRejectedValue(httpError(429, "ThrottlerException"));
    await renderPage([tag("AMAZON", "PENDING")]);

    fireEvent.click(within(card("Amazon")).getByRole("button", { name: /Testar conexão/ }));

    expect(await screen.findByText(/Muitos testes em pouco tempo/)).toBeInTheDocument();
  });

  it("falha ao carregar mostra erro com tentar novamente", async () => {
    (listMarketplaceProviders as jest.Mock).mockRejectedValue(new Error("rede"));
    (listMarketplaceTags as jest.Mock).mockResolvedValue([]);
    render(<AffiliationsPage />);

    expect(await screen.findByText(/Não foi possível carregar as lojas/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
  });

  it("sem lojas mostra o estado vazio", async () => {
    (listMarketplaceProviders as jest.Mock).mockResolvedValue([]);
    (listMarketplaceTags as jest.Mock).mockResolvedValue([]);
    render(<AffiliationsPage />);

    expect(await screen.findByText(/Nenhuma loja disponível no momento\./)).toBeInTheDocument();
  });

  describe("formulário", () => {
    async function open(name: string, tags: MarketplaceTagSummary[] = []) {
      await renderPage(tags);
      fireEvent.click(within(card(name)).getByRole("button", { name: /Configurar|Editar/ }));
      return screen.findByRole("dialog");
    }

    it("valida o formato pelo pattern antes de enviar", async () => {
      const dialog = await open("Amazon");
      const input = within(dialog).getByLabelText("ID de afiliado");

      fireEvent.change(input, { target: { value: "id com espaço!" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

      expect(await within(dialog).findByText(/Formato inválido/)).toBeInTheDocument();
      expect(saveMarketplaceTag).not.toHaveBeenCalled();
    });

    it("exige campo obrigatório e limita pelo maxLength", async () => {
      const dialog = await open("Magazine Luiza");

      fireEvent.change(within(dialog).getByLabelText("ID do publisher"), {
        target: { value: "1234567890123" },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

      expect(await within(dialog).findByText("Use no máximo 12 caracteres.")).toBeInTheDocument();
      expect(within(dialog).getAllByText("Campo obrigatório.")).toHaveLength(2);
      expect(saveMarketplaceTag).not.toHaveBeenCalled();
    });

    it("campo secreto é password, sem autocompletar e nunca vem preenchido", async () => {
      const dialog = await open("Magazine Luiza", [tag("MAGAZINE_LUIZA", "CONNECTED")]);
      const secret = within(dialog).getByLabelText("Token da API Awin");

      expect(secret).toHaveAttribute("type", "password");
      expect(secret).toHaveAttribute("autocomplete", "off");
      expect(secret).toHaveValue("");
      expect(secret).toHaveAttribute("placeholder", "Configurado (oculto)");
      expect(within(dialog).getByLabelText("ID do publisher")).toHaveAttribute("type", "text");
    });

    it("link de ajuda só aparece quando há helpUrl e abre com noopener", async () => {
      const dialog = await open("Magazine Luiza");

      const links = within(dialog).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute("href", "https://ui.awin.com/awin-api");
      expect(links[0]).toHaveAttribute("rel", expect.stringContaining("noopener"));
    });

    it("loja simples envia o ID em texto puro e, salvo, dispara o teste", async () => {
      (saveMarketplaceTag as jest.Mock).mockResolvedValue(undefined);
      (testMarketplaceTag as jest.Mock).mockResolvedValue({
        marketplace: "AMAZON",
        status: "PENDING",
        verified: false,
        message: null,
      });
      const dialog = await open("Amazon");
      (listMarketplaceTags as jest.Mock).mockResolvedValue([tag("AMAZON", "PENDING")]);

      fireEvent.change(within(dialog).getByLabelText("ID de afiliado"), {
        target: { value: " meu-id-20 " },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

      await waitFor(() => expect(saveMarketplaceTag).toHaveBeenCalledWith("AMAZON", "meu-id-20"));
      await waitFor(() => expect(testMarketplaceTag).toHaveBeenCalledWith("AMAZON"));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(within(card("Amazon")).getByText("Não verificável")).toBeInTheDocument();
    });

    it("loja de vários campos envia um JSON com todos eles", async () => {
      (saveMarketplaceTag as jest.Mock).mockResolvedValue(undefined);
      (testMarketplaceTag as jest.Mock).mockResolvedValue({
        marketplace: "MAGAZINE_LUIZA",
        status: "CONNECTED",
        verified: true,
        message: null,
      });
      const dialog = await open("Magazine Luiza");
      (listMarketplaceTags as jest.Mock).mockResolvedValue([tag("MAGAZINE_LUIZA", "CONNECTED")]);

      fireEvent.change(within(dialog).getByLabelText("Token da API Awin"), {
        target: { value: "abc-123" },
      });
      fireEvent.change(within(dialog).getByLabelText("ID do publisher"), {
        target: { value: "111" },
      });
      fireEvent.change(within(dialog).getByLabelText("ID do anunciante"), {
        target: { value: "222" },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

      await waitFor(() => expect(saveMarketplaceTag).toHaveBeenCalled());
      const [marketplace, credential] = (saveMarketplaceTag as jest.Mock).mock.calls[0] as [
        string,
        string,
      ];
      expect(marketplace).toBe("MAGAZINE_LUIZA");
      expect(JSON.parse(credential)).toEqual({
        apiToken: "abc-123",
        publisherId: "111",
        advertiserId: "222",
      });
      await waitFor(() =>
        expect(within(card("Magazine Luiza")).getByText("Conectada")).toBeInTheDocument()
      );
    });

    it("400 do servidor 'Campo inválido: <chave>' marca o campo certo", async () => {
      (saveMarketplaceTag as jest.Mock).mockRejectedValue(
        httpError(400, "Campo inválido: publisherId")
      );
      const dialog = await open("Magazine Luiza");

      fireEvent.change(within(dialog).getByLabelText("Token da API Awin"), {
        target: { value: "abc-123" },
      });
      fireEvent.change(within(dialog).getByLabelText("ID do publisher"), {
        target: { value: "111" },
      });
      fireEvent.change(within(dialog).getByLabelText("ID do anunciante"), {
        target: { value: "222" },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

      expect(
        await within(dialog).findByText("Campo inválido: ID do publisher.")
      ).toBeInTheDocument();
      expect(within(dialog).getByLabelText("ID do publisher")).toHaveAttribute(
        "aria-invalid",
        "true"
      );
      expect(within(dialog).getByLabelText("ID do anunciante")).toHaveAttribute(
        "aria-invalid",
        "false"
      );
      expect(testMarketplaceTag).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("429 no teste automático mantém o salvo e explica o limite", async () => {
      (saveMarketplaceTag as jest.Mock).mockResolvedValue(undefined);
      (testMarketplaceTag as jest.Mock).mockRejectedValue(httpError(429, "Too Many Requests"));
      const dialog = await open("Amazon");

      fireEvent.change(within(dialog).getByLabelText("ID de afiliado"), {
        target: { value: "meu-id-20" },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(within(card("Amazon")).getByText("Dados salvos.")).toBeInTheDocument();
    });
  });
});
