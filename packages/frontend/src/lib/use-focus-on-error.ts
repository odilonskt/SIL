import { useEffect, useRef } from "react";

/** Ref para o aviso de erro (precisa de `tabIndex={-1}`): ao aparecer um erro novo, leva o foco até ele. */
export function useFocusOnError<T extends HTMLElement>(error: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (error) {
      ref.current?.focus();
    }
  }, [error]);
  return ref;
}
