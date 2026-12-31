import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { zapiApi } from "@/components/zapi/zapi-api";
import api from "@/lib/api";

import { AffiliateLinkFormDialog } from "./affiliate-link-form-dialog";

jest.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
jest.mock("@/lib/api", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("@/components/zapi/zapi-api", () => ({ zapiApi: { listConnections: jest.fn() } }));

const post = api.post as jest.Mock;

describe("AffiliateLinkFormDialog: mensagem para o grupo", () => {
  beforeAll(() => {
    // O jsdom não tem ResizeObserver, usado pela caixa de seleção.
    global.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  });

  it("leva título, preço e o link da própria loja", async () => {
    (zapiApi.listConnections as jest.Mock).mockResolvedValue([
      { id: "g1", label: "Grupo", isActive: true },
    ]);
    post.mockImplementation((url: string) =>
      Promise.resolve({
        data:
          url === "/marketplace/preview"
            ? { title: "Drone E99", price: 128.84, currency: "BRL" }
            : { id: "l1", shortUrl: "https://s.shopee.com.br/abc" },
      })
    );
    render(
      <AffiliateLinkFormDialog
        open
        onOpenChange={jest.fn()}
        tags={[{ marketplace: "SHOPEE" } as never]}
        products={[]}
        onCreated={jest.fn()}
        onConfigureCredentials={jest.fn()}
      />
    );

    await screen.findByRole("checkbox");
    fireEvent.change(document.querySelector("#productUrl") as HTMLInputElement, {
      target: { value: "https://shopee.com.br/x-i.1.2" },
    });
    fireEvent.submit(document.querySelector("form") as HTMLFormElement);

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        "/automation/posts",
        expect.objectContaining({
          message: "Drone E99\nPor R$\u00a0128,84\nhttps://s.shopee.com.br/abc",
        })
      )
    );
  });
});
