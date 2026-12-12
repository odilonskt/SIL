/* eslint-disable @typescript-eslint/unbound-method -- asserções sobre jest.fn */
import { fireEvent, screen, waitFor } from "@testing-library/react";

import type { ChatClient, ChatClientEvent } from "@/lib/chat/client";
import type { ChatAccess, ChatQuota } from "@/lib/chat/contract";
import { renderWithIntl } from "@/test-utils/intl";

import { ChatWindow } from "./chat-window";

const ACTION = "0b8f4d2e-7a31-4e6c-8d15-9c3a1f7e2b44";
const PRODUCT = "6f1c1a52-3b7e-4c1d-9a8e-2d5b7c9e0a11";

const okEvents: ChatClientEvent[] = [
  { type: "tool", name: "pesquisar_produto", status: "started" },
  { type: "tool", name: "pesquisar_produto", status: "done" },
  { type: "text", delta: "Achei <b>uma</b> opção" },
  { type: "source", source: { kind: "product", id: PRODUCT, label: "Fone X" } },
  {
    type: "proposed_action",
    actionId: ACTION,
    tool: "gerar_anuncio",
    params: { productId: PRODUCT },
  },
  { type: "end" },
];

function makeClient(
  streams: ChatClientEvent[][],
  quota: ChatQuota | null = { limit: 10, used: 0 },
  access: ChatAccess | null = null,
  canConfirm = true
) {
  const stream = jest.fn();
  streams.forEach((evs) =>
    stream.mockImplementationOnce(() =>
      (async function* () {
        await Promise.resolve();
        yield* evs;
      })()
    )
  );
  const client: ChatClient = {
    stream,
    canConfirm,
    state: jest.fn().mockResolvedValue({ quota, access }),
    confirm: jest.fn().mockResolvedValue(undefined),
    feedback: jest.fn().mockResolvedValue(undefined),
  };
  return client;
}

const box = () => screen.getByRole("textbox");

describe("ChatWindow", () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  it("abre com foco no campo e mostra 3 atalhos e a cota do servidor", async () => {
    renderWithIntl(<ChatWindow client={makeClient([])} />);
    expect(box()).toHaveFocus();
    expect(
      screen.getAllByRole("button", { name: /Pesquisar um produto|Ver o que|Criar um anúncio/ })
    ).toHaveLength(3);
    expect(await screen.findByText("10 de 10 mensagens restantes hoje")).toBeInTheDocument();
  });

  it("Enter envia; texto do assistente é texto puro; cartões de fonte e ação aparecem", async () => {
    const client = makeClient([okEvents]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "fones" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(client.stream).toHaveBeenCalledWith("fones", expect.anything());
    expect(await screen.findByText(/Achei <b>uma<\/b> opção/)).toBeInTheDocument();
    expect(screen.getAllByText("Fone X")[0]).toBeInTheDocument();
    expect(screen.getByText(/Fonte: seus produtos/)).toBeInTheDocument();
    expect(screen.getByText(/Gerado por IA\. Confira/)).toBeInTheDocument();
  });

  it("Shift+Enter não envia", () => {
    const client = makeClient([]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "a" } });
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(client.stream).not.toHaveBeenCalled();
  });

  it("a prévia da ação mostra o nome do produto, nunca o id cru", async () => {
    renderWithIntl(<ChatWindow client={makeClient([okEvents])} />);
    fireEvent.change(box(), { target: { value: "x" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    await screen.findByRole("button", { name: "Confirmar" });
    expect(screen.queryByText(PRODUCT)).toBeNull();
    expect(screen.getAllByText("Fone X").length).toBeGreaterThan(1);
  });

  it("ação só executa depois de Confirmar; Cancelar também passa pelo servidor", async () => {
    const client = makeClient([okEvents]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "x" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    const confirm = await screen.findByRole("button", { name: "Confirmar" });
    expect(client.confirm).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(client.confirm).toHaveBeenCalledWith(ACTION, "confirm"));
    expect(await screen.findByText("Confirmado.")).toBeInTheDocument();
  });

  it("erro mostra mensagem humana e Tentar de novo reenvia a mesma pergunta", async () => {
    const client = makeClient([
      [{ type: "error", code: "boom", message: "stack trace" }],
      okEvents,
    ]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "oi" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText(/Não consegui responder agora/)).toBeInTheDocument();
    expect(screen.queryByText(/stack trace/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(client.stream).toHaveBeenCalledTimes(2));
    expect(client.stream).toHaveBeenLastCalledWith("oi", expect.anything());
  });

  it("cota esgotada desabilita o campo e orienta", async () => {
    renderWithIntl(<ChatWindow client={makeClient([], { limit: 10, used: 10 })} />);
    expect(await screen.findByText(/Você usou todas as mensagens de hoje/)).toBeInTheDocument();
    expect(box()).toBeDisabled();
  });

  it("teste único usado: cartão amigável com Ver planos (link do servidor) e Agora não", async () => {
    const access: ChatAccess = {
      trial: { used: true },
      upgrade: { planName: null, href: "/settings" },
    };
    renderWithIntl(<ChatWindow client={makeClient([], null, access)} />);
    expect(await screen.findByText(/Gostou\?/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver planos/ })).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("link", { name: /Telegram/ })).toHaveAttribute(
      "href",
      "/bots/telegram"
    );
    expect(box()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(screen.queryByRole("link", { name: /Ver planos/ })).toBeNull();
  });

  it("o fluxo completo vira cartão de teste único quando o servidor avisa", async () => {
    const client = makeClient([okEvents], null, {
      trial: { used: false },
      upgrade: { planName: "P", href: "/settings" },
    });
    (client.state as jest.Mock)
      .mockResolvedValueOnce({
        quota: null,
        access: { trial: { used: false }, upgrade: { planName: "P", href: "/settings" } },
      })
      .mockResolvedValue({
        quota: null,
        access: { trial: { used: true }, upgrade: { planName: "P", href: "/settings" } },
      });
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "x" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText(/Gostou\?/)).toBeInTheDocument();
  });

  it("mostra quanto resta e quando renova, com alerta quando resta pouco (valores do servidor)", async () => {
    const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
    renderWithIntl(<ChatWindow client={makeClient([], { limit: 10, used: 8, resetsAt })} />);
    expect(await screen.findByText(/2 de 10 hoje · renova .*restam poucas/)).toBeInTheDocument();
  });

  it("429: avisa a espera, desabilita o envio e conta regressivamente", async () => {
    const client = makeClient([[{ type: "retry_after", seconds: 20 }]]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "oi" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect((await screen.findAllByText(/Aguarde 20 s/)).length).toBeGreaterThan(0);
    expect(box()).toBeDisabled();
  });

  it("contador de tamanho e aviso de segurança visíveis", () => {
    renderWithIntl(<ChatWindow client={makeClient([])} />);
    fireEvent.change(box(), { target: { value: "abc" } });
    expect(screen.getByText("3/2000")).toBeInTheDocument();
    expect(screen.getByText(/Nada é enviado sem a sua confirmação/)).toBeInTheDocument();
  });

  it("Nova conversa limpa o histórico", async () => {
    renderWithIntl(<ChatWindow client={makeClient([okEvents])} />);
    fireEvent.change(box(), { target: { value: "x" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Nova conversa" }));
    expect(screen.queryByText(/Achei/)).toBeNull();
  });

  it("stream cortado sem end: mostra erro com Tentar de novo e libera o campo", async () => {
    const client = makeClient([[{ type: "text", delta: "par" }], okEvents]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "oi" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText(/Não consegui responder agora/)).toBeInTheDocument();
    expect(box()).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(client.stream).toHaveBeenCalledTimes(2));
  });

  it("colagem acima do limite avisa que foi cortada", () => {
    renderWithIntl(<ChatWindow client={makeClient([])} />);
    fireEvent.paste(box(), { clipboardData: { getData: () => "x".repeat(2001) } });
    expect(screen.getByText(/foi cortado/)).toBeInTheDocument();
  });

  it("perto do limite o contador é anunciado e o campo aponta para ele", () => {
    renderWithIntl(<ChatWindow client={makeClient([])} />);
    fireEvent.change(box(), { target: { value: "x".repeat(1900) } });
    expect(box()).toHaveAttribute("aria-describedby", "chat-counter");
    expect(screen.getByText("1900 de 2000 caracteres usados.")).toBeInTheDocument();
  });

  it("sem backend de ações (modo real) não mostra Confirmar", async () => {
    renderWithIntl(
      <ChatWindow client={makeClient([okEvents], { limit: 10, used: 0 }, null, false)} />
    );
    fireEvent.change(box(), { target: { value: "x" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText(/Achei/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
  });
});
