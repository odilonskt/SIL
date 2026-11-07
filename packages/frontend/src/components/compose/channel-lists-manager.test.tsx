import { useState } from "react";

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { AxiosError } from "axios";

import type { SocialConnection } from "@/components/automations/types";
import {
  addChannelListItem,
  createChannelList,
  deleteChannelList,
  removeChannelListItem,
  renameChannelList,
  type ChannelList,
} from "@/lib/api";
import { renderWithIntl } from "@/test-utils/intl";

import { ChannelListsManager } from "./channel-lists-manager";

jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: { get: jest.fn() },
  createChannelList: jest.fn(),
  renameChannelList: jest.fn(),
  deleteChannelList: jest.fn(),
  addChannelListItem: jest.fn(),
  removeChannelListItem: jest.fn(),
}));

global.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const CONNECTIONS: SocialConnection[] = [
  { id: "c1", platform: "TELEGRAM", label: "Grupo Teste", isActive: true, createdAt: "" },
  { id: "c2", platform: "DISCORD", label: "Servidor Teste", isActive: false, createdAt: "" },
];

function makeList(items: string[] = []): ChannelList {
  return {
    id: "l1",
    name: "Lista de teste",
    createdAt: "",
    updatedAt: "",
    items: items.map((id) => {
      const connection = CONNECTIONS.find((c) => c.id === id)!;
      return {
        createdAt: "",
        socialConnection: {
          id,
          label: connection.label,
          platform: connection.platform,
          isActive: connection.isActive,
        },
      };
    }),
  };
}

function httpError(status: number, message?: string): AxiosError {
  return new AxiosError("falha", "ERR", undefined, undefined, {
    status,
    data: message ? { message } : {},
    statusText: "",
    headers: {},
    config: {} as never,
  });
}

function Harness({ initial }: { readonly initial: ChannelList[] }) {
  const [lists, setLists] = useState(initial);
  return (
    <ChannelListsManager
      open
      onOpenChange={() => undefined}
      lists={lists}
      connections={CONNECTIONS}
      onListsChange={setLists}
    />
  );
}

describe("ChannelListsManager", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("mostra o vazio acessível quando não há listas", () => {
    renderWithIntl(<Harness initial={[]} />);

    expect(screen.getByRole("dialog", { name: "Listas de canais" })).toBeInTheDocument();
    expect(
      screen.getByText("Você ainda não tem listas. Crie a primeira acima.")
    ).toBeInTheDocument();
  });

  it("exige nome e não chama a API com nome vazio", () => {
    renderWithIntl(<Harness initial={[]} />);

    fireEvent.click(screen.getByRole("button", { name: "Criar lista" }));

    const input = screen.getByLabelText("Nome da nova lista");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Informe um nome para a lista.")).toHaveAttribute("role", "alert");
    expect(createChannelList).not.toHaveBeenCalled();
  });

  it("cria uma lista e anuncia o resultado", async () => {
    (createChannelList as jest.Mock).mockResolvedValue(makeList());
    renderWithIntl(<Harness initial={[]} />);

    fireEvent.change(screen.getByLabelText("Nome da nova lista"), {
      target: { value: "  Lista de teste " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar lista" }));

    expect(await screen.findByRole("heading", { name: "Lista de teste" })).toBeInTheDocument();
    expect(createChannelList).toHaveBeenCalledWith("Lista de teste");
    expect(screen.getByRole("status")).toHaveTextContent("Lista criada.");
  });

  it("mostra erro de nome repetido em 409", async () => {
    (createChannelList as jest.Mock).mockRejectedValue(
      httpError(409, "Você já tem uma lista com esse nome")
    );
    renderWithIntl(<Harness initial={[makeList()]} />);

    fireEvent.change(screen.getByLabelText("Nome da nova lista"), {
      target: { value: "Lista de teste" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar lista" }));

    const input = screen.getByLabelText("Nome da nova lista");
    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getAllByText("Você já tem uma lista com esse nome.").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("heading", { name: "Lista de teste" })).toHaveLength(1);
  });

  it("mostra a mensagem do plano com link em 403", async () => {
    (createChannelList as jest.Mock).mockRejectedValue(
      httpError(403, "Seu plano permite no máximo 1 lista.")
    );
    renderWithIntl(<Harness initial={[]} />);

    fireEvent.change(screen.getByLabelText("Nome da nova lista"), { target: { value: "Outra" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar lista" }));

    const alert = await screen.findByText(/Seu plano permite no máximo 1 lista\./);
    expect(alert).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/precos");
  });

  it("renomeia uma lista", async () => {
    (renameChannelList as jest.Mock).mockResolvedValue({ ...makeList(), name: "Ofertas" });
    renderWithIntl(<Harness initial={[makeList()]} />);

    fireEvent.click(screen.getByRole("button", { name: "Renomear: Lista de teste" }));
    fireEvent.change(screen.getByLabelText("Novo nome de Lista de teste"), {
      target: { value: "Ofertas" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByRole("heading", { name: "Ofertas" })).toBeInTheDocument();
    expect(renameChannelList).toHaveBeenCalledWith("l1", "Ofertas");
  });

  it("remove uma lista depois da confirmação", async () => {
    (deleteChannelList as jest.Mock).mockResolvedValue(undefined);
    renderWithIntl(<Harness initial={[makeList()]} />);

    fireEvent.click(screen.getByRole("button", { name: "Remover: Lista de teste" }));
    const confirm = await screen.findByRole("dialog", { name: "Remover a lista?" });
    expect(deleteChannelList).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Remover" }));

    await waitFor(() => expect(deleteChannelList).toHaveBeenCalledWith("l1"));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Lista de teste" })).not.toBeInTheDocument()
    );
  });

  it("adiciona e remove canais, sinalizando o canal inativo", async () => {
    (addChannelListItem as jest.Mock).mockResolvedValue(makeList(["c1", "c2"]));
    (removeChannelListItem as jest.Mock).mockResolvedValue(makeList(["c2"]));
    renderWithIntl(<Harness initial={[makeList(["c1"])]} />);

    fireEvent.change(screen.getByLabelText("Canal para adicionar a Lista de teste"), {
      target: { value: "c2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));

    expect(await screen.findByText("Canais inativos ficam de fora do envio.")).toBeInTheDocument();
    expect(addChannelListItem).toHaveBeenCalledWith("l1", "c2");

    fireEvent.click(screen.getByRole("button", { name: "Remover Grupo Teste da lista" }));
    await waitFor(() => expect(removeChannelListItem).toHaveBeenCalledWith("l1", "c1"));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Remover Grupo Teste da lista" })
      ).not.toBeInTheDocument()
    );
  });
});
