import { isValidGroupId } from './group-id';

describe('isValidGroupId', () => {
  it.each(['120363430845284251-group', '556592929755-1499690308', 'abc12'])('aceita %s', (id) => {
    expect(isValidGroupId(id)).toBe(true);
  });

  it.each([undefined, null, 42, '', 'abc', 'com espaço', '../etc', 'a/b', 'x'.repeat(101)])(
    'recusa %p',
    (id) => {
      expect(isValidGroupId(id)).toBe(false);
    },
  );
});
