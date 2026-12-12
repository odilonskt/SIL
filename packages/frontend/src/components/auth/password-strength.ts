export const passwordRequirements = [
  { id: "length", label: "Pelo menos 10 caracteres" },
  { id: "uppercase", label: "Pelo menos uma letra maiúscula" },
  { id: "lowercase", label: "Pelo menos uma letra minúscula" },
  { id: "number", label: "Pelo menos um número" },
  { id: "special", label: "Pelo menos um caractere especial" },
] as const;

export function checkPasswordStrength(password: string): number {
  let score = 0;
  // sonarjs/null-dereference misfires on plain, non-nullable `string`
  // parameters piped through length/regex checks here.

  if (password.length >= 10) {
    score += 20;
  }
  if (/[A-Z]/.test(password)) {
    score += 20;
  }
  if (/[a-z]/.test(password)) {
    score += 20;
  }
  if (/\d/.test(password)) {
    score += 20;
  }
  if (/[!@#$%^&*]/.test(password)) {
    score += 20;
  }
  // Sem o tamanho mínimo da API a senha é recusada: a barra não pode dizer "Forte".
  return password.length >= 10 ? score : Math.min(score, 60);
}

export function getPasswordStrengthLabel(score: number): string {
  if (score < 40) {
    return "Fraca";
  }
  if (score < 80) {
    return "Média";
  }
  return "Forte";
}

export function getPasswordStrengthColor(score: number): string {
  if (score < 40) {
    return "bg-destructive";
  }
  if (score < 80) {
    return "bg-warning";
  }
  return "bg-success";
}
