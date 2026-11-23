import * as z from "zod";

export const APPROVAL_MODES = ["AUTOMATIC", "SEMI_AUTOMATIC", "MANUAL"] as const;
export const TIERS = ["FREE", "STARTER", "PRO", "BUSINESS", "ENTERPRISE"] as const;

/** Campos numéricos vêm como texto do `<input>`; vazio vale "sem filtro" nos opcionais. */
function optionalNumber(label: string, min: number, max?: number) {
  const range = max === undefined ? "" : ` (${String(min)} a ${String(max)})`;
  return z.string().refine(
    (v) => {
      if (v.trim() === "") {
        return true;
      }
      const n = Number(v);
      return Number.isFinite(n) && n >= min && (max === undefined || n <= max);
    },
    { message: `${label}: valor fora do limite${range}` }
  );
}

/** Limites iguais aos do DTO do backend (`dto/bot-template.dto.ts`). */
export const botTemplateSchema = z.object({
  name: z.string().trim().min(1, "Dê um nome ao bot").max(120, "Nome com até 120 caracteres"),
  description: z.string().max(1000, "Descrição com até 1000 caracteres"),
  body: z.string().trim().min(1, "Escreva o texto").max(4000, "Texto com até 4000 caracteres"),
  categoryIds: z.array(z.string()).min(1, "Escolha ao menos uma categoria"),
  platforms: z.array(z.string()).min(1, "Escolha ao menos uma plataforma"),
  minTier: z.enum(TIERS),
  ownerUserId: z.string(),
  intervalMinutes: z
    .string()
    .refine((v) => /^\d+$/.test(v) && Number(v) >= 5, "O intervalo mínimo é de 5 minutos"),
  approvalMode: z.enum(APPROVAL_MODES),
  minPrice: optionalNumber("Preço mínimo", 0.01),
  maxPrice: optionalNumber("Preço máximo", 0.01),
  minDiscountPercent: optionalNumber("Desconto mínimo", 0, 100),
  minRating: optionalNumber("Nota mínima", 0, 5),
  repeatCooldownHours: z
    .string()
    .refine(
      (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 720,
      "Repetição: 1 a 720 horas"
    ),
  isActive: z.boolean(),
});

export type BotTemplateFormData = z.infer<typeof botTemplateSchema>;
