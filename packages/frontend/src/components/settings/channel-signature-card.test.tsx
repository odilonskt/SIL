import { fireEvent, screen, waitFor } from "@testing-library/react";

import { renderWithIntl } from "@/test-utils/intl";

import { ChannelSignatureCard } from "./channel-signature-card";

const mockGet = jest.fn<Promise<unknown>, [string]>();
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>();
const mockPut = jest.fn<Promise<unknown>, [string, unknown]>();

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string) => mockGet(url),
    post: (url: string, body: unknown) => mockPost(url, body),
    put: (url: string, body: unknown) => mockPut(url, body),
  },
}));

const typeInto = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

const telegramSignature = {
  id: "sig-1",
  connectionId: null,
  platform: "TELEGRAM",
  body: "Ofertas todo dia",
  brandName: "Loja da Ana",
  brandLink: "https://t.me/loja_da_ana",
};

describe("ChannelSignatureCard", () => {
  afterEach(() => jest.resetAllMocks());

  it("mostra campos rotulados e prévia com a marca já salva do canal", async () => {
    mockGet.mockResolvedValue({ data: [telegramSignature] });
    renderWithIntl(<ChannelSignatureCard />);

    expect(await screen.findByLabelText(/Nome da marca/)).toHaveValue("Loja da Ana");
    expect(screen.getByLabelText(/Link da marca/)).toHaveValue("https://t.me/loja_da_ana");
    expect(screen.getByLabelText("Rodapé")).toHaveValue("Ofertas todo dia");
    const preview = screen.getByTestId("signature-preview");
    expect(preview).toHaveTextContent("Loja da Ana");
    expect(preview).toHaveTextContent("https://t.me/loja_da_ana");
    expect(preview).toHaveTextContent("Ofertas todo dia");
  });

  it("falha ao carregar mostra erro com botão de tentar de novo", async () => {
    mockGet.mockRejectedValue(new Error("Network Error"));
    renderWithIntl(<ChannelSignatureCard />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a marca deste canal."
    );
    mockGet.mockResolvedValue({ data: [] });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByLabelText("Rodapé")).toBeInTheDocument();
  });

  it("sem marca salva mostra a prévia vazia e cria com POST", async () => {
    mockGet.mockResolvedValue({ data: [] });
    mockPost.mockResolvedValue({ data: { ...telegramSignature, id: "novo" } });
    renderWithIntl(<ChannelSignatureCard />);

    expect(await screen.findByText("Preencha o rodapé para ver a prévia.")).toBeInTheDocument();
    typeInto(screen.getByLabelText("Rodapé"), "Oi");
    fireEvent.click(screen.getByRole("button", { name: "Salvar marca" }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith("/channel-signatures", {
        platform: "TELEGRAM",
        body: "Oi",
      })
    );
    expect(await screen.findByText("Marca salva.")).toBeInTheDocument();
  });

  it("atualiza com PUT e manda null para limpar o nome e o link", async () => {
    mockGet.mockResolvedValue({ data: [telegramSignature] });
    mockPut.mockResolvedValue({ data: telegramSignature });
    renderWithIntl(<ChannelSignatureCard />);

    typeInto(await screen.findByLabelText(/Nome da marca/), "");
    typeInto(screen.getByLabelText(/Link da marca/), "");
    fireEvent.click(screen.getByRole("button", { name: "Salvar marca" }));

    await waitFor(() =>
      expect(mockPut).toHaveBeenCalledWith("/channel-signatures/sig-1", {
        body: "Ofertas todo dia",
        brandName: null,
        brandLink: null,
      })
    );
  });

  it("não envia com dado inválido e anuncia o erro no campo", async () => {
    mockGet.mockResolvedValue({ data: [] });
    renderWithIntl(<ChannelSignatureCard />);

    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- caso negativo: http deve ser recusado
    typeInto(await screen.findByLabelText(/Link da marca/), "http://t.me/x");
    typeInto(screen.getByLabelText("Rodapé"), "Oi");
    fireEvent.click(screen.getByRole("button", { name: "Salvar marca" }));

    const link = screen.getByLabelText(/Link da marca/);
    expect(link).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/link https:\/\/ válido/)).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("erro do servidor no salvar aparece em alerta", async () => {
    mockGet.mockResolvedValue({ data: [] });
    mockPost.mockRejectedValue(new Error("Network Error"));
    renderWithIntl(<ChannelSignatureCard />);

    typeInto(await screen.findByLabelText("Rodapé"), "Oi");
    fireEvent.click(screen.getByRole("button", { name: "Salvar marca" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível salvar a marca.");
  });
});
