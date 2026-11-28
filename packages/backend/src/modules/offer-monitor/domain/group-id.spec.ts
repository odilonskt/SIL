import { isSameGroup, isValidGroupId } from './group-id';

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

describe('isSameGroup (ids antigos x canônicos)', () => {
  it.each([
    ['120363430845284251-group', '120363430845284251@g.us'],
    ['120363430845284251@g.us', '120363430845284251-group'],
    ['120363430845284251@g.us', '120363430845284251@g.us'],
    ['120363430845284251', '120363430845284251@g.us'],
    ['5531999990000-1587000000@g.us', '5531999990000-1587000000'],
  ])('%s e %s são o mesmo grupo', (a, b) => {
    expect(isSameGroup(a, b)).toBe(true);
  });

  it.each([
    ['120363430845284251-group', '120363430845284999@g.us'],
    ['120363430845284251', '1120363430845284251@g.us'],
    ['5531999990000-1587000000@g.us', '5531999990000-1587000001@g.us'],
  ])('%s e %s são grupos diferentes', (a, b) => {
    expect(isSameGroup(a, b)).toBe(false);
  });
});
