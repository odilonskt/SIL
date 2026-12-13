import { normalizeHistory } from './chat-history';

const u = (text: string) => ({ role: 'user' as const, text });
const a = (text: string) => ({ role: 'assistant' as const, text });

describe('normalizeHistory', () => {
  it('mantém uma sequência alternada que termina no assistente', () => {
    expect(normalizeHistory([u('1'), a('2'), u('3'), a('4')])).toEqual([
      u('1'),
      a('2'),
      u('3'),
      a('4'),
    ]);
  });
  it('funde turnos seguidos do mesmo papel', () => {
    expect(normalizeHistory([u('1'), u('2'), a('3')])).toEqual([u('1\n\n2'), a('3')]);
    expect(normalizeHistory([u('1'), a('2'), a('3'), u('4'), a('5')])).toEqual([
      u('1'),
      a('2\n\n3'),
      u('4'),
      a('5'),
    ]);
  });
  it('descarta usuário final sem resposta e assistente inicial', () => {
    expect(normalizeHistory([a('0'), u('1'), a('2'), u('3')])).toEqual([u('1'), a('2')]);
  });
  it('vazio e só-usuário viram lista vazia, sem mutar a entrada', () => {
    const input = [u('1'), u('2')];
    expect(normalizeHistory(input)).toEqual([]);
    expect(input).toEqual([u('1'), u('2')]);
    expect(normalizeHistory([])).toEqual([]);
  });
  it('nunca produz dois papéis iguais seguidos', () => {
    const out = normalizeHistory([a('x'), u('1'), u('2'), a('3'), a('4'), a('5'), u('6'), u('7')]);
    out.forEach((turn, i) => {
      if (i > 0) expect(turn.role).not.toBe(out[i - 1].role);
    });
  });
});
