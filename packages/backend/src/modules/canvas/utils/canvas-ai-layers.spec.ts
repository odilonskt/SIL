import { buildDocumentFromAiOutput, isSafeAiText } from './canvas-ai-layers';

const text = (over: Record<string, unknown> = {}) => ({
  type: 'text',
  x: 40,
  y: 820,
  width: 900,
  height: 120,
  text: '{{titulo}}',
  fontFamily: 'Inter',
  fontSize: 64,
  color: '#111111',
  align: 'left',
  ...over,
});
const badge = (over: Record<string, unknown> = {}) => ({
  type: 'price_badge',
  x: 740,
  y: 900,
  width: 300,
  height: 100,
  text: '{{preco}}',
  fontFamily: 'Montserrat',
  fontSize: 48,
  backgroundColor: '#E11D48',
  textColor: '#FFFFFF',
  ...over,
});
const out = (layers: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ layers, ...extra });

describe('buildDocumentFromAiOutput (BR-CANV-006/008)', () => {
  it('monta o documento: dimensão do formato, ids, zIndex e aiGenerated true vindos do servidor', () => {
    const doc = buildDocumentFromAiOutput(out([text(), badge()]), 'stories') as {
      version: number;
      width: number;
      height: number;
      layers: Array<Record<string, unknown>>;
    };
    expect(doc).toMatchObject({ version: 1, format: 'stories', width: 1080, height: 1920 });
    expect(doc.layers.map((l) => [l.id, l.zIndex, l.aiGenerated, l.rotation, l.opacity])).toEqual([
      ['ia-1', 0, true, 0, 1],
      ['ia-2', 1, true, 0, 1],
    ]);
  });

  it('aceita a saída embrulhada em ```json', () => {
    expect(buildDocumentFromAiOutput('```json\n' + out([text()]) + '\n```', 'feed')).not.toBeNull();
  });

  it.each([
    ['JSON inválido', 'isto não é json'],
    ['lista no lugar do objeto', '[]'],
    ['sem camadas', out([])],
    ['mais camadas que o máximo', out(Array.from({ length: 7 }, () => text()))],
    ['propriedade extra no documento', out([text()], { version: 1 })],
    ['camada image', out([{ type: 'image', x: 0, y: 0, width: 10, height: 10, uploadId: 'x' }])],
    ['camada logo', out([{ type: 'logo', x: 0, y: 0, width: 10, height: 10 }])],
    ['tipo desconhecido', out([text({ type: 'video' })])],
    ['url numa camada de texto', out([text({ url: 'https://evil.example/x.png' })])],
    ['src/base64 inventado', out([text({ src: 'data:image/png;base64,AAAA' })])],
    ['aiGenerated false vindo do modelo', out([text({ aiGenerated: false })])],
    ['id vindo do modelo', out([text({ id: 'meu-id' })])],
    ['__proto__ como chave', '{"layers":[{"type":"text","__proto__":{"x":1}}]}'],
    ['camada que não é objeto', out(['texto'])],
    ['tipo "constructor" (nome herdado de Object)', out([text({ type: 'constructor' })])],
    ['tipo "toString"', out([text({ type: 'toString' })])],
    ['camada sem texto', out([{ ...text(), text: undefined }])],
  ])('reprova: %s', (_nome, raw) => {
    expect(buildDocumentFromAiOutput(raw, 'feed')).toBeNull();
  });

  it('reprova texto com link, preço ou desconto escritos à mão e variável desconhecida', () => {
    for (const bad of [
      'Compre em https://loja.example/x',
      'Veja www.loja.com.br',
      'loja.com agora',
      'Só R$ 19,90',
      'Por 99,90',
      '50% de desconto',
      '30 reais',
      '20 OFF',
      '{{cupom}}',
    ]) {
      expect(buildDocumentFromAiOutput(out([text({ text: bad })]), 'feed')).toBeNull();
    }
  });
});

describe('isSafeAiText', () => {
  it('a palavra "off" em minúsculas não é desconto; "OFF" em maiúsculas é', () => {
    expect(isSafeAiText('Corra, é por tempo limitado off-line')).toBe(true);
    expect(isSafeAiText('Frete grátis. Corra!')).toBe(true);
    expect(isSafeAiText('Compre agora, 24h')).toBe(true);
    expect(isSafeAiText('Super OFF')).toBe(false);
  });

  it.each([
    'Compre em ofertas.shop',
    'Veja loja.store hoje',
    'promo.app.br',
    'Por BRL 99',
    'Só US$ 5',
    'Apenas € 9',
    'Leve por 99$',
  ])('recusa endereço ou preço escrito pelo modelo: %s', (t) => {
    expect(isSafeAiText(t)).toBe(false);
  });

  it.each(['Oferta imperdível. Corra!', 'Só hoje: {{titulo}}', 'Frete grátis em {{loja}}'])(
    'aceita frase com ponto final normal: %s',
    (t) => {
      expect(isSafeAiText(t)).toBe(true);
    },
  );

  it('aceita as três variáveis e chamada curta sem fato inventado', () => {
    expect(isSafeAiText('{{titulo}}')).toBe(true);
    expect(isSafeAiText('Oferta do dia: {{titulo}} por {{preco}} na {{loja}}')).toBe(true);
  });
});
