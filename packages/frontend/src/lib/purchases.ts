export interface PurchasePayment {
  id: string;
  status: string;
  amount: number;
  createdAt: string;
}

const PURCHASE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Compras ainda não contadas por um destino (`key`): só pagamento que a API mostra confirmado, recente, e uma única
 * vez por transação neste navegador.
 */
export function takeNewPurchases(key: string, payments: PurchasePayment[]): PurchasePayment[] {
  let done: string[] = [];
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    done = Array.isArray(stored) ? (stored as string[]) : [];
  } catch {
    // valor corrompido: recomeça
  }
  const fresh: PurchasePayment[] = [];
  for (const payment of payments) {
    const recent = Date.now() - Date.parse(payment.createdAt) < PURCHASE_WINDOW_MS;
    if (payment.status !== "CONFIRMED" || !recent || done.includes(payment.id)) {
      continue;
    }
    done = [payment.id, ...done].slice(0, 50);
    // Grava antes de enviar: sem storage, é melhor não contar do que contar a cada visita.
    try {
      window.localStorage.setItem(key, JSON.stringify(done));
    } catch {
      break;
    }
    fresh.push(payment);
  }
  return fresh;
}
