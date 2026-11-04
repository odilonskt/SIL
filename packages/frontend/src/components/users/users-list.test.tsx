import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";

import { useAuth } from "@/components/auth/auth-provider";
import { renderWithIntl } from "@/test-utils/intl";

import { UsersList } from "./users-list";

const mockGet = jest.fn<Promise<unknown>, [string, unknown]>();
const mockPatch = jest.fn<Promise<unknown>, [string, unknown]>();

jest.mock("@/components/auth/auth-provider", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({
  __esModule: true,
  default: {
    get: (url: string, config: unknown) => mockGet(url, config),
    patch: (url: string, body: unknown) => mockPatch(url, body),
  },
}));
// jsdom não tem pointer capture, que o Select do Radix usa: troca por um <select> nativo.
jest.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    disabled,
    children,
  }: {
    value: string;
    onValueChange: (value: string) => void;
    disabled?: boolean;
    children: React.ReactNode;
  }) => (
    <select
      aria-label="Papel"
      value={value}
      disabled={disabled}
      onChange={(e) => onValueChange(e.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value }: { value: string }) => <option value={value}>{value}</option>,
}));

const ANA = {
  id: "u2",
  name: "Ana",
  email: "ana@exemplo.com",
  role: "USER",
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function listWith(user: typeof ANA) {
  return {
    data: { users: [user], meta: { total: 1, page: 1, limit: 20, totalPages: 1 } },
  };
}

async function renderList(user: typeof ANA = ANA) {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: "admin1", role: "ADMIN" },
    isLoading: false,
  });
  mockGet.mockResolvedValue(listWith(user));
  mockPatch.mockResolvedValue({});
  renderWithIntl(<UsersList />);
  await screen.findByText("Ana");
}

function chooseRole(role: string): void {
  fireEvent.change(screen.getByRole("combobox", { name: "Papel" }), { target: { value: role } });
}

describe("UsersList: região live", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("anuncia a contagem de resultados em role=status", async () => {
    await renderList();
    expect(screen.getByRole("status")).toHaveTextContent("1 resultados");
  });
});

describe("UsersList: confirmação de ações", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("trocar o papel abre o diálogo com o nome e o papel novo, sem chamar a API", async () => {
    await renderList();

    chooseRole("ANALYST");

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Ana");
    expect(dialog).toHaveTextContent("ANALYST");
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it("cancelar não chama a API e o seletor continua com o papel anterior", async () => {
    await renderList();

    chooseRole("ANALYST");
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockPatch).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "Papel" })).toHaveValue("USER");
  });

  it("confirmar chama patch uma vez e o botão fica desabilitado enquanto pendente", async () => {
    await renderList();
    let finish: (value: unknown) => void = () => {};
    mockPatch.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    chooseRole("ANALYST");
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled());
    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(mockPatch).toHaveBeenCalledWith("/users/u2", { role: "ANALYST" });

    finish({});
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });

  it("promover a ADMIN avisa que a pessoa terá acesso total", async () => {
    await renderList();

    chooseRole("ADMIN");

    expect(await screen.findByRole("dialog")).toHaveAccessibleDescription(/acesso total/);
  });

  it("desativar abre o diálogo e só confirmar chama { isActive: false }", async () => {
    await renderList();

    fireEvent.click(screen.getByRole("button", { name: "Desativar" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Ana");
    expect(mockPatch).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(mockPatch).toHaveBeenCalledWith("/users/u2", { isActive: false }));
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });

  it("ativar age direto, sem diálogo", async () => {
    await renderList({ ...ANA, isActive: false });

    fireEvent.click(screen.getByRole("button", { name: "Ativar" }));

    await waitFor(() => expect(mockPatch).toHaveBeenCalledWith("/users/u2", { isActive: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("servidor recusa (403): fecha o diálogo, mostra o erro e mantém o papel", async () => {
    await renderList();
    const refusal = new AxiosError("Forbidden");
    refusal.response = {
      data: {},
      status: 403,
      statusText: "",
      headers: {},
      config: { headers: new AxiosHeaders() },
    };
    mockPatch.mockRejectedValue(refusal);

    chooseRole("ANALYST");
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Erro ao atualizar o usuário");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("combobox", { name: "Papel" })).toHaveValue("USER");
  });
});
