import { createHmac } from 'node:crypto';
import { parseOmniGroupMessage, verifyOmniSignature } from './omni-webhook';

const SECRET = 'a7f3c81e9d2b4605f1a8c3e7b9d40f6218273645a8b9c0d1e2f3041526374859';
const NOW = new Date('2026-11-18T15:00:00Z');
const T = Math.floor(NOW.getTime() / 1000);
const KEY = 'webhook.delivery.event:0:539402';
const BODY = '{"message":{"x":1},"messageEventType":"NEW_MESSAGE"}';

/** Assinatura montada à mão a partir da especificação do Omni (5 campos separados por \n). */
function sign(t: number, key: string, body: string, secret = SECRET): string {
  const [offset, partition, ...topic] = key.split(':').reverse();
  const canonical = `${t}\n${topic.reverse().join(':')}\n${partition}\n${offset}\n${body}`;
  return `t=${t},v1=${createHmac('sha256', secret).update(canonical).digest('hex')}`;
}

const input = (over: Partial<Parameters<typeof verifyOmniSignature>[0]> = {}) => ({
  signatureHeader: sign(T, KEY, BODY),
  idempotencyKey: KEY,
  rawBody: BODY,
  secret: SECRET,
  now: NOW,
  toleranceSeconds: 300,
  ...over,
});

describe('verifyOmniSignature', () => {
  it('aceita a assinatura correta', () => {
    expect(verifyOmniSignature(input())).toBe(true);
  });

  it('recusa corpo adulterado, um byte que seja', () => {
    expect(verifyOmniSignature(input({ rawBody: `${BODY} ` }))).toBe(false);
  });

  it('recusa segredo errado e segredo vazio', () => {
    expect(verifyOmniSignature(input({ secret: 'outro' }))).toBe(false);
    expect(verifyOmniSignature(input({ secret: '' }))).toBe(false);
  });

  it('o corpo sozinho não basta: a chave de idempotência entra no cálculo', () => {
    expect(verifyOmniSignature(input({ idempotencyKey: 'webhook.delivery.event:0:539403' }))).toBe(
      false,
    );
    const bodyOnly = createHmac('sha256', SECRET).update(BODY).digest('hex');
    expect(verifyOmniSignature(input({ signatureHeader: `t=${T},v1=${bodyOnly}` }))).toBe(false);
  });

  it('recusa horário fora da tolerância (replay), para o passado e para o futuro', () => {
    expect(verifyOmniSignature(input({ signatureHeader: sign(T - 301, KEY, BODY) }))).toBe(false);
    expect(verifyOmniSignature(input({ signatureHeader: sign(T + 301, KEY, BODY) }))).toBe(false);
    expect(verifyOmniSignature(input({ signatureHeader: sign(T - 300, KEY, BODY) }))).toBe(true);
  });

  it.each([
    [undefined],
    [''],
    ['lixo'],
    [`t=abc,v1=${'a'.repeat(64)}`],
    [`t=${T},v1=curto`],
    [`t=${T},v1=${'A'.repeat(64)}`],
    [`v1=${'a'.repeat(64)}`],
  ])('recusa cabeçalho de assinatura malformado: %p', (header) => {
    expect(verifyOmniSignature(input({ signatureHeader: header }))).toBe(false);
  });

  it.each([[undefined], [''], ['so-um'], ['dois:partes']])(
    'recusa chave de idempotência inválida: %p',
    (key) => {
      expect(verifyOmniSignature(input({ idempotencyKey: key }))).toBe(false);
    },
  );

  it('topic com dois-pontos é separado pela direita', () => {
    const key = 'a:b.c:0:77';
    expect(
      verifyOmniSignature(input({ idempotencyKey: key, signatureHeader: sign(T, key, BODY) })),
    ).toBe(true);
  });
});

/** Payload no formato padrão do Omni (docs `webhooks/payloads`, seção "Mensagens de grupo"). */
const groupMessage = (over: Record<string, unknown> = {}) => ({
  messageEventType: 'NEW_MESSAGE',
  message: {
    metadata: { from_me: false, middleware: 'Z_API_WHATSAPP' },
    sender: { identifier: '5531999990000', name: 'Fulano' },
    contents: [
      {
        type: 'TEXT',
        message: 'Corre! https://shope.ee/abc123 só hoje',
        internal_information: {
          group_id: '120363430845284251-group',
          group_name: 'Ofertas Tech',
          participant_lid: '123@lid',
        },
      },
    ],
    attachments: [],
    ...over,
  },
});

describe('parseOmniGroupMessage', () => {
  it('devolve só o id do grupo e as URLs', () => {
    expect(parseOmniGroupMessage(groupMessage(), 5)).toEqual({
      groupId: '120363430845284251-group',
      urls: ['https://shope.ee/abc123'],
    });
  });

  it('nada de terceiros no retorno: sem telefone, nome, LID, nome do grupo nem texto', () => {
    const serialized = JSON.stringify(parseOmniGroupMessage(groupMessage(), 5));
    for (const leaked of ['5531999990000', 'Fulano', '@lid', 'Ofertas Tech', 'Corre!', 'só hoje']) {
      expect(serialized).not.toContain(leaked);
    }
  });

  it('descarta mensagem enviada por nós (evita laço)', () => {
    const own = groupMessage({ metadata: { from_me: true, middleware: 'Z_API_WHATSAPP' } });
    expect(parseOmniGroupMessage(own, 5)).toBeNull();
  });

  it('descarta canal que não é WhatsApp Web (Meta, Telegram...)', () => {
    const meta = groupMessage({ metadata: { from_me: false, middleware: 'META_WHATSAPP' } });
    expect(parseOmniGroupMessage(meta, 5)).toBeNull();
  });

  it('descarta conversa individual (sem group_id)', () => {
    const direct = groupMessage({
      contents: [{ type: 'TEXT', message: 'oi https://x.com/a', internal_information: {} }],
    });
    expect(parseOmniGroupMessage(direct, 5)).toBeNull();
  });

  it('descarta grupo sem link', () => {
    const noLink = groupMessage({
      contents: [
        { type: 'TEXT', message: 'bom dia', internal_information: { group_id: '1-group' } },
      ],
    });
    expect(parseOmniGroupMessage(noLink, 5)).toBeNull();
  });

  it('só lê conteúdo TEXT e junta os links de vários conteúdos', () => {
    const multi = groupMessage({
      contents: [
        { type: 'TEXT', message: 'https://a.com/1', internal_information: { group_id: '1-group' } },
        {
          type: 'IMAGE',
          message: 'https://b.com/2',
          internal_information: { group_id: '1-group' },
        },
        { type: 'TEXT', message: 'https://c.com/3', internal_information: { group_id: '1-group' } },
      ],
    });
    expect(parseOmniGroupMessage(multi, 5)?.urls).toEqual(['https://a.com/1', 'https://c.com/3']);
  });

  it('respeita o máximo de URLs por mensagem', () => {
    const many = groupMessage({
      contents: [
        {
          type: 'TEXT',
          message: 'https://a.com/1 https://a.com/2 https://a.com/3',
          internal_information: { group_id: '1-group' },
        },
      ],
    });
    expect(parseOmniGroupMessage(many, 2)?.urls).toHaveLength(2);
  });

  it.each([
    [null],
    [undefined],
    ['texto'],
    [42],
    [[]],
    [{}],
    [{ message: 'x' }],
    [{ message: { metadata: {} } }],
  ])('entrada inesperada não quebra e vira null: %p', (payload) => {
    expect(parseOmniGroupMessage(payload, 5)).toBeNull();
  });

  it('contents que não é lista não quebra', () => {
    expect(parseOmniGroupMessage(groupMessage({ contents: 'x', attachments: 5 }), 5)).toBeNull();
  });
});
