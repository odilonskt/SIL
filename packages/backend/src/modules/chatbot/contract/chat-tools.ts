import { z } from 'zod';

/**
 * Allowlist de ferramentas (BR-CHAT-002, BR-CHAT-004). O dono vem da sessão:
 * nenhum schema declara userId (BR-CHAT-003). Nova ferramenta = nova entrada.
 */
export const TOOL_EFFECTS = ['read', 'propose', 'act'] as const;
export type ToolEffect = (typeof TOOL_EFFECTS)[number];

export interface ToolDefinition {
  effect: ToolEffect;
  params: z.ZodObject;
}

const id = z.uuid();

export const CHAT_TOOLS = {
  pesquisar_produto: {
    effect: 'read',
    params: z
      .object({
        query: z.string().trim().min(1).max(200),
        marketplace: z.string().min(1).max(50).optional(),
      })
      .strict(),
  },
  tendencias_mercado: {
    effect: 'read',
    params: z.object({ category: z.string().min(1).max(100).optional() }).strict(),
  },
  // Contagem por loja das ofertas que chegaram aos monitores do usuário (grupos e páginas), sem texto de terceiros.
  ofertas_dos_monitores: {
    effect: 'read',
    params: z.object({ days: z.number().int().min(1).max(30).optional() }).strict(),
  },
  // Ids e prévia curta dos rascunhos do usuário (DRAFT), para o modelo propor `agendar_post` com um id real (#886).
  listar_rascunhos: {
    effect: 'read',
    params: z.object({}).strict(),
  },
  // Produtos dos links de afiliado do próprio usuário (id + nome curto).
  listar_meus_produtos: {
    effect: 'read',
    params: z.object({}).strict(),
  },
  gerar_anuncio: {
    effect: 'propose',
    params: z.object({ productId: id }).strict(),
  },
  abrir_no_canvas: {
    effect: 'propose',
    params: z.object({ productId: id }).strict(),
  },
  // Só cria uma ação pendente; a confirmação é do usuário (#886).
  agendar_post: {
    effect: 'act',
    params: z.object({ postId: id, scheduledAt: z.iso.datetime({ offset: true }) }).strict(),
  },
} as const satisfies Record<string, ToolDefinition>;

export type ChatToolName = keyof typeof CHAT_TOOLS;
export const CHAT_TOOL_NAMES = Object.keys(CHAT_TOOLS) as ChatToolName[];

export const chatToolNameSchema = z.enum(CHAT_TOOL_NAMES as [ChatToolName, ...ChatToolName[]]);

/** Valida `params` contra o schema da ferramenta, reportando os problemas sob `basePath`. */
export function refineToolParams(
  name: ChatToolName,
  params: unknown,
  ctx: z.RefinementCtx,
  basePath: (string | number)[],
): void {
  const result = CHAT_TOOLS[name].params.safeParse(params);
  if (!result.success) {
    for (const issue of result.error.issues) {
      ctx.addIssue({ ...issue, path: [...basePath, ...issue.path] });
    }
  }
}

/** Valida uma chamada `{ name, params }` contra o schema da ferramenta; desconhecida é recusada. */
export const chatToolCallSchema = z
  .object({ name: chatToolNameSchema, params: z.record(z.string(), z.unknown()) })
  .strict()
  .superRefine((call, ctx) => refineToolParams(call.name, call.params, ctx, ['params']));

export type ChatToolCall = z.infer<typeof chatToolCallSchema>;
