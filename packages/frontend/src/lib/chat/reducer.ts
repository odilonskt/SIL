import type { ChatAccess, ChatQuota, ChatSource, ChatStreamEvent, ChatToolName } from "./contract";

export interface ProposedAction {
  actionId: string;
  tool: ChatToolName;
  params: Record<string, unknown>;
  status: "pending" | "confirming" | "confirmed" | "cancelled" | "failed";
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources: ChatSource[];
  /** Passos/ferramentas em uso nesta resposta (#903). */
  steps: { name: ChatToolName; status: "started" | "done" }[];
  actions: ProposedAction[];
  feedback?: "up" | "down";
}

export type ChatStatus = "idle" | "thinking" | "streaming" | "error";

export interface ChatState {
  turns: ChatTurn[];
  status: ChatStatus;
  /** Código do erro (nunca texto bruto do servidor). */
  errorCode: string | null;
  quota: ChatQuota | null;
  access: ChatAccess | null;
  lastUserText: string | null;
}

export const initialChatState: ChatState = {
  turns: [],
  status: "idle",
  errorCode: null,
  quota: null,
  access: null,
  lastUserText: null,
};

export type ChatAction =
  | { type: "quota"; quota: ChatQuota | null }
  | { type: "access"; access: ChatAccess | null }
  | { type: "reset" }
  | { type: "send"; id: string; text: string }
  | { type: "event"; event: ChatStreamEvent }
  | { type: "failed"; code: string }
  | { type: "retry" }
  | { type: "action_status"; actionId: string; status: ProposedAction["status"] }
  | { type: "feedback"; id: string; value: "up" | "down" }
  | { type: "source"; source: ChatSource };

const lastIsAssistant = (s: ChatState) => s.turns.at(-1)?.role === "assistant";

function patchLast(s: ChatState, fn: (t: ChatTurn) => ChatTurn): ChatState {
  const turns = [...s.turns];
  turns[turns.length - 1] = fn(turns[turns.length - 1]);
  return { ...s, turns };
}

export function chatReducer(state: ChatState, a: ChatAction): ChatState {
  switch (a.type) {
    case "quota":
      return { ...state, quota: a.quota };
    case "reset":
      return { ...initialChatState, quota: state.quota, access: state.access };
    case "access":
      return { ...state, access: a.access };
    case "send":
      return {
        ...state,
        status: "thinking",
        errorCode: null,
        lastUserText: a.text,
        turns: [
          ...state.turns,
          { id: a.id, role: "user", text: a.text, sources: [], steps: [], actions: [] },
        ],
      };
    case "retry":
      // Tira a resposta parcial para o servidor responder de novo à mesma pergunta.
      return {
        ...state,
        status: "thinking",
        errorCode: null,
        turns: lastIsAssistant(state) ? state.turns.slice(0, -1) : state.turns,
      };
    case "failed":
      return { ...state, status: "error", errorCode: a.code };
    case "action_status":
      return {
        ...state,
        turns: state.turns.map((t) => ({
          ...t,
          actions: t.actions.map((x) =>
            x.actionId === a.actionId ? { ...x, status: a.status } : x
          ),
        })),
      };
    case "feedback":
      return {
        ...state,
        turns: state.turns.map((t) => (t.id === a.id ? { ...t, feedback: a.value } : t)),
      };
    case "source":
      return lastIsAssistant(state)
        ? patchLast(state, (t) => ({ ...t, sources: [...t.sources, a.source] }))
        : state;
    case "event":
      return applyEvent(state, a.event);
  }
}

function applyEvent(state: ChatState, ev: ChatStreamEvent): ChatState {
  if (ev.type === "end") {
    const quota = state.quota && { ...state.quota, used: state.quota.used + 1 };
    return { ...state, status: "idle", quota };
  }
  if (ev.type === "error") {
    return { ...state, status: "error", errorCode: ev.code };
  }

  const base = lastIsAssistant(state)
    ? state
    : {
        ...state,
        turns: [
          ...state.turns,
          {
            id: `a-${state.turns.length}`,
            role: "assistant" as const,
            text: "",
            sources: [],
            steps: [],
            actions: [],
          },
        ],
      };
  const next = { ...base, status: "streaming" as const };
  switch (ev.type) {
    case "text":
      return patchLast(next, (t) => ({ ...t, text: t.text + ev.delta }));
    case "tool":
      return patchLast(next, (t) => {
        const i = t.steps.findIndex((s) => s.name === ev.name && s.status === "started");
        const steps =
          ev.status === "done" && i >= 0
            ? t.steps.map((s, j) => (j === i ? { ...s, status: "done" as const } : s))
            : [...t.steps, { name: ev.name, status: ev.status }];
        return { ...t, steps };
      });
    case "proposed_action":
      return patchLast(next, (t) => ({
        ...t,
        actions: [
          ...t.actions,
          { actionId: ev.actionId, tool: ev.tool, params: ev.params, status: "pending" },
        ],
      }));
  }
}
