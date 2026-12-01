import * as z from "zod";

export const APPROVAL_MODES = ["AUTOMATIC", "SEMI_AUTOMATIC", "MANUAL"] as const;
export const TIERS = ["FREE", "STARTER", "PRO", "BUSINESS", "ENTERPRISE"] as const;

/** Tradutor do namespace `BotTemplates.form.validation` (next-intl). */
export type ValidationTranslator = (
  key: string,
  values?: Record<string, string | number>
) => string;

/** Campos numéricos vêm como texto do `<input>`; vazio vale "sem filtro" nos opcionais. */
function optionalNumber(t: ValidationTranslator, label: string, min: number, max?: number) {
  return z.string().refine(
    (v) => {
      if (v.trim() === "") {
        return true;
      }
      const n = Number(v);
      return Number.isFinite(n) && n >= min && (max === undefined || n <= max);
    },
    {
      message:
        max === undefined
          ? t("outOfRange", { label })
          : t("outOfRangeWithLimits", { label, min, max }),
    }
  );
}

/** Limites iguais aos do DTO do backend (`dto/bot-template.dto.ts`). */
export const createBotTemplateSchema = (t: ValidationTranslator) =>
  z.object({
    name: z
      .string()
      .trim()
      .min(1, t("nameRequired"))
      .max(120, t("nameMax", { max: 120 })),
    description: z.string().max(1000, t("descriptionMax", { max: 1000 })),
    body: z
      .string()
      .trim()
      .min(1, t("bodyRequired"))
      .max(4000, t("bodyMax", { max: 4000 })),
    categoryIds: z.array(z.string()).min(1, t("categoryRequired")),
    platforms: z.array(z.string()).min(1, t("platformRequired")),
    minTier: z.enum(TIERS),
    ownerUserId: z.string(),
    intervalMinutes: z
      .string()
      .refine((v) => /^\d+$/.test(v) && Number(v) >= 5, t("intervalMin", { min: 5 })),
    approvalMode: z.enum(APPROVAL_MODES),
    minPrice: optionalNumber(t, t("labelMinPrice"), 0.01),
    maxPrice: optionalNumber(t, t("labelMaxPrice"), 0.01),
    minDiscountPercent: optionalNumber(t, t("labelMinDiscount"), 0, 100),
    minRating: optionalNumber(t, t("labelMinRating"), 0, 5),
    repeatCooldownHours: z
      .string()
      .refine(
        (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 720,
        t("cooldownRange", { min: 1, max: 720 })
      ),
    isActive: z.boolean(),
  });

export type BotTemplateFormData = z.infer<ReturnType<typeof createBotTemplateSchema>>;
