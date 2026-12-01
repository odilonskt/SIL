import { act, renderHook } from "@testing-library/react";

import { PAIRING_POLL_MS, usePairing } from "./use-pairing";
import { zapiApi } from "./zapi-api";

jest.mock("./zapi-api", () => ({ zapiApi: { pairing: jest.fn() } }));

const pairing = jest.mocked(zapiApi.pairing);
const apiError = (status: number, message: string) => ({
  isAxiosError: true,
  response: { status, data: { message } },
});

async function tick(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe("usePairing", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  it("403 (plano ou termo) mostra a mensagem do backend e não repete a chamada", async () => {
    pairing.mockRejectedValue(apiError(403, "Seu plano não inclui o envio para grupos"));

    const { result } = renderHook(() => usePairing(true));
    await tick(0);
    await tick(PAIRING_POLL_MS * 3);

    expect(result.current.error).toBe("Seu plano não inclui o envio para grupos");
    expect(pairing).toHaveBeenCalledTimes(1);
  });

  it("erro de rede continua tentando", async () => {
    pairing.mockRejectedValue(new Error("Network Error"));

    renderHook(() => usePairing(true));
    await tick(0);
    await tick(PAIRING_POLL_MS);

    expect(pairing).toHaveBeenCalledTimes(2);
  });
});
