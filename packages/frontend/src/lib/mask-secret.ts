/** Máscara para mostrar uma chave já salva: só os 4 últimos caracteres, e só se a chave for longa o bastante. */
export function maskSecret(value: string): string {
  const trimmed = value.trim();
  return trimmed.length >= 12 ? `••••${trimmed.slice(-4)}` : "••••";
}
