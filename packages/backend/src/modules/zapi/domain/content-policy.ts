import { createHash } from 'node:crypto';

/** Regra anti-banimento de CONTEÚDO: o mesmo texto não se repete no grupo nem se espalha por muitos grupos. */
export interface ContentPolicy {
  /** O mesmo texto não vai duas vezes ao mesmo grupo dentro desta janela. */
  duplicateWindowHours: number;
  /** O mesmo texto vai a no máximo este número de grupos DIFERENTES do mesmo número... */
  spreadMaxGroups: number;
  /** ...dentro desta janela. */
  spreadWindowMinutes: number;
}

export const DEFAULT_CONTENT_POLICY: ContentPolicy = {
  duplicateWindowHours: 24,
  spreadMaxGroups: 3,
  spreadWindowMinutes: 60,
};

export type ContentDecision =
  | { allowed: true }
  | { allowed: false; reason: 'DUPLICATE_GROUP' }
  | { allowed: false; reason: 'SPREAD_LIMIT'; waitMs: number };

/** Fatos observados: o texto já foi a este grupo na janela? E quando foi (ms) a OUTROS grupos? */
export interface ContentFacts {
  sentToThisGroup: boolean;
  otherGroupSendTimes: readonly number[];
}

/** Impressão digital do texto (nunca o texto): ignora caixa e espaços; um link diferente é outra mensagem. */
export function contentFingerprint(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  return createHash('sha256').update(normalized).digest('hex');
}

export function decideContent(
  facts: ContentFacts,
  policy: ContentPolicy,
  now: Date,
): ContentDecision {
  if (facts.sentToThisGroup) {
    return { allowed: false, reason: 'DUPLICATE_GROUP' };
  }
  const windowMs = policy.spreadWindowMinutes * 60_000;
  const recent = facts.otherGroupSendTimes
    .filter((at) => now.getTime() - at < windowMs)
    .sort((a, b) => a - b);
  if (recent.length < policy.spreadMaxGroups) {
    return { allowed: true };
  }
  // Libera quando o envio mais antigo que ainda bloqueia sair da janela.
  const blocking = recent[recent.length - policy.spreadMaxGroups];
  return { allowed: false, reason: 'SPREAD_LIMIT', waitMs: blocking + windowMs - now.getTime() };
}
