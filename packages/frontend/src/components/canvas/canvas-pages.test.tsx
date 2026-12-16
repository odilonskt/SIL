import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useAuth } from "@/components/auth/auth-provider";
import * as canvasApi from "@/lib/canvas/api";
import { blankCanvasDocument } from "@/lib/canvas/blank";
import * as media from "@/lib/canvas/media";
import { intlMock as mockIntl } from "@/test-utils/intl-mock";

import { CanvasEditorPage } from "./canvas-editor-page";
import { CanvasListPage } from "./canvas-list-page";

jest.mock("@/lib/canvas/api");
jest.mock("@/lib/canvas/media", () => ({
  safeExportUrl: jest.requireActual<typeof media>("@/lib/canvas/media").safeExportUrl,
  uploadCanvasImage: jest.fn(),
  createCanvasExport: jest.fn(),
  getCanvasExport: jest.fn(),
}));
jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("next-intl", () => mockIntl);
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const api = jest.mocked(canvasApi);
const SUMMARY = {
  id: "d1",
  name: "Promo",
  format: "feed" as const,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
};

/** Erro no formato do axios que `getCanvasErrorKind` lê. */
const apiError = (status: number, code?: string) =>
  Object.assign(new Error(String(status)), {
    isAxiosError: true,
    response: { status, data: code ? { code } : {} },
  });

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useAuth).mockReturnValue({ user: { id: "u" }, isLoading: false } as never);
});

describe("CanvasListPage", () => {
  it("mostra o estado vazio com a ação de criar", async () => {
    api.listCanvasDesigns.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
    render(<CanvasListPage />);
    expect(await screen.findByText(/ainda não tem artes/)).toBeInTheDocument();
  });

  it("cria uma arte e abre o editor", async () => {
    api.listCanvasDesigns.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
    api.createCanvasDesign.mockResolvedValue({
      ...SUMMARY,
      id: "novo",
      document: blankCanvasDocument("feed"),
    });
    render(<CanvasListPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Stories/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/canvas/novo"));
    expect(api.createCanvasDesign.mock.calls[0][0].document.format).toBe("stories");
  });

  it("avisa o limite do plano com caminho para os planos", async () => {
    api.listCanvasDesigns.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
    api.createCanvasDesign.mockRejectedValue(apiError(403, "CANVAS_PLAN_LIMIT"));
    render(<CanvasListPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Feed/ }));
    expect(await screen.findByText(/limite de artes do seu plano/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/precos");
  });

  it("avisa o 429 em português", async () => {
    api.listCanvasDesigns.mockResolvedValue({ items: [SUMMARY], total: 1, page: 1, pageSize: 50 });
    api.duplicateCanvasDesign.mockRejectedValue(apiError(429));
    render(<CanvasListPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Duplicar Promo" }));
    expect(await screen.findByText(/Muitas ações seguidas/)).toBeInTheDocument();
  });

  it("só exclui depois de confirmar", async () => {
    api.listCanvasDesigns.mockResolvedValue({ items: [SUMMARY], total: 1, page: 1, pageSize: 50 });
    api.deleteCanvasDesign.mockResolvedValue();
    render(<CanvasListPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Excluir Promo" }));
    expect(api.deleteCanvasDesign).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(api.deleteCanvasDesign).toHaveBeenCalledWith("d1"));
  });

  it("mostra a falha da exclusão dentro do diálogo aberto", async () => {
    api.listCanvasDesigns.mockResolvedValue({ items: [SUMMARY], total: 1, page: 1, pageSize: 50 });
    api.deleteCanvasDesign.mockRejectedValue(apiError(429));
    render(<CanvasListPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Excluir Promo" }));
    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Muitas ações seguidas/)).toBeInTheDocument();
  });

  it("mostra erro de carga com nova tentativa", async () => {
    api.listCanvasDesigns.mockRejectedValue(apiError(500));
    render(<CanvasListPage />);
    expect(await screen.findByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
  });
});

describe("CanvasEditorPage", () => {
  const design = { ...SUMMARY, document: blankCanvasDocument("feed") };

  it("edita o texto e salva o documento", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    api.updateCanvasDesign.mockResolvedValue(design);
    render(<CanvasEditorPage designId="d1" />);
    const text = await screen.findByLabelText("Texto");
    fireEvent.change(text, { target: { value: "Oferta" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateCanvasDesign).toHaveBeenCalled());
    const [id, body] = api.updateCanvasDesign.mock.calls[0];
    expect(id).toBe("d1");
    expect(body.document?.layers[0]).toMatchObject({ text: "Oferta" });
    expect(await screen.findByText("Arte salva.")).toBeInTheDocument();
  });

  it("não envia documento com texto vazio e explica o motivo", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    render(<CanvasEditorPage designId="d1" />);
    fireEvent.change(await screen.findByLabelText("Texto"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText(/textos não podem ficar vazios/)).toBeInTheDocument();
    expect(api.updateCanvasDesign).not.toHaveBeenCalled();
  });

  it("mostra arte inexistente", async () => {
    api.getCanvasDesign.mockRejectedValue(apiError(404));
    render(<CanvasEditorPage designId="x" />);
    expect(await screen.findByText(/não existe ou não é sua/)).toBeInTheDocument();
  });

  it("só libera o envio de imagem depois da declaração de direitos", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    render(<CanvasEditorPage designId="d1" />);
    const upload = await screen.findByLabelText(/Adicionar imagem/);
    expect(upload).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/direito de usar/));
    expect(upload).toBeEnabled();
  });

  it("deixa apagar e digitar um número, e limita ao sair do campo", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    render(<CanvasEditorPage designId="d1" />);
    const width = await screen.findByLabelText("Largura");
    expect(width).toHaveAttribute("aria-describedby");
    fireEvent.change(width, { target: { value: "" } });
    expect(width).toHaveValue(null);
    fireEvent.change(width, { target: { value: "9999" } });
    fireEvent.blur(width);
    expect(width).toHaveValue(3840);
  });

  it("não perde o foco no Salvar sem mudanças e avisa que não há o que salvar", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    render(<CanvasEditorPage designId="d1" />);
    const save = await screen.findByRole("button", { name: "Salvar" });
    expect(save).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(save);
    expect(api.updateCanvasDesign).not.toHaveBeenCalled();
    expect(await screen.findByText("Não há nada para salvar.")).toBeInTheDocument();
  });

  it("move o foco para a camada seguinte ao remover uma camada", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    render(<CanvasEditorPage designId="d1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Remover camada" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Selo de preço/ })).toHaveFocus()
    );
  });

  it("só oferece o download de link https", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    const exportJob = jest.mocked(media.createCanvasExport);
    exportJob.mockResolvedValue({ id: "e1", status: "done", url: "javascript:alert(1)" });
    render(<CanvasEditorPage designId="d1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Exportar PNG" }));
    expect(await screen.findByText(/link de download não é válido/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Baixar imagem" })).not.toBeInTheDocument();

    exportJob.mockResolvedValue({ id: "e2", status: "done", url: "https://cdn.exemplo.com/a.png" });
    fireEvent.click(screen.getByRole("button", { name: "Exportar PNG" }));
    expect(await screen.findByRole("link", { name: "Baixar imagem" })).toHaveAttribute(
      "href",
      "https://cdn.exemplo.com/a.png"
    );
  });

  it("explica exportação expirada", async () => {
    api.getCanvasDesign.mockResolvedValue(design);
    jest.mocked(media.createCanvasExport).mockResolvedValue({ id: "e1", status: "expired" });
    render(<CanvasEditorPage designId="d1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Exportar PNG" }));
    expect(await screen.findByText(/imagem expirou/)).toBeInTheDocument();
  });
});
