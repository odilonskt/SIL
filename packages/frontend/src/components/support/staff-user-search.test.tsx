import { act, fireEvent, render, screen } from "@testing-library/react";

import api from "@/lib/api";

import { StaffUserSearch } from "./staff-user-search";

jest.mock("@/lib/api", () => ({ __esModule: true, default: { get: jest.fn() } }));

const mockedGet = (
  api as unknown as {
    get: jest.Mock<Promise<UsersResponse>, [string, { signal: AbortSignal }]>;
  }
).get;

const ANA = { id: "u1", name: "Ana Souza", email: "ana@exemplo.com", isActive: true };
const BRUNO = { ...ANA, id: "u2", name: "Bruno Lima", email: "bruno@exemplo.com" };

type UsersResponse = { data: { users: (typeof ANA)[] } };

function deferred(): { promise: Promise<UsersResponse>; resolve: (value: UsersResponse) => void } {
  let resolve!: (value: UsersResponse) => void;
  const promise = new Promise<UsersResponse>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function typeAndWait(input: HTMLElement, value: string): Promise<void> {
  fireEvent.change(input, { target: { value } });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });
}

describe("StaffUserSearch: respostas fora de ordem", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  it("limpar o campo aborta a busca em andamento e a resposta atrasada não repovoa a lista", async () => {
    const pending = deferred();
    mockedGet.mockReturnValueOnce(pending.promise);
    render(<StaffUserSearch />);
    const input = screen.getByRole("textbox", { name: "Buscar usuários" });

    await typeAndWait(input, "ana");
    expect(mockedGet).toHaveBeenCalledTimes(1);
    const { signal } = mockedGet.mock.calls[0][1];
    expect(signal.aborted).toBe(false);

    await typeAndWait(input, "");
    expect(signal.aborted).toBe(true);

    await act(async () => {
      pending.resolve({ data: { users: [ANA] } });
      await Promise.resolve();
    });
    expect(screen.queryByText(ANA.name)).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("a busca mais nova vence a mais antiga, mesmo que a antiga responda por último", async () => {
    const stale = deferred();
    mockedGet
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ data: { users: [BRUNO] } });
    render(<StaffUserSearch />);
    const input = screen.getByRole("textbox", { name: "Buscar usuários" });

    await typeAndWait(input, "an");
    await typeAndWait(input, "bru");
    expect(screen.getByText(BRUNO.name)).toBeInTheDocument();

    await act(async () => {
      stale.resolve({ data: { users: [ANA] } });
      await Promise.resolve();
    });
    expect(screen.queryByText(ANA.name)).not.toBeInTheDocument();
    expect(screen.getByText(BRUNO.name)).toBeInTheDocument();
  });
});
