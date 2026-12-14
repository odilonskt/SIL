// US$ por 1 milhão de tokens (Gemini API, plano pago Standard), lidos em aistudio.google.com/docs/pricing
// em 2026-12-04 (skill ia-docs, references/custo-limites.md). Saída inclui thinking.
export interface ModelPrice {
  inputUsdPerMTok: number;
  outputUsdPerMTok: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  'gemini-3.5-flash-lite': { inputUsdPerMTok: 0.3, outputUsdPerMTok: 2.5 },
  'gemini-3.1-flash-lite': { inputUsdPerMTok: 0.25, outputUsdPerMTok: 1.5 },
  'gemini-2.5-flash-lite': { inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.4 },
};

// shortcut: preço dos demais modelos (ex.: flash/pro) não verificado; cai no mais caro da tabela acima
// (3.5 flash-lite). Um modelo Pro seria mais caro que isso: adicione a linha antes de configurá-lo.
export const FALLBACK_PRICE: ModelPrice = MODEL_PRICES['gemini-3.5-flash-lite'];

export function priceFor(model: string): ModelPrice {
  return MODEL_PRICES[model] ?? FALLBACK_PRICE;
}

export function costUsd(model: string, promptTokens: number, outputTokens: number): number {
  const p = priceFor(model);
  return (promptTokens * p.inputUsdPerMTok + outputTokens * p.outputUsdPerMTok) / 1_000_000;
}
