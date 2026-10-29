export const passwordRequirements = [
  { id: "length", label: "Pelo menos 8 caracteres" },
  { id: "uppercase", label: "Pelo menos uma letra maiúscula" },
  { id: "lowercase", label: "Pelo menos uma letra minúscula" },
  { id: "number", label: "Pelo menos um número" },
  { id: "special", label: "Pelo menos um caractere especial" },
] as const;

export function checkPasswordStrength(password: string): number {
  let score = 0;
  // sonarjs/null-dereference misfires on plain, non-nullable `string`
  // parameters piped through length/regex checks here.

  if (password.length >= 8) {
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
  return score;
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
    return "bg-amber-500";
  }
  return "bg-emerald-500";
}
