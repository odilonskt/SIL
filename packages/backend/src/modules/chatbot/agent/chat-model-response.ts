import { z } from 'zod';

/**
 * Formato aceito das parts do modelo (a saída do modelo é não confiável: revalidada com Zod antes de qualquer uso).
 * Aberto de propósito (`looseObject`): campos como `thoughtSignature` ficam no objeto original, que volta
 * ao histórico verbatim em function calling.
 */
const functionCallSchema = z.looseObject({
  id: z.string().max(200).optional(),
  name: z.string().min(1).max(100),
  args: z.record(z.string(), z.unknown()).optional(),
});

const partSchema = z
  .looseObject({
    text: z.string().optional(),
    thought: z.boolean().optional(),
    thoughtSignature: z.string().optional(),
    functionCall: functionCallSchema.optional(),
  })
  .refine(
    (part) =>
      part.text !== undefined ||
      part.functionCall !== undefined ||
      part.thoughtSignature !== undefined,
    { message: 'part sem text, functionCall ou thoughtSignature' },
  );

export const modelPartsSchema = z.array(partSchema).max(32);

export type ModelPart = z.infer<typeof partSchema>;
