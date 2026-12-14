import { randomUUID } from 'node:crypto';
import type { ChatToolName } from '../../contract';
import { PendingActionStore } from '../chat-ports';

export interface InMemoryPendingAction {
  actionId: string;
  userId: string;
  tool: ChatToolName;
  params: Record<string, unknown>;
}

/** Só para teste: nada persiste nem confirma (a persistência real é do #886). */
export class InMemoryPendingActionStore extends PendingActionStore {
  readonly actions: InMemoryPendingAction[] = [];

  create(userId: string, tool: ChatToolName, params: Record<string, unknown>): Promise<string> {
    const actionId = randomUUID();
    this.actions.push({ actionId, userId, tool, params });
    return Promise.resolve(actionId);
  }
}
