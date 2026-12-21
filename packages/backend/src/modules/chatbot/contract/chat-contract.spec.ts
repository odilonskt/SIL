import { readFileSync } from 'fs';
import { join } from 'path';
import * as contract from './index';
import {
  CHAT_MAX_MESSAGE_LENGTH,
  CHAT_TOOLS,
  FUNNEL_STAGES,
  FUNNEL_STAGE_SOURCES,
  chatMessageSchema,
  chatSourceSchema,
  chatStreamEventSchema,
  chatToolCallSchema,
  type ToolDefinition,
} from './index';

const fixture = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'conversation.fixture.json'), 'utf8'),
) as { messages: unknown[]; toolCalls: unknown[]; stream: unknown[] };

const UUID = '6f1c1a52-3b7e-4c1d-9a8e-2d5b7c9e0a11';

const msg = {
  role: 'user',
  text: 'oi',
  sources: [],
  createdAt: '2026-12-11T10:00:00.000Z',
};

describe('chat contract', () => {
  it('recusa texto acima do limite e aceita no limite', () => {
    const at = 'a'.repeat(CHAT_MAX_MESSAGE_LENGTH);
    expect(chatMessageSchema.safeParse({ ...msg, text: at }).success).toBe(true);
    expect(chatMessageSchema.safeParse({ ...msg, text: at + 'a' }).success).toBe(false);
  });

  it('recusa role system e campo desconhecido', () => {
    expect(chatMessageSchema.safeParse({ ...msg, role: 'system' }).success).toBe(false);
    expect(chatMessageSchema.safeParse({ ...msg, userId: 'u' }).success).toBe(false);
  });

  it('recusa ferramenta desconhecida, tipo errado e campo extra', () => {
    const bad = (name: string, params: unknown) =>
      chatToolCallSchema.safeParse({ name, params }).success;
    expect(bad('apagar_conta', {})).toBe(false);
    expect(bad('pesquisar_produto', { query: 1 })).toBe(false);
    expect(bad('pesquisar_produto', { query: 'a', x: 1 })).toBe(false);
    expect(bad('pesquisar_produto', { query: 'a' })).toBe(true);
  });

  it('recusa userId nos parâmetros e nenhum schema o declara', () => {
    for (const [name, tool] of Object.entries(CHAT_TOOLS)) {
      expect(Object.keys(tool.params.shape)).not.toContain('userId');
      expect(tool.params.safeParse({ userId: 'x' }).success).toBe(false);
      expect(chatToolCallSchema.safeParse({ name, params: { userId: 'x' } }).success).toBe(false);
    }
  });

  it('cada ferramenta tem um efeito e só agendar_post é act', () => {
    const acts = Object.entries(CHAT_TOOLS)
      .filter(([, t]) => t.effect === 'act')
      .map(([n]) => n);
    expect(acts).toEqual(['agendar_post']);
    expect(Object.keys(CHAT_TOOLS).sort()).toEqual([
      'abrir_no_canvas',
      'agendar_post',
      'gerar_anuncio',
      'listar_meus_produtos',
      'listar_rascunhos',
      'ofertas_dos_monitores',
      'pesquisar_produto',
      'tendencias_mercado',
    ]);
  });

  it('aceita entrada futura com a mesma forma do registro', () => {
    const future = {
      effect: 'read',
      params: CHAT_TOOLS.tendencias_mercado.params,
    } satisfies ToolDefinition;
    expect(future.params.safeParse({}).success).toBe(true);
  });

  it('declara as etapas do funil na ordem e as fontes', () => {
    expect([...FUNNEL_STAGES]).toEqual([
      'pesquisado',
      'anuncio_criado',
      'arte_criada',
      'agendado',
      'publicado',
      'com_cliques',
    ]);
    expect(FUNNEL_STAGE_SOURCES.arte_criada).toBeNull();
    expect(JSON.stringify(FUNNEL_STAGE_SOURCES)).not.toContain('imageUrl');
    expect(FUNNEL_STAGE_SOURCES.pesquisado?.[0].model).toBe('AffiliateLink');
    expect(FUNNEL_STAGE_SOURCES.anuncio_criado?.map((s) => s.model)).toEqual([
      'AiGeneration',
      'SalesPost',
    ]);
    expect(FUNNEL_STAGE_SOURCES.agendado?.[0].condition).toContain('scheduledAt');
    expect(FUNNEL_STAGE_SOURCES.publicado?.[0].model).toBe('SalesPostTarget');
    expect(FUNNEL_STAGE_SOURCES.com_cliques?.[0].model).toBe('AffiliateLinkClick');
  });

  it('valida cada evento, recusa tipo desconhecido e stack no erro', () => {
    for (const ev of fixture.stream) {
      expect(chatStreamEventSchema.safeParse(ev).success).toBe(true);
    }
    const err = { type: 'error', code: 'X', message: 'm' };
    expect(chatStreamEventSchema.safeParse(err).success).toBe(true);
    expect(chatStreamEventSchema.safeParse({ ...err, stack: 's' }).success).toBe(false);
    expect(chatStreamEventSchema.safeParse({ type: 'nope' }).success).toBe(false);
  });

  it('fonte: imageUrl só https, preço e loja com teto; campo extra recusado', () => {
    const base = { kind: 'product', id: 'a', label: 'Fone' };
    const ok = (extra: Record<string, unknown>) =>
      chatSourceSchema.safeParse({ ...base, ...extra }).success;
    expect(ok({})).toBe(true);
    expect(
      ok({ imageUrl: 'https://cf.shopee.com.br/a.jpg', price: 'R$ 49,90', store: 'Shopee' }),
    ).toBe(true);
    expect(ok({ imageUrl: 'http://x/a.jpg' })).toBe(false);
    expect(ok({ imageUrl: 'javascript:alert(1)' })).toBe(false);
    expect(ok({ imageUrl: 'data:image/png;base64,AAAA' })).toBe(false);
    expect(ok({ store: 'x'.repeat(61) })).toBe(false);
    expect(ok({ store: 'x'.repeat(60) })).toBe(true);
    expect(ok({ offerLink: 'https://x' })).toBe(false);
  });

  it('evento sources é aditivo: fechado, com 1 a 20 fontes e antes dos demais eventos antigos', () => {
    const source = { kind: 'product', id: 'a', label: 'Fone' };
    const ev = (sources: unknown[], extra = {}) =>
      chatStreamEventSchema.safeParse({ type: 'sources', sources, ...extra }).success;
    expect(ev([source])).toBe(true);
    expect(ev(Array.from({ length: 20 }, (_, i) => ({ ...source, id: String(i) })))).toBe(true);
    expect(ev(Array.from({ length: 21 }, (_, i) => ({ ...source, id: String(i) })))).toBe(false);
    expect(ev([])).toBe(false);
    expect(ev([source], { userId: 'u' })).toBe(false);
    expect(ev([{ ...source, imageUrl: 'http://x/a.jpg' }])).toBe(false);
    // Os eventos antigos seguem válidos sem mudança.
    for (const old of fixture.stream) {
      expect(chatStreamEventSchema.safeParse(old).success).toBe(true);
    }
  });

  it('fixture valida nos schemas', () => {
    for (const m of fixture.messages) {
      expect(chatMessageSchema.safeParse(m).success).toBe(true);
    }
    for (const c of fixture.toolCalls) {
      expect(chatToolCallSchema.safeParse(c).success).toBe(true);
    }
  });

  it('contract/ não exporta cota por plano', () => {
    const keys = Object.keys(contract);
    expect(keys.filter((k) => /quota|cota|perPlan|PER_PLAN/i.test(k))).toEqual([]);
  });

  it('recusa id que não é UUID e aceita offset no agendamento', () => {
    const call = (name: string, params: unknown) =>
      chatToolCallSchema.safeParse({ name, params }).success;
    expect(call('gerar_anuncio', { productId: 'prod-1' })).toBe(false);
    expect(call('gerar_anuncio', { productId: UUID })).toBe(true);
    const at = (scheduledAt: string) => call('agendar_post', { postId: UUID, scheduledAt });
    expect(at('2026-12-11T10:00:00-03:00')).toBe(true);
    expect(at('2026-12-11T10:00:00Z')).toBe(true);
    expect(at('amanhã')).toBe(false);
  });

  it('valida params da ação proposta contra a ferramenta', () => {
    const ev = (params: unknown, actionId = UUID) =>
      chatStreamEventSchema.safeParse({
        type: 'proposed_action',
        actionId,
        tool: 'gerar_anuncio',
        params,
      }).success;
    expect(ev({ productId: UUID })).toBe(true);
    expect(ev({ productId: UUID, x: 1 })).toBe(false);
    expect(ev({ other: 1 })).toBe(false);
    expect(ev({ productId: 'prod-1' })).toBe(false);
    expect(ev({ productId: UUID }, 'act-1')).toBe(false);
  });
});
