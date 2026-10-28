import * as z from "zod";

const optionalPositiveNumber = z
  .string()
  .optional()
  .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), "Deve ser um número válido");

export const wizardSchema = z.object({
  connectionId: z.string().min(1, "Selecione um canal"),
  productIds: z.array(z.string()).min(1, "Selecione pelo menos um produto"),
  templateId: z.string().min(1, "Selecione um template"),
  name: z.string().min(1, "Dê um nome pra essa automação"),
  intervalMinutes: z
    .string()
    .refine((v) => !Number.isNaN(Number(v)) && Number(v) >= 5, "Mínimo de 5 minutos"),
  approvalMode: z.enum(["AUTOMATIC", "SEMI_AUTOMATIC", "MANUAL"]),
  minPrice: optionalPositiveNumber,
  maxPrice: optionalPositiveNumber,
  minDiscountPercent: optionalPositiveNumber,
  minRating: optionalPositiveNumber,
});

export type WizardFormData = z.infer<typeof wizardSchema>;

export const STEP_FIELDS: (keyof WizardFormData)[][] = [
  ["connectionId"],
  ["productIds"],
  ["templateId"],
  ["name", "intervalMinutes", "approvalMode"],
  [],
];

export const STEP_TITLES = ["Canal", "Produtos", "Conteúdo", "Programação", "Revisão"];
