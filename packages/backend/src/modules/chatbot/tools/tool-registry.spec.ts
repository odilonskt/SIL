import { z } from 'zod';
import { fakeActTool, fakeProposeTool, fakeReadTool } from '../agent/testing/chat-agent.test-utils';
import { CHAT_TOOLS } from '../contract';
import { ChatToolRegistry, DEFAULT_CHAT_TOOLS, toFunctionParameters } from './index';

describe('ChatToolRegistry', () => {
  it('registry padrão não tem ferramenta real: nenhuma declaração', () => {
    const registry = new ChatToolRegistry(DEFAULT_CHAT_TOOLS);
    expect(DEFAULT_CHAT_TOOLS).toHaveLength(0);
    expect(registry.declarations()).toEqual([]);
  });

  it('só expõe as registradas, não toda a allowlist do contrato', () => {
    const registry = new ChatToolRegistry([fakeReadTool(), fakeProposeTool(), fakeActTool()]);
    expect(registry.declarations().map((d) => d.name)).toEqual([
      'pesquisar_produto',
      'gerar_anuncio',
      'agendar_post',
    ]);
    expect(registry.get('abrir_no_canvas')).toBeUndefined();
    expect(registry.get('__proto__')).toBeUndefined();
  });

  it('recusa nome fora da allowlist', () => {
    const tool = { ...fakeReadTool(), name: 'apagar_tudo' as never };
    expect(() => new ChatToolRegistry([tool])).toThrow(/allowlist/);
  });

  it('recusa efeito diferente do contrato', () => {
    const tool = { ...fakeReadTool(), effect: 'propose' as const };
    expect(() => new ChatToolRegistry([tool])).toThrow(/efeito/);
  });

  it('recusa duplicada', () => {
    expect(() => new ChatToolRegistry([fakeReadTool(), fakeReadTool()])).toThrow(/duplicada/);
  });

  it('recusa params que declaram userId, e-mail ou segredo', () => {
    const tool = {
      ...fakeReadTool(),
      params: z.object({ query: z.string(), userId: z.string() }).strict(),
    };
    expect(() => new ChatToolRegistry([tool])).toThrow(/userId, e-mail ou segredo/);
  });

  it('recusa params não estrito', () => {
    const tool = { ...fakeReadTool(), params: z.object({ query: z.string() }) };
    expect(() => new ChatToolRegistry([tool])).toThrow(/estrito/);
  });

  it('recusa params que diferem do contrato', () => {
    const tool = { ...fakeReadTool(), params: z.object({ q: z.string() }).strict() };
    expect(() => new ChatToolRegistry([tool])).toThrow(/contrato/);
  });

  it('act não pode ter execute', () => {
    const tool = { ...fakeActTool(), execute: async () => ({}) };
    expect(() => new ChatToolRegistry([tool as never])).toThrow(/nao executa/);
  });

  it('read sem output é recusada', () => {
    const tool = { ...fakeReadTool(), output: undefined as never };
    expect(() => new ChatToolRegistry([tool])).toThrow(/execute\/output/);
  });
});

describe('toFunctionParameters', () => {
  it('sem $schema, additionalProperties, pattern nem format que o Gemini rejeita', () => {
    const json = JSON.stringify(toFunctionParameters(CHAT_TOOLS.agendar_post.params));
    expect(json).not.toMatch(/\$schema|additionalProperties|pattern/);
    expect(json).not.toContain('"uuid"');
    expect(json).toContain('"date-time"');
  });

  it('objeto sem propriedades fica sem parameters', () => {
    expect(toFunctionParameters(z.object({}).strict())).toBeUndefined();
  });

  it('const vira enum', () => {
    const out = toFunctionParameters(z.object({ k: z.literal('a') }).strict());
    expect(out).toMatchObject({ properties: { k: { enum: ['a'] } } });
  });
});
