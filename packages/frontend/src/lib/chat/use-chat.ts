"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { getChatClient, type ChatClient } from "./client";
import { CHAT_MAX_MESSAGE_LENGTH, MONTHLY_QUOTA_ERROR_CODE, type ChatFeedback } from "./contract";
import { chatReducer, initialChatState } from "./reducer";

const MAX_WAIT_MS = 24 * 3_600_000;
const RECHECK_MS = 60_000;

export function useChat(client: ChatClient = getChatClient()) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const abort = useRef<AbortController | null>(null);
  const counter = useRef(0);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [undoFailed, setUndoFailed] = useState<string | null>(null);

  const loadSeq = useRef(0);
  const [reload, setReload] = useState(0);

  // Só a leitura mais recente vale: uma resposta antiga que termina por último não restaura a cota esgotada.
  const load = useCallback(() => {
    const seq = ++loadSeq.current;
    return client.state().then(
      ({ quota, access }) => {
        if (seq === loadSeq.current) {
          dispatch({ type: "quota", quota });
          dispatch({ type: "access", access });
        }
      },
      () => {}
    );
  }, [client]);

  useEffect(() => {
    void load();
    return () => abort.current?.abort();
  }, [load]);

  const run = useCallback(
    async (text: string) => {
      abort.current?.abort();
      const ctl = new AbortController();
      abort.current = ctl;
      let finished = false;
      try {
        for await (const ev of client.stream(text, ctl.signal)) {
          if (ev.type === "retry_after") {
            finished = true;
            setRetryAt(Date.now() + ev.seconds * 1000);
            dispatch({ type: "failed", code: "rate_limited" });
            continue;
          }
          finished ||= ev.type === "end" || ev.type === "error";
          dispatch(
            ev.type === "source" || ev.type === "funnel" || ev.type === "promo"
              ? ev
              : { type: "event", event: ev }
          );
        }
        if (!finished) {
          // Stream cortado sem end/error: sem isto o status ficaria "streaming" e travaria o campo.
          dispatch({ type: "failed", code: "network" });
          return;
        }
        // O servidor decide quando o teste único acabou: relê o estado depois de cada resposta.
        await load();
      } catch {
        if (!ctl.signal.aborted) {
          dispatch({ type: "failed", code: "network" });
        }
      }
    },
    [client, load]
  );

  const exhausted = state.quota !== null && state.quota.used >= state.quota.limit;
  const trialUsed = state.access?.trial?.used === true;
  // Só a cota mensal bloqueia até renovar; o teto técnico (minuto/dia) vira erro com "tentar de novo".
  const blocked = exhausted || trialUsed || state.errorCode === MONTHLY_QUOTA_ERROR_CODE;
  const resetsAt = state.quota?.resetsAt;
  // Bloqueado pela cota: relê quando ela renova e quando a aba volta ao foco (plano trocado em outro lugar).
  useEffect(() => {
    if (!blocked) {
      return;
    }
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    const wait = resetsAt ? Date.parse(resetsAt) - Date.now() : NaN;
    // Relógio do navegador adiantado: a leitura pode chegar antes da renovação no servidor e devolver o mesmo
    // estado; `reload` muda e o efeito rearma o timer (a cada minuto depois do resetsAt) enquanto seguir bloqueado.
    // shortcut: ignora renovação a mais de 24h (setTimeout estoura em ~24,8 dias); sem resetsAt só o foco relê.
    const delay = wait > 0 ? wait : RECHECK_MS;
    const timer =
      wait <= MAX_WAIT_MS
        ? setTimeout(() => void load().then(() => setReload((n) => n + 1)), delay)
        : undefined;
    return () => {
      window.removeEventListener("focus", onFocus);
      clearTimeout(timer);
    };
  }, [blocked, resetsAt, load, reload]);
  const busy = state.status === "thinking" || state.status === "streaming";

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim().slice(0, CHAT_MAX_MESSAGE_LENGTH);
      if (!text || busy || exhausted || trialUsed || (retryAt !== null && Date.now() < retryAt)) {
        return;
      }
      counter.current += 1;
      dispatch({ type: "send", id: `u-${counter.current}`, text });
      void run(text);
    },
    [busy, exhausted, trialUsed, retryAt, run]
  );

  const retry = useCallback(() => {
    if (!state.lastUserText || busy) {
      return;
    }
    dispatch({ type: "retry" });
    void run(state.lastUserText);
  }, [state.lastUserText, busy, run]);

  const decide = useCallback(
    async (actionId: string, decision: "confirm" | "cancel") => {
      dispatch({ type: "action_status", actionId, status: "confirming" });
      try {
        await client.confirm(actionId, decision);
        dispatch({
          type: "action_status",
          actionId,
          status: decision === "confirm" ? "confirmed" : "cancelled",
        });
      } catch {
        dispatch({ type: "action_status", actionId, status: "failed" });
      }
    },
    [client]
  );

  const undo = useCallback(
    async (actionId: string) => {
      dispatch({ type: "action_status", actionId, status: "undoing" });
      try {
        await client.undo(actionId);
        dispatch({ type: "action_status", actionId, status: "undone" });
      } catch {
        // Falhou desfazer: a ação continua valendo, então volta para "confirmada" e o cartão avisa.
        dispatch({ type: "action_status", actionId, status: "confirmed" });
        setUndoFailed(actionId);
      }
    },
    [client]
  );

  const publish = useCallback(
    (promoId: string, ids: string[], mode: "now" | "schedule", text: string) =>
      client.publish(promoId, ids, mode, text),
    [client]
  );

  const reset = useCallback(() => {
    client.resetConversation?.();
    abort.current?.abort();
    setRetryAt(null);
    setUndoFailed(null);
    dispatch({ type: "reset" });
  }, [client]);

  const rate = useCallback(
    (id: string, feedback: ChatFeedback) => {
      dispatch({ type: "feedback", id, value: feedback.value });
      void client.feedback(id, feedback).catch(() => {});
    },
    [client]
  );

  return {
    canConfirm: client.canConfirm,
    state,
    retryAt,
    reset,
    busy,
    exhausted,
    trialUsed,
    send,
    retry,
    decide,
    undo,
    undoFailed,
    publish,
    rate,
  };
}
