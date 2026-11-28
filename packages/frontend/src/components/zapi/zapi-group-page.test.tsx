import { fireEvent, screen, waitFor } from "@testing-library/react";
import axios from "axios";

import { renderWithIntl } from "@/test-utils/intl";

import { zapiApi } from "./zapi-api";
import { ZapiGroupPage } from "./zapi-group-page";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));

jest.mock("./zapi-api", () => ({
  ...jest.requireActual<typeof import("./zapi-api")>("./zapi-api"),
  zapiApi: {
    listConnections: jest.fn(),
    verifyConnection: jest.fn(),
    removeConnection: jest.fn(),
  },
}));

const api = zapiApi as unknown as {
  listConnections: jest.Mock;
  verifyConnection: jest.Mock;
};

const CONNECTION = {
  id: "c1",
  label: "Ofertas da semana",
  isActive: true,
  createdAt: "2026-11-10T00:00:00Z",
};

const APPROVED = {
  approved: true,
  adminDeclaredAt: "2026-11-10T00:00:00Z",
  problems: [],
  retryAfterSeconds: 30,
};

/** Resposta 429 do servidor, no formato que o axios entrega ao cliente. */
function tooSoon(seconds: number): Error {
  const error = new axios.AxiosError("Too Many Requests", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 429,
    data: { message: `Aguarde ${seconds}s`, retryAfterSeconds: seconds },
  } as never);
  return error;
}

describe("ZapiGroupPage: barra de tempo acima de Verificar agora", () => {
  beforeEach(() => {
    api.listConnections.mockResolvedValue([CONNECTION]);
  });

  afterEach(() => jest.resetAllMocks());

  it("depois de verificar, mostra a barra com o intervalo que o servidor devolveu e desabilita o botão", async () => {
    api.verifyConnection.mockResolvedValue(APPROVED);
    renderWithIntl(<ZapiGroupPage connectionId="c1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Verificar agora" }));

    const bar = await screen.findByRole("progressbar", { name: "Tempo até a próxima verificação" });
    expect(bar).toHaveAttribute("aria-valuetext", "faltam 30 segundos");
    expect(screen.getByRole("button", { name: "Verificar agora" })).toBeDisabled();
    expect(screen.getByText("Grupo aprovado: pode publicar.")).toBeTruthy();
  });

  it("se o servidor recusar com 429, a barra mostra o que falta e não aparece mensagem de erro", async () => {
    api.verifyConnection.mockRejectedValue(tooSoon(12));
    renderWithIntl(<ZapiGroupPage connectionId="c1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Verificar agora" }));

    await waitFor(() =>
      expect(screen.getByRole("progressbar")).toHaveAttribute(
        "aria-valuetext",
        "faltam 12 segundos"
      )
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Próxima verificação em 12 s")).toBeTruthy();
  });
});
