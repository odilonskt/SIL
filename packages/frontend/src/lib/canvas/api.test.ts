import api from "@/lib/api";
import createMock from "@/mocks/canvas/api/designs-create/201-created.json";
import deleteMock from "@/mocks/canvas/api/designs-delete/204-deleted.json";
import duplicateMock from "@/mocks/canvas/api/designs-duplicate/201-created.json";
import getMock from "@/mocks/canvas/api/designs-get/200-ok.json";
import listMock from "@/mocks/canvas/api/designs-list/200-ok.json";
import updateMock from "@/mocks/canvas/api/designs-update/200-ok.json";

import {
  CanvasInvalidResponseError,
  createCanvasDesign,
  deleteCanvasDesign,
  duplicateCanvasDesign,
  getCanvasDesign,
  listCanvasDesigns,
  updateCanvasDesign,
} from "./api";
import { canvasDocumentSchema } from "./document";

/** Id da arte usado nos mocks do back (está no caminho do pedido de exemplo). */
const DESIGN_ID = "00000000-0000-4000-8000-000000000010";

/** Corpo de pedido de exemplo, com o documento tipado pelo esquema. */
function inputFrom(body: { name: string; document: unknown }): {
  name: string;
  document: ReturnType<typeof canvasDocumentSchema.parse>;
} {
  return { name: body.name, document: canvasDocumentSchema.parse(body.document) };
}

describe("cliente da API de artes do canvas", () => {
  afterEach(() => jest.restoreAllMocks());

  it("os pedidos de exemplo usam o id esperado", () => {
    expect(getMock.request.path).toBe(`/canvas/designs/${DESIGN_ID}`);
  });

  it("listCanvasDesigns chama GET /canvas/designs com filtro e página", async () => {
    const get = jest.spyOn(api, "get").mockResolvedValue({ data: listMock.body });
    const params = { format: "feed" as const, page: 1, pageSize: 20 };

    await expect(listCanvasDesigns(params)).resolves.toEqual(listMock.body);

    const [url, config] = get.mock.calls[0];
    const query = Object.fromEntries(new URLSearchParams(listMock.request.path.split("?")[1]));
    expect(listMock.request.method).toBe("GET");
    expect(url).toBe("/canvas/designs");
    expect(config).toEqual({ params });
    expect(query).toEqual({ format: "feed", page: "1", pageSize: "20" });
  });

  it("listCanvasDesigns sem filtro não manda parâmetros", async () => {
    const get = jest.spyOn(api, "get").mockResolvedValue({ data: listMock.body });
    await listCanvasDesigns();
    expect(get).toHaveBeenCalledWith("/canvas/designs", { params: {} });
  });

  it("getCanvasDesign chama GET /canvas/designs/:id e devolve a arte", async () => {
    const get = jest.spyOn(api, "get").mockResolvedValue({ data: getMock.body });

    const design = await getCanvasDesign(DESIGN_ID);

    expect(get).toHaveBeenCalledWith(getMock.request.path);
    expect(design.id).toBe(getMock.body.id);
    expect(design.document.format).toBe("feed");
  });

  it("createCanvasDesign chama POST /canvas/designs com nome e documento", async () => {
    const post = jest.spyOn(api, "post").mockResolvedValue({ data: createMock.body });
    const input = inputFrom(createMock.request.body);

    await expect(createCanvasDesign(input)).resolves.toMatchObject({ id: createMock.body.id });
    expect(createMock.request.method).toBe("POST");
    expect(post).toHaveBeenCalledWith(createMock.request.path, input);
  });

  it("updateCanvasDesign chama PATCH /canvas/designs/:id", async () => {
    const patch = jest.spyOn(api, "patch").mockResolvedValue({ data: updateMock.body });
    const input = inputFrom(updateMock.request.body);

    await expect(updateCanvasDesign(DESIGN_ID, input)).resolves.toMatchObject({
      id: updateMock.body.id,
    });
    expect(updateMock.request.method).toBe("PATCH");
    expect(patch).toHaveBeenCalledWith(updateMock.request.path, input);
  });

  it("updateCanvasDesign aceita mandar só o documento (autosave)", async () => {
    const patch = jest.spyOn(api, "patch").mockResolvedValue({ data: updateMock.body });
    const { document } = inputFrom(updateMock.request.body);

    await updateCanvasDesign(DESIGN_ID, { document });
    expect(patch).toHaveBeenCalledWith(`/canvas/designs/${DESIGN_ID}`, { document });
  });

  it("duplicateCanvasDesign chama POST /canvas/designs/:id/duplicate", async () => {
    const post = jest.spyOn(api, "post").mockResolvedValue({ data: duplicateMock.body });

    await expect(duplicateCanvasDesign(DESIGN_ID)).resolves.toMatchObject({
      id: duplicateMock.body.id,
    });
    expect(duplicateMock.request.method).toBe("POST");
    expect(post).toHaveBeenCalledWith(duplicateMock.request.path);
  });

  it("deleteCanvasDesign chama DELETE /canvas/designs/:id e não devolve nada", async () => {
    const del = jest.spyOn(api, "delete").mockResolvedValue({ data: deleteMock.body });

    await expect(deleteCanvasDesign(DESIGN_ID)).resolves.toBeUndefined();
    expect(deleteMock.request.method).toBe("DELETE");
    expect(del).toHaveBeenCalledWith(deleteMock.request.path);
  });

  it("id com caracteres de rota é codificado e não muda a rota chamada", async () => {
    const get = jest.spyOn(api, "get").mockResolvedValue({ data: getMock.body });
    await getCanvasDesign("../users/me");
    expect(get).toHaveBeenCalledWith("/canvas/designs/..%2Fusers%2Fme");
  });

  it("recusa arte com documento fora do contrato", async () => {
    const quebrado = { ...getMock.body, document: { ...getMock.body.document, format: "banner" } };
    jest.spyOn(api, "get").mockResolvedValue({ data: quebrado });

    await expect(getCanvasDesign(DESIGN_ID)).rejects.toBeInstanceOf(CanvasInvalidResponseError);
  });

  it("deixa o erro da API subir como veio", async () => {
    const erro = new Error("falha da API");
    jest.spyOn(api, "post").mockRejectedValue(erro);

    await expect(duplicateCanvasDesign(DESIGN_ID)).rejects.toBe(erro);
  });
});
