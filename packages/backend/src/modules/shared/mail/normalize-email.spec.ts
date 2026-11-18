import { normalizeEmail, normalizeEmailTransform } from './normalize-email';

describe('normalizeEmail (#76)', () => {
  it.each([
    ['Ana@X.com', 'ana@x.com'],
    ['  ana@x.com\t', 'ana@x.com'],
    ['ANA@EXAMPLE.COM', 'ana@example.com'],
    ['ana@x.com', 'ana@x.com'],
  ])('%j vira %j', (input, expected) => {
    expect(normalizeEmail(input)).toBe(expected);
  });
});

describe('normalizeEmailTransform', () => {
  it('normaliza string', () => {
    expect(normalizeEmailTransform({ value: ' Ana@X.com ' })).toBe('ana@x.com');
  });

  it.each([[undefined], [null], [42], [['a@x.com']]])(
    'deixa %j como veio (o @IsEmail recusa)',
    (value) => {
      expect(normalizeEmailTransform({ value })).toBe(value);
    },
  );
});
