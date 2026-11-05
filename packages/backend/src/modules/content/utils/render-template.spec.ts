import {
  renderTemplate,
  templateHasLink,
  templateUsesCoupon,
  TEMPLATE_VARIABLES,
  UnknownTemplateVariableError,
  validateTemplateVariables,
} from './render-template';

describe('validateTemplateVariables', () => {
  it('aceita um body que só usa variáveis do conjunto fechado', () => {
    expect(() =>
      validateTemplateVariables('{nome} por {preco}, de {preco_original}. {link}'),
    ).not.toThrow();
  });

  it('aceita as 8 variáveis do conjunto fechado', () => {
    const body = TEMPLATE_VARIABLES.map((v) => `{${v}}`).join(' ');
    expect(() => validateTemplateVariables(body)).not.toThrow();
  });

  it('lança UnknownTemplateVariableError pra variável fora do conjunto, listando as válidas', () => {
    expect(() => validateTemplateVariables('{variavel_inexistente}')).toThrow(
      UnknownTemplateVariableError,
    );
    try {
      validateTemplateVariables('{variavel_inexistente}');
      fail('deveria ter lançado');
    } catch (e) {
      expect(e).toBeInstanceOf(UnknownTemplateVariableError);
      const err = e as UnknownTemplateVariableError;
      expect(err.unknownVariables).toEqual(['variavel_inexistente']);
      for (const valid of TEMPLATE_VARIABLES) {
        expect(err.message).toContain(valid);
      }
    }
  });

  it('rejeita a sintaxe antiga de chave dupla (ex.: {{productName}} -> productName desconhecido)', () => {
    expect(() => validateTemplateVariables('{{productName}}')).toThrow(
      UnknownTemplateVariableError,
    );
  });

  it('lista todas as variáveis desconhecidas de uma vez, sem duplicar repetidas', () => {
    try {
      validateTemplateVariables('{foo} texto {bar} mais {foo}');
      fail('deveria ter lançado');
    } catch (e) {
      const err = e as UnknownTemplateVariableError;
      expect(err.unknownVariables).toEqual(['foo', 'bar']);
    }
  });
});

describe('templateHasLink', () => {
  it('true quando o body cita {link}', () => {
    expect(templateHasLink('{nome} {link}')).toBe(true);
  });

  it('false quando o body não cita {link}', () => {
    expect(templateHasLink('{nome} {preco}')).toBe(false);
  });
});

describe('templateUsesCoupon', () => {
  it.each([
    ['{cupom}', true],
    ['texto {validade} aqui', true],
    ['{nome} {preco}', false],
    ['cupom sem chave', false],
  ])('%s -> %s', (body, expected) => {
    expect(templateUsesCoupon(body)).toBe(expected);
  });
});

describe('renderTemplate', () => {
  it('substitui as variáveis do conjunto fechado pelos fatos', () => {
    const out = renderTemplate('{nome} por {preco}', { nome: 'Produto X', preco: 'R$ 10,00' });
    expect(out).toBe('Produto X por R$ 10,00');
  });

  it('nunca escapa HTML/markdown — texto puro, escape é responsabilidade do publisher (#72)', () => {
    const out = renderTemplate('{nome}', { nome: '<b>@everyone</b> & "aspas"' });
    expect(out).toBe('<b>@everyone</b> & "aspas"');
  });

  describe('variável sem valor remove a linha inteira', () => {
    it('{desconto} sem desconto verificado remove só a linha dele', () => {
      const body = 'Linha 1 {nome}\nLinha 2 com {desconto}\nLinha 3 {link}';
      const out = renderTemplate(body, { nome: 'P', link: 'L' });
      expect(out).toBe('Linha 1 P\nLinha 3 L');
      expect(out).not.toContain('Linha 2');
    });

    it('nunca vira string vazia nem "0%" — a linha some de verdade', () => {
      const out = renderTemplate('Desconto: {desconto}', {});
      expect(out).not.toContain('Desconto:');
      expect(out).toBe('');
    });

    it('linha com múltiplas variáveis, uma sem valor: a linha inteira some mesmo tendo uma com valor', () => {
      const out = renderTemplate('{preco} e {cupom}', { preco: 'R$ 10' });
      expect(out).toBe('');
    });

    it('string vazia conta como "sem valor" (não só undefined)', () => {
      const out = renderTemplate('Link: {link}', { link: '' });
      expect(out).toBe('');
    });

    it('linhas com todas as variáveis resolvidas permanecem intactas', () => {
      const out = renderTemplate('{nome}\n{preco}\n{link}', {
        nome: 'P',
        preco: 'R$ 1',
        link: 'L',
      });
      expect(out).toBe('P\nR$ 1\nL');
    });
  });
});
