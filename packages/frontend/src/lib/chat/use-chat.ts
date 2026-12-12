"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { getChatClient, type ChatClient } from "./client";
import { CHAT_MAX_MESSAGE_LENGTH } from "./contract";
import { chatReducer, initialChatState } from "./reducer";

export function useChat(client: ChatClient = getChatClient()) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const abort = useRef<AbortController | null>(null);
  const counter = useRef(0);
  const [retryAt, setRetryAt] = useState<number | null>(null);

  useEffect(() => {
    void client.quota().then(
      (quota) => dispatch({ type: "quota", quota }),
      () => {}
    );
    void client.access().then(
      (access) => dispatch({ type: "access", access }),
      () => {}
    );
    return () => abort.current?.abort();
  }, [client]);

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
          dispatch(ev.type === "source" ? ev : { type: "event", event: ev });
        }
        if (!finished) {
          // Stream cortado sem end/error: sem isto o status ficaria "streaming" e travaria o campo.
          dispatch({ type: "failed", code: "network" });
          return;
        }
        // O servidor decide quando o teste único acabou: relê o estado depois de cada resposta.
        const quota = await client.quota().catch(() => undefined);
        if (quota !== undefined) {
          dispatch({ type: "quota", quota });
        }
        const access = await client.access().catch(() => undefined);
        if (access !== undefined) {
          dispatch({ type: "access", access });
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
  const trialUsed = state.access?.trial.used === true;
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

  const reset = useCallback(() => {
    abort.current?.abort();
    setRetryAt(null);
    dispatch({ type: "reset" });
  }, []);

  const rate = useCallback(
    (id: string, value: "up" | "down") => {
      dispatch({ type: "feedback", id, value });
      void client.feedback(id, value).catch(() => {});
    },
    [client]
  );

  return { state, retryAt, reset, busy, exhausted, trialUsed, send, retry, decide, rate };
}
