import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { AssistedPostsSection } from "./assisted-posts-section";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

const mocked = api as unknown as { get: jest.Mock; post: jest.Mock };

const post = {
  id: "p1",
  message: "m",
  imageUrl: "https://img/x.png",
  status: "ASSISTED",
  createdAt: "",
  targets: [
    {
      id: "t1",
      status: "ASSISTED",
      sentAt: null,
      errorMessage: null,
      connection: { platform: "WHATSAPP_ASSISTED", label: "Grupo Tech" },
      assisted: { text: "Oferta & mais\nlinha 2", waMeUrl: "https://wa.me/?text=abc" },
    },
  ],
};

function mockLoad(): void {
  mocked.get.mockImplementation((url: string) =>
    Promise.resolve({ data: url === "/automation/posts" ? [{ id: "p1" }] : post })
  );
}

describe("AssistedPostsSection", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockLoad();
  });

  it("mostra o texto da API, o link wa.me da API e o rótulo sem valor cru", async () => {
    renderWithIntl(<AssistedPostsSection />);
    expect(await screen.findByText(/Oferta & mais/)).toBeTruthy();
    expect(screen.getByText(/WhatsApp \(envio assistido\)/)).toBeTruthy();
    expect(screen.queryByText("WHATSAPP_ASSISTED")).toBeNull();
    const link = screen.getByRole("link", { name: "Abrir no WhatsApp" });
    expect(link.getAttribute("href")).toBe("https://wa.me/?text=abc");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("waMeUrl invalida e imageUrl http: sem links, com aviso e Copiar primario", async () => {
    mocked.get.mockImplementation((url: string) =>
      Promise.resolve({
        data:
          url === "/automation/posts"
            ? [{ id: "p1" }]
            : {
                ...post,
                // eslint-disable-next-line sonarjs/no-clear-text-protocols -- fixture negativo: http deve ser recusado
                imageUrl: "http://img/x.png",
                targets: [
                  { ...post.targets[0], assisted: { text: "t", waMeUrl: "javascript:alert(1)" } },
                ],
              },
      })
    );
    renderWithIntl(<AssistedPostsSection />);
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByText("Baixar imagem")).toBeNull();
    expect(screen.getByRole("button", { name: "Copiar" }).className).not.toMatch(/border-input/);
  });

  it("confirma uma vez só com clique duplo", async () => {
    mocked.post.mockResolvedValue({ data: {} });
    renderWithIntl(<AssistedPostsSection />);
    const button = await screen.findByRole("button", { name: "Já enviei" });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(mocked.post).toHaveBeenCalledTimes(1));
    expect(mocked.post).toHaveBeenCalledWith("/automation/posts/p1/targets/t1/confirm-sent");
  });

  it("mostra mensagem clara no 409", async () => {
    const err = Object.assign(new Error("x"), {
      isAxiosError: true,
      response: { status: 409, data: {} },
    });
    mocked.post.mockRejectedValue(err);
    renderWithIntl(<AssistedPostsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Já enviei" }));
    expect(await screen.findByText("Este envio já foi confirmado.")).toBeTruthy();
  });
});
