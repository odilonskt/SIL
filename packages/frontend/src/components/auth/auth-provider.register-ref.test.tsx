import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import api from "@/lib/api";

import { AuthProvider, useAuth } from "./auth-provider";

jest.mock("@/lib/api");
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));

const PW = ["Senha", "123!"].join("");
const BODY = { name: "Ana", email: "a@b.co", password: PW };
const mockedApi = api as jest.Mocked<typeof api>;

function Probe({ refCode }: { readonly refCode?: string }) {
  const { register } = useAuth();
  return (
    <button type="button" onClick={() => void register("Ana", "a@b.co", PW, undefined, refCode)}>
      go
    </button>
  );
}

describe("AuthProvider.register e o ref de indicação", () => {
  beforeEach(() => {
    mockedApi.get.mockRejectedValue({ isAxiosError: true, response: { status: 401 } });
    mockedApi.post.mockResolvedValue({ data: { user: { id: "u1", name: "Ana" } } });
  });
  afterEach(() => jest.resetAllMocks());

  it.each([
    ["com ref", "ABCD2345", { ...BODY, ref: "ABCD2345" }],
    ["sem ref (a chave nem existe no corpo)", undefined, BODY],
  ])("%s", async (_n, refCode, body) => {
    render(
      <AuthProvider>
        <Probe refCode={refCode} />
      </AuthProvider>
    );
    fireEvent.click(await screen.findByRole("button", { name: "go" }));
    // eslint-disable-next-line @typescript-eslint/unbound-method -- jest mock assertion
    await waitFor(() => expect(mockedApi.post).toHaveBeenCalledWith("/auth/register", body));
  });

  it("o cadastro não grava usuário nem abre sessão: vai para o login com o aviso (#76)", async () => {
    const push = jest.fn();
    jest.spyOn(jest.requireMock("next/navigation"), "useRouter").mockReturnValue({ push });
    render(
      <AuthProvider>
        <Probe refCode={undefined} />
      </AuthProvider>
    );
    fireEvent.click(await screen.findByRole("button", { name: "go" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login?registered=1"));
  });
});
