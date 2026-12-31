/**
 * Consentimento de cookies não essenciais (LGPD art. 7, I e 8): análise de uso (Microsoft Clarity, Google Analytics) e publicidade, separadas.
 * Guardado no navegador da pessoa; sem decisão, nada não essencial roda. Mudança avisa a página por evento.
 */
export const CONSENT_STORAGE_KEY = "sil:consent:v1";
export const CONSENT_CHANGED_EVENT = "sil:consent-changed";
/** Reabre o aviso de cookies (link "Privacidade e cookies"). */
export const CONSENT_OPEN_EVENT = "sil:consent-open";

export interface ConsentDecision {
  analytics: boolean;
  /** Publicidade. Ausente = nunca perguntado: a decisão antiga (só análise) não vale para anúncios. */
  ads?: boolean;
  /** O aviso respondido já citava o Google Analytics. Ausente = o "sim" antigo não vale para o GA. */
  ga?: boolean;
  decidedAt: string;
}

export function readConsent(): ConsentDecision | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as ConsentDecision).analytics === "boolean" &&
      typeof (parsed as ConsentDecision).decidedAt === "string"
    ) {
      return parsed as ConsentDecision;
    }
    return null;
  } catch {
    // Sem storage (modo privado, cota) ou valor corrompido: vale "sem decisão", nada não essencial roda.
    return null;
  }
}

export function saveConsent(analytics: boolean, ads?: boolean, ga?: boolean): ConsentDecision {
  const decision: ConsentDecision = {
    analytics,
    ...(ads === undefined ? {} : { ads }),
    ...(ga === undefined ? {} : { ga }),
    decidedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(decision));
  } catch {
    // Sem storage a decisão vale só nesta página; o aviso volta na próxima visita.
  }
  window.dispatchEvent(
    new CustomEvent<ConsentDecision>(CONSENT_CHANGED_EVENT, { detail: decision })
  );
  return decision;
}

export function openConsentPreferences(): void {
  window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));
}
