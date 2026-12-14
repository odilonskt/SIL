import { z } from 'zod';
import { FUNNEL_STAGES, FUNNEL_STAGE_SOURCES, type FunnelStage } from '../contract/funnel-stage';

/** Nichos iniciais (decisão do dono, 2026-12-11). Chave sem acento; o rótulo para o usuário fica em `label`. */
export const FUNNEL_NICHES = ['casa', 'beleza', 'eletronicos'] as const;
export type FunnelNiche = (typeof FUNNEL_NICHES)[number];

/** Rótulo obrigatório em todo texto-modelo (BR-CHAT-020): ele ilustra, não é dado nem resultado. */
export const FUNNEL_EXAMPLE_LABEL = 'Exemplo';

/** Variáveis que o agente preenche com dado da ferramenta; qualquer outra chave é recusada. */
export const FUNNEL_TEMPLATE_VARIABLES = ['produto', 'beneficio', 'link', 'grupo'] as const;

/**
 * Texto-modelo sem número, sem `%`, sem promessa de venda, comissão, ganho ou resultado (BR-CHAT-007 e BR-CHAT-020).
 * shortcut: lista de radicais em pt-BR, não um classificador; ampliar quando o eval do prompt achar um caso novo.
 */
const FORBIDDEN_FUNNEL_TEXT: readonly { reason: string; pattern: RegExp }[] = [
  { reason: 'número', pattern: /\d/ },
  { reason: 'porcentagem', pattern: /%|por\s*cento|percentual/i },
  {
    reason: 'número por extenso',
    pattern: /(?<![\p{L}])(mil|milh\p{L}*|dobro|triplo|d[uú]zia)(?![\p{L}])/iu,
  },
  {
    reason: 'promessa',
    pattern:
      /garant|comiss|lucr|ganh[eao]|renda|fatur|enriquec|dinheiro|sem\s+risco|resultado|convers|vend[ae]s?\s+(certa|f[aá]cil|r[aá]pid|alta|em\s+massa)|vai\s+vender|vend(?:er|a)s?\s+(muito|mais)/i,
  },
];

/** Devolve o motivo da primeira regra violada, ou `null` se o texto é aceitável. */
export function findForbiddenFunnelText(text: string): string | null {
  return FORBIDDEN_FUNNEL_TEXT.find(({ pattern }) => pattern.test(text))?.reason ?? null;
}

const safeText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((t) => findForbiddenFunnelText(t) === null, {
      message: 'texto com número, porcentagem ou promessa (BR-CHAT-020)',
    });

const availableStageSchema = z
  .object({
    available: z.literal(true),
    title: safeText(80),
    /** Começa com o rótulo "Exemplo" e só usa as variáveis permitidas. */
    template: safeText(600)
      .refine((t) => t.startsWith(`${FUNNEL_EXAMPLE_LABEL}:`), {
        message: `template deve começar com "${FUNNEL_EXAMPLE_LABEL}:"`,
      })
      .refine(
        (t) =>
          [...t.matchAll(/\{([^{}]*)\}/g)].every(([, name]) =>
            (FUNNEL_TEMPLATE_VARIABLES as readonly string[]).includes(name ?? ''),
          ) && !/[{}]/.test(t.replace(/\{[^{}]*\}/g, '')),
        { message: 'variável de template desconhecida' },
      ),
    checklist: z.array(safeText(160)).min(1).max(6),
  })
  .strict();

/** Etapa sem fonte de dado (hoje `arte_criada`, até o #849): sem texto, nunca com dado inventado. */
const unavailableStageSchema = z
  .object({ available: z.literal(false), title: safeText(80) })
  .strict();

export const funnelStageContentSchema = z.discriminatedUnion('available', [
  availableStageSchema,
  unavailableStageSchema,
]);

export const nicheFunnelSchema = z
  .object({
    niche: z.enum(FUNNEL_NICHES),
    /** Muda quando o texto muda; vai para o log, como a versão do prompt. */
    version: z.string().regex(/^niche-funnel-[a-z]+-v\d+$/),
    label: safeText(40),
    exampleLabel: z.literal(FUNNEL_EXAMPLE_LABEL),
    stages: z
      .object(
        Object.fromEntries(FUNNEL_STAGES.map((s) => [s, funnelStageContentSchema])) as Record<
          FunnelStage,
          typeof funnelStageContentSchema
        >,
      )
      .strict(),
  })
  .strict()
  .superRefine((funnel, ctx) => {
    for (const stage of FUNNEL_STAGES) {
      // A disponibilidade vem do contrato (#859): quando o #849 der fonte à arte, o funil passa a exigir o texto.
      const hasSource = FUNNEL_STAGE_SOURCES[stage] !== null;
      if (funnel.stages[stage].available !== hasSource) {
        ctx.addIssue({
          code: 'custom',
          path: ['stages', stage, 'available'],
          message: hasSource
            ? 'etapa com fonte precisa de conteúdo'
            : 'etapa sem fonte não recebe conteúdo',
        });
      }
    }
  });

export type NicheFunnel = z.infer<typeof nicheFunnelSchema>;
export type NicheFunnelInput = z.input<typeof nicheFunnelSchema>;
