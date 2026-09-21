import { timingSafeStringEqual } from './timing-safe-equal';

describe('timingSafeStringEqual', () => {
  it('retorna true para strings idênticas', () => {
    expect(timingSafeStringEqual('meu-secret-123', 'meu-secret-123')).toBe(true);
  });

  it('retorna false para strings diferentes do mesmo tamanho', () => {
    expect(timingSafeStringEqual('meu-secret-123', 'meu-secret-124')).toBe(false);
  });

  it('retorna false para strings de tamanhos diferentes, sem lançar exceção', () => {
    expect(timingSafeStringEqual('curto', 'muito-mais-longo-que-o-esperado')).toBe(false);
  });

  it('retorna false para string vazia comparada com um segredo não vazio', () => {
    expect(timingSafeStringEqual('', 'segredo')).toBe(false);
  });
});
