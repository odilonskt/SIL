import { useEffect, useState } from "react";

import { getApiErrorMessage } from "@/lib/errors";

import { zapiApi } from "./zapi-api";
import type { PairingResult } from "./zapi-types";

/** O QR Code expira em segundos: a tela pede um novo (e confere se já conectou) nesse ritmo. */
export const PAIRING_POLL_MS = 6000;

interface PairingState {
  result: PairingResult | null;
  error: string;
}

/**
 * Pareamento por QR Code: enquanto `active`, consulta `/zapi/instance/pairing` e repete até o canal conectar.
 * Para sozinho ao conectar, ao virar `false` ou ao desmontar. O canal é da plataforma (env do backend).
 */
export function usePairing(active: boolean): PairingState {
  const [state, setState] = useState<PairingState>({ result: null, error: "" });
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const result = await zapiApi.pairing();
        if (cancelled) {
          return;
        }
        setState({ result, error: "" });
        if (result.connected) {
          return;
        }
      } catch (err) {
        if (cancelled) {
          return;
        }
        setState((current) => ({
          ...current,
          error: getApiErrorMessage(err, "Não foi possível gerar o QR Code. Tente novamente"),
        }));
      }
      timer = setTimeout(() => void poll(), PAIRING_POLL_MS);
    };

    setState({ result: null, error: "" });
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active]);

  return state;
}
