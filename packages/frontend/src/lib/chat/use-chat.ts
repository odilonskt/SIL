"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { getChatClient, type ChatClient } from "./client";
import { CHAT_MAX_MESSAGE_LENGTH, QUOTA_ERROR_CODE, type ChatFeedback } from "./contract";
import { chatReducer, initialChatState } from "./reducer";

const MAX_WAIT_MS = 24 * 3_600_000;

export function useChat(client: ChatClient = getChatClient()) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const abort = useRef<AbortController | null>(null);
  const counter = useRef(0);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [undoFailed, setUndoFailed] = useState<string | null>(null);

  const load = useCallback(
    () =>
      void client.state().then(
        ({ quota, access }) => {
          dispatch({ type: "quota", quota });
          dispatch({ type: "access", access });
        },
        () => {}
      ),
    [client]
  );

  useEffect(() => {
    load();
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
        const next = await client.state().catch(() => undefined);
        if (next !== undefined) {
          dispatch({ type: "quota", quota: next.quota });
          dispatch({ type: "access", access: next.access });
        }
      } catch {
        if (!ctl.signal.aborted) {
          dispatch({ type: "failed", code: "network" });
        }
      }
    },
    [client]
  );

  const exhausted = state.quota !== null && state.quota.used >= state.quota.limit;
  const trialUsed = state.access?.trial?.used === true;
  const blocked = exhausted || trialUsed || state.errorCode === QUOTA_ERROR_CODE;
  const resetsAt = state.quota?.resetsAt;
  // Bloqueado pela cota: relê quando ela renova e quando a aba volta ao foco (plano trocado em outro lugar).
  useEffect(() => {
    if (!blocked) {
      return;
    }
    window.addEventListener("focus", load);
    const wait = resetsAt ? Date.parse(resetsAt) - Date.now() : NaN;
    // shortcut: ignora renovação a mais de 24h (setTimeout estoura em ~24,8 dias); sem resetsAt só o foco relê.
    const timer = wait <= MAX_WAIT_MS ? setTimeout(load, Math.max(0, wait)) : undefined;
    return () => {
      window.removeEventListener("focus", load);
      clearTimeout(timer);
    };
  }, [blocked, resetsAt, load]);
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
