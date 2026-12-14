import { CHAT_TOOLS, CHAT_TOOL_NAMES } from '../contract';
import type { GeminiFunctionDeclaration } from '../../shared/ai/gemini.client';
import { isActTool, type ChatTool } from './chat-tool';
import {
  findForbiddenProperties,
  rawParamsJsonSchema,
  toFunctionDeclaration,
} from './tool-declaration';

const MAX_DESCRIPTION_CHARS = 300;

/**
 * Registry das ferramentas com implementação (BR-CHAT-002). Só o que está aqui é exposto ao modelo; o que
 * está na allowlist do contrato mas não tem implementação não aparece nas `functionDeclarations`.
 * Um erro de registro é erro de programação: lança na construção, nunca em tempo de execução do chat.
 */
export class ChatToolRegistry {
  private readonly tools = new Map<string, ChatTool>();

  constructor(tools: readonly ChatTool[]) {
    for (const tool of tools) this.register(tool);
  }

  private register(tool: ChatTool): void {
    const contract = (CHAT_TOOLS as Record<string, (typeof CHAT_TOOLS)[keyof typeof CHAT_TOOLS]>)[
      tool.name
    ];
    if (!contract || !CHAT_TOOL_NAMES.includes(tool.name)) {
      throw new Error(`ferramenta fora da allowlist do contrato: ${String(tool.name)}`);
    }
    if (this.tools.has(tool.name)) throw new Error(`ferramenta duplicada: ${tool.name}`);
    if (tool.effect !== contract.effect) {
      throw new Error(`efeito de ${tool.name} difere do contrato`);
    }
    if (!tool.description.trim() || tool.description.length > MAX_DESCRIPTION_CHARS) {
      throw new Error(`descricao de ${tool.name} vazia ou longa demais`);
    }
    if (!Number.isInteger(tool.costWeight) || tool.costWeight < 1) {
      throw new Error(`costWeight de ${tool.name} deve ser inteiro >= 1`);
    }
    if (isActTool(tool)) {
      if ('execute' in tool || 'output' in tool) {
        throw new Error(`ferramenta act ${tool.name} nao executa: so cria acao pendente`);
      }
    } else if (typeof tool.execute !== 'function' || !tool.output) {
      throw new Error(`ferramenta ${tool.name} sem execute/output`);
    }

    const schema = rawParamsJsonSchema(tool.params);
    if (schema.additionalProperties !== false) {
      throw new Error(`params de ${tool.name} deve ser estrito (.strict())`);
    }
    if (findForbiddenProperties(schema).length > 0) {
      throw new Error(`params de ${tool.name} declara userId, e-mail ou segredo`);
    }
    if (JSON.stringify(schema) !== JSON.stringify(rawParamsJsonSchema(contract.params))) {
      throw new Error(`params de ${tool.name} difere do contrato`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): ChatTool | undefined {
    return this.tools.get(name);
  }

  get size(): number {
    return this.tools.size;
  }

  /** Declarações enviadas ao Gemini; vazio só se nenhuma ferramenta foi registrada (o modelo então não recebe `tools`). */
  declarations(): GeminiFunctionDeclaration[] {
    return [...this.tools.values()].map(toFunctionDeclaration);
  }
}
