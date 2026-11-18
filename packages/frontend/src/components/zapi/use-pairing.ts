import { useEffect, useRef, useState } from "react";

import { getApiErrorMessage } from "@/lib/errors";

import { zapiApi } from "./zapi-api";
import type { PairingResult, ZapiInstanceAuth } from "./zapi-types";

/** O QR Code da Z-API expira em segundos: a tela pede um novo (e confere se já conectou) nesse ritmo. */
export const PAIRING_POLL_MS = 6000;

interface PairingState {
  result: PairingResult | null;
  error: string;
}

/**
 * Pareamento por QR Code: enquanto `auth` estiver preenchido, consulta `/zapi/instance/pairing` e repete até a
 * instância conectar. Para sozinho ao conectar, ao trocar `auth` para `null` ou ao desmontar. As credenciais ficam
 * só em memória (nunca em storage do navegador).
 */
export function usePairing(auth: ZapiInstanceAuth | null): PairingState {
  const [state, setState] = useState<PairingState>({ result: null, error: "" });
  const authRef = useRef(auth);
  authRef.current = auth;

  useEffect(() => {
    if (!auth) {
      return undefined;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const result = await zapiApi.pairing(auth);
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
  }, [auth]);

  return state;
}
