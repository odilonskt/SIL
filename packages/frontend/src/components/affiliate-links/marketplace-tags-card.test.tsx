import { fireEvent, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { MarketplaceTagsCard } from "./marketplace-tags-card";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { put: jest.fn() } }));

// jsdom não tem estes recursos, usados pelo Select do Radix.
global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
const elementProto = Element.prototype as unknown as Record<string, unknown>;
elementProto.hasPointerCapture ??= () => false;
elementProto.releasePointerCapture ??= () => undefined;
elementProto.scrollIntoView ??= () => undefined;

const put = (api as unknown as { put: jest.Mock }).put;

describe("MarketplaceTagsCard", () => {
  afterEach(() => jest.resetAllMocks());

  const openStore = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

  it("um card por loja; o modal só habilita Salvar com o ID e o motivo fica ligado a ele", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    openStore(/Mercado Livre/);
    const save = screen.getByRole("button", { name: "Salvar" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription("Preencha todos os campos obrigatórios para salvar.");
    fireEvent.change(screen.getByLabelText("ID de afiliado"), { target: { value: "meu-id" } });
    expect(save).toBeEnabled(); // App ID e Secret Key são opcionais
  });

  it("Mercado Livre: manda tag e a chave do app do usuário; sem o app, os campos vão vazios", async () => {
    put.mockResolvedValue({});
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    openStore(/Mercado Livre/);
    fireEvent.change(screen.getByLabelText("ID de afiliado"), { target: { value: "meu-id" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const [, body] = put.mock.calls[0] as [string, { affiliateTag: string }];
    expect(JSON.parse(body.affiliateTag)).toEqual({
      tag: "meu-id",
      clientId: "",
      clientSecret: "",
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Mercado Livre"); // sem máscara
  });

  it("Mercado Livre: com o app preenchido, o segredo é mascarado e não aparece", async () => {
    put.mockResolvedValue({});
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    openStore(/Mercado Livre/);
    fireEvent.change(screen.getByLabelText("ID de afiliado"), { target: { value: "meu-id" } });
    fireEvent.change(screen.getByLabelText(/App ID do seu aplicativo/), {
      target: { value: "123" },
    });
    fireEvent.change(screen.getByLabelText("Secret Key do aplicativo (opcional)"), {
      target: { value: "SEGREDO-ABCD-7q7q" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("••••7q7q");
    expect(status).not.toHaveTextContent("SEGREDO-ABCD-7q7q");
  });

  it("mostra a ajuda com link seguro para a documentação da loja", () => {
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={jest.fn()} />);
    openStore(/Mercado Livre/);
    const link = screen.getByRole("link", { name: /Onde encontrar/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("(abre em nova aba)");
  });

  it("depois de salvar mostra só a máscara e esvazia o campo", async () => {
    put.mockResolvedValue({});
    const onSaved = jest.fn();
    renderWithIntl(<MarketplaceTagsCard tags={[]} onSaved={onSaved} />);
    openStore(/Shopee/);

    const secret = "SECRET-ABCDEFGH-9z9z";
    fireEvent.change(await screen.findByLabelText("App ID"), { target: { value: "123" } });
    fireEvent.change(screen.getByLabelText("Secret"), { target: { value: secret } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("••••9z9z");
    expect(status).not.toHaveTextContent(secret);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(screen.queryByLabelText("Secret")).not.toBeInTheDocument(); // modal fechou, campo descartado
  });
});
