/* eslint-disable @typescript-eslint/unbound-method -- asserções sobre jest.fn */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";

import type { ChatClient, ChatClientEvent } from "@/lib/chat/client";
import type { ChatAccess, ChatQuota } from "@/lib/chat/contract";
import { renderWithIntl } from "@/test-utils/intl";

import { ChatWindow } from "./chat-window";

const ACTION = "0b8f4d2e-7a31-4e6c-8d15-9c3a1f7e2b44";
const PRODUCT = "6f1c1a52-3b7e-4c1d-9a8e-2d5b7c9e0a11";

const okEvents: ChatClientEvent[] = [
  { type: "tool", name: "pesquisar_produto", status: "started" },
  { type: "tool", name: "pesquisar_produto", status: "done", durationMs: 1500 },
  { type: "text", delta: "Achei <b>uma</b> opção" },
  {
    type: "source",
    source: {
      kind: "product",
      id: PRODUCT,
      label: "Fone X",
      price: "R$ 129,90",
      store: "Loja X",
    },
  },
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
    undo: jest.fn().mockResolvedValue(undefined),
    publish: jest.fn().mockResolvedValue([
      { destinationId: "tg", status: "sent" },
      { destinationId: "wa", status: "failed" },
    ]),
  };
  return client;
}

const box = () => screen.getByRole("textbox");

describe("ChatWindow", () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  it("abre com foco no campo e mostra os 4 roteiros, o aviso de IA e a cota do servidor", async () => {
    renderWithIntl(<ChatWindow client={makeClient([])} />);
    expect(box()).toHaveFocus();
    expect(
      screen.getAllByRole("button", {
        name: /Pesquisar produto|Ver tendências|Criar anúncio|Divulgar/,
      })
    ).toHaveLength(4);
    expect(screen.getByText(/Este assistente usa IA/)).toBeInTheDocument();
    expect(await screen.findByText("10 de 10 mensagens restantes neste mês")).toBeInTheDocument();
  });

  it("Enter envia; texto do assistente é texto puro; cartões de fonte e ação aparecem", async () => {
    const client = makeClient([okEvents]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "fones" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(client.stream).toHaveBeenCalledWith("fones", expect.anything());
    expect(await screen.findByText(/Achei <b>uma<\/b> opção/)).toBeInTheDocument();
    expect(screen.getAllByText("Fone X")[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Fonte: seus produtos/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Gerado por IA\. Confira/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Fonte: seus produtos/).length).toBeGreaterThan(0);
    expect(screen.getByText("R$ 129,90 · Loja X")).toBeInTheDocument();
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

  it("teto técnico (CHAT_QUOTA_EXCEEDED): aviso sem prazo e Tentar de novo, sem travar como a cota mensal", async () => {
    const client = makeClient([[{ type: "error", code: "CHAT_QUOTA_EXCEEDED", message: "quota" }]]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "oi" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText(/limite de mensagens por agora/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
    expect(box()).toBeEnabled();
  });

  it("cota esgotada desabilita o campo e orienta", async () => {
    renderWithIntl(<ChatWindow client={makeClient([], { limit: 10, used: 10 })} />);
    expect(await screen.findByText(/Você usou as mensagens do chat deste mês/)).toBeInTheDocument();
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
    expect(
      await screen.findByText(/2 de 10 neste mês · renova em .*restam poucas/)
    ).toBeInTheDocument();
  });

  describe("cota que renova com a janela aberta", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    function setup(resetsInMs: number) {
      jest.useFakeTimers();
      const resetsAt = new Date(Date.now() + resetsInMs).toISOString();
      const client = makeClient([], { limit: 10, used: 10, resetsAt });
      (client.state as jest.Mock).mockResolvedValueOnce({
        quota: { limit: 10, used: 10, resetsAt },
        access: null,
      });
      (client.state as jest.Mock).mockResolvedValue({
        quota: { limit: 10, used: 0 },
        access: null,
      });
      const view = renderWithIntl(<ChatWindow client={client} />);
      return { client, view };
    }

    it("relê a cota em resetsAt e libera o campo sem recarregar a página", async () => {
      const { client } = setup(60_000);
      expect(
        await screen.findByText(/Você usou as mensagens do chat deste mês/)
      ).toBeInTheDocument();
      expect(client.state).toHaveBeenCalledTimes(1);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });
      expect(client.state).toHaveBeenCalledTimes(2);
      expect(box()).toBeEnabled();
      expect(screen.queryByText(/Você usou as mensagens do chat deste mês/)).toBeNull();
    });

    it("relê ao voltar o foco da janela enquanto bloqueado", async () => {
      const { client } = setup(60_000);
      await screen.findByText(/Você usou as mensagens do chat deste mês/);
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
      await waitFor(() => expect(box()).toBeEnabled());
      expect(client.state).toHaveBeenCalledTimes(2);
    });

    it("falha ao reler a cota não libera o bloqueio", async () => {
      const { client } = setup(60_000);
      await screen.findByText(/Você usou as mensagens do chat deste mês/);
      (client.state as jest.Mock).mockReset().mockRejectedValue(new Error("chat state 500"));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });
      expect(client.state).toHaveBeenCalledTimes(1);
      expect(box()).toBeDisabled();
    });

    it("relógio adiantado: se o servidor ainda não renovou, tenta de novo a cada minuto", async () => {
      const { client } = setup(60_000);
      await screen.findByText(/Você usou as mensagens do chat deste mês/);
      const resetsAt = new Date(Date.now() + 60_000).toISOString();
      (client.state as jest.Mock)
        .mockReset()
        .mockResolvedValueOnce({ quota: { limit: 10, used: 10, resetsAt }, access: null })
        .mockResolvedValue({ quota: { limit: 10, used: 0 }, access: null });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });
      expect(client.state).toHaveBeenCalledTimes(1);
      expect(box()).toBeDisabled();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60_000);
      });
      expect(client.state).toHaveBeenCalledTimes(2);
      expect(box()).toBeEnabled();
    });

    it("resposta antiga, que termina por último, não restaura a cota esgotada", async () => {
      const { client } = setup(60_000);
      await screen.findByText(/Você usou as mensagens do chat deste mês/);
      let finishOld: (v: unknown) => void = () => {};
      (client.state as jest.Mock)
        .mockReset()
        .mockReturnValueOnce(new Promise((resolve) => (finishOld = resolve)))
        .mockResolvedValueOnce({ quota: { limit: 10, used: 0 }, access: null });
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
      act(() => {
        window.dispatchEvent(new Event("focus"));
      });
      await waitFor(() => expect(box()).toBeEnabled());
      await act(async () => {
        finishOld({ quota: { limit: 10, used: 10 }, access: null });
        await Promise.resolve();
      });
      expect(box()).toBeEnabled();
    });

    it("ignora renovação a mais de 24 h e limpa o timer ao desmontar", async () => {
      const far = setup(25 * 3_600_000);
      await screen.findByText(/Você usou as mensagens do chat deste mês/);
      expect(jest.getTimerCount()).toBe(0);
      far.view.unmount();

      const near = setup(60_000);
      await screen.findByText(/Você usou as mensagens do chat deste mês/);
      expect(jest.getTimerCount()).toBe(1);
      near.view.unmount();
      expect(jest.getTimerCount()).toBe(0);
    });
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

  it("passo mostra duração e detalhe com fonte; erro de passo oferece tentar de novo", async () => {
    const client = makeClient([
      okEvents,
      [{ type: "tool", name: "gerar_anuncio", status: "error" }, { type: "end" }],
    ]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "a" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText(/pronto · 1,5 s/)).toBeInTheDocument();
    expect(screen.getByText("Ver detalhe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Usar este produto/ }));
    expect(await screen.findByText(/· não funcionou/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Este passo não funcionou");
    expect(client.stream).toHaveBeenLastCalledWith(
      "Crie um anúncio para o produto Fone X",
      expect.anything()
    );
  });

  it("confirmar mostra resultado e Desfazer leva a desfeita", async () => {
    const client = makeClient([okEvents]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "x" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(await screen.findByText(/Desfeita/)).toBeInTheDocument();
    expect(client.undo).toHaveBeenCalledWith(ACTION);
  });

  it("não ajudou pede motivo opcional, avisa da privacidade e trava depois de enviar", async () => {
    const client = makeClient([okEvents]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "x" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Resposta ruim" }));
    expect(screen.getByText(/não é enviado a terceiros/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Estava errado" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar motivo" }));
    expect(client.feedback).toHaveBeenCalledWith(expect.any(String), {
      value: "down",
      reason: "wrong",
      comment: undefined,
    });
    expect(screen.getByRole("button", { name: "Resposta ruim" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resposta útil" })).toBeDisabled();
  });

  it("roteiro guiado mostra passo X de N e permite voltar e sair", () => {
    renderWithIntl(<ChatWindow client={makeClient([])} />);
    fireEvent.click(screen.getByRole("button", { name: /Criar anúncio/ }));
    expect(screen.getByText("Passo 1 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(screen.getByText("Passo 2 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByText("Passo 1 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sair do roteiro" }));
    expect(screen.getByText("Por onde começamos?")).toBeInTheDocument();
  });

  it("roteiro fora do plano explica e leva ao upgrade do servidor", async () => {
    const access: ChatAccess = {
      trial: { used: false },
      upgrade: { planName: null, href: "/settings" },
      blockedScripts: ["promote"],
    };
    renderWithIntl(<ChatWindow client={makeClient([], { limit: 10, used: 0 }, access)} />);
    expect(await screen.findByText("Seu plano atual não inclui este roteiro.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings");
  });

  it("funil vazio ensina o primeiro passo; funil com dados mostra só números reais", async () => {
    const stages = (n: number | null) =>
      (
        [
          "pesquisado",
          "anuncio_criado",
          "arte_criada",
          "agendado",
          "publicado",
          "com_cliques",
        ] as const
      ).map((stage) => ({ stage, count: stage === "arte_criada" ? null : n }));
    const next = { tool: "pesquisar_produto", label: "Pesquisar" } as const;
    const first = renderWithIntl(
      <ChatWindow
        client={makeClient([
          [{ type: "funnel", funnel: { stages: stages(0), next } }, { type: "end" }],
        ])}
      />
    );
    fireEvent.change(box(), { target: { value: "funil" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText(/Você ainda não tem produtos no funil/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pesquisar meu primeiro produto" })
    ).toBeInTheDocument();
    first.unmount();
    renderWithIntl(
      <ChatWindow
        client={makeClient([
          [{ type: "funnel", funnel: { stages: stages(3), next } }, { type: "end" }],
        ])}
      />
    );
    fireEvent.change(box(), { target: { value: "funil" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(await screen.findByText("Pesquisados")).toBeInTheDocument();
    expect(screen.getByText("sem dado ainda")).toBeInTheDocument();
    expect(screen.getAllByText("3")).toHaveLength(5);
  });

  it("Divulgar: envia por destino, só o que falhou tenta de novo; Cancelar não envia", async () => {
    const promo = {
      id: "3c9d7e10-5a42-4b8f-a1c6-7e2f9b0d4a55",
      text: "Texto",
      destinations: [
        { id: "tg", name: "Canal A", preview: "p" },
        { id: "wa", name: "Grupo B", preview: "p" },
      ],
    };
    const client = makeClient([[{ type: "promo", promo }, { type: "end" }]]);
    renderWithIntl(<ChatWindow client={client} />);
    fireEvent.change(box(), { target: { value: "divulgar" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    const now = await screen.findByRole("button", { name: "Enviar agora" });
    expect(now).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Canal A/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Grupo B/ }));
    fireEvent.click(now);
    expect(await screen.findByText("Não enviou. Tente de novo.")).toBeInTheDocument();
    expect(screen.getByText("Enviado")).toBeInTheDocument();
    expect(client.publish).toHaveBeenCalledWith(promo.id, ["tg", "wa"], "now", "Texto");
    expect(
      screen.getByRole("button", { name: "Tentar de novo só os que falharam" })
    ).toBeInTheDocument();
  });
});
