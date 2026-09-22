import { downloadCsv } from "./csv";

describe("downloadCsv", () => {
  // jsdom não implementa URL.createObjectURL/revokeObjectURL, então não dá
  // pra usar jest.spyOn (exige que a propriedade já exista) — atribui as
  // funções diretamente e restaura o valor original (undefined) depois. E o
  // Blob do jsdom não implementa .text() de forma confiável, então captura
  // o conteúdo direto dos argumentos passados pro construtor do Blob.
  let createObjectURLMock: jest.Mock;
  let revokeObjectURLMock: jest.Mock;
  let clickSpy: jest.SpyInstance;
  let blobSpy: jest.SpyInstance;
  let capturedCsvText: string | undefined;

  beforeEach(() => {
    capturedCsvText = undefined;
    blobSpy = jest.spyOn(global, "Blob").mockImplementation((parts?: BlobPart[]) => {
      const firstPart = parts?.[0];
      capturedCsvText = typeof firstPart === "string" ? firstPart : "";
      return {} as Blob;
    });
    createObjectURLMock = jest.fn().mockReturnValue("blob:mock-url");
    revokeObjectURLMock = jest.fn();
    URL.createObjectURL = createObjectURLMock;
    URL.revokeObjectURL = revokeObjectURLMock;
    clickSpy = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  afterEach(() => {
    blobSpy.mockRestore();
    // @ts-expect-error - jsdom não declara esses métodos em URL por padrão.
    delete URL.createObjectURL;
    // @ts-expect-error - idem.
    delete URL.revokeObjectURL;
    clickSpy.mockRestore();
  });

  it("gera um CSV com cabeçalho e linhas na ordem das colunas informadas", () => {
    downloadCsv(
      "relatorio.csv",
      [
        { key: "name", label: "Nome" },
        { key: "clicks", label: "Cliques" },
      ],
      [
        { name: "Produto A", clicks: 10 },
        { name: "Produto B", clicks: 5 },
      ]
    );

    expect(capturedCsvText).toBe("Nome,Cliques\nProduto A,10\nProduto B,5");
  });

  it("coloca entre aspas e escapa aspas internas em valores com vírgula, aspas ou quebra de linha (RFC 4180)", () => {
    downloadCsv(
      "relatorio.csv",
      [{ key: "comment", label: "Comentário" }],
      [{ comment: 'Ótimo, "recomendo"' }]
    );

    expect(capturedCsvText).toBe('Comentário\n"Ótimo, ""recomendo"""');
  });

  it("trata null/undefined como célula vazia em vez de escrever a string 'null'", () => {
    downloadCsv(
      "relatorio.csv",
      [{ key: "value", label: "Valor" }],
      [{ value: null }, { value: undefined }]
    );

    expect(capturedCsvText).toBe("Valor\n\n");
  });

  it("aciona o download com o nome de arquivo informado e libera a URL do blob depois", () => {
    let downloadedFilename: string | undefined;
    clickSpy.mockImplementation(function (this: HTMLAnchorElement) {
      downloadedFilename = this.download;
    });

    downloadCsv("meu-relatorio.csv", [{ key: "x", label: "X" }], [{ x: 1 }]);

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(downloadedFilename).toBe("meu-relatorio.csv");
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:mock-url");
  });
});
