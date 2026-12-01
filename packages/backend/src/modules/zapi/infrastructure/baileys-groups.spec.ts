import { toZapiGroups } from './baileys-groups';

const ME = { id: '5531999990000:12@s.whatsapp.net', lid: '9988776655:3@lid' };

describe('toZapiGroups', () => {
  it('admin e só-admin-fala vêm do papel do número e da configuração do grupo', () => {
    const groups = toZapiGroups(
      {
        a: {
          id: 'a@g.us',
          subject: 'Ofertas',
          announce: true,
          participants: [
            { id: '5531999990000@s.whatsapp.net', admin: 'admin' },
            { id: '5531888880000@s.whatsapp.net', admin: null },
          ],
        },
      },
      ME,
    );
    expect(groups).toEqual([
      { id: 'a@g.us', name: 'Ofertas', size: 2, botIsAdmin: true, adminOnlyMessages: true },
    ]);
  });

  it('acha o número pelo LID ou pelo phoneNumber do participante', () => {
    const [byLid] = toZapiGroups(
      { a: { id: 'a@g.us', participants: [{ id: '9988776655@lid', admin: 'superadmin' }] } },
      ME,
    );
    const [byPhone] = toZapiGroups(
      {
        a: {
          id: 'a@g.us',
          participants: [
            { id: '111@lid', phoneNumber: '5531999990000@s.whatsapp.net', admin: 'admin' },
          ],
        },
      },
      ME,
    );
    expect(byLid.botIsAdmin).toBe(true);
    expect(byPhone.botIsAdmin).toBe(true);
  });

  it('membro comum, grupo aberto e número fora do grupo não são admin', () => {
    const groups = toZapiGroups(
      {
        a: { id: 'a@g.us', participants: [{ id: '5531999990000@s.whatsapp.net', admin: null }] },
        b: { id: 'b@g.us', participants: [{ id: '5531777770000@s.whatsapp.net', admin: 'admin' }] },
      },
      ME,
    );
    expect(groups.map((g) => [g.botIsAdmin, g.adminOnlyMessages])).toEqual([
      [false, false],
      [false, false],
    ]);
  });

  it('sem assunto usa o id, e ordena por nome em português', () => {
    const groups = toZapiGroups(
      {
        x: { id: 'x@g.us', subject: 'Zeta', participants: [] },
        y: { id: 'y@g.us', subject: 'Ágata', participants: [] },
        z: { id: 'z@g.us', participants: [] },
      },
      ME,
    );
    expect(groups.map((g) => g.name)).toEqual(['Ágata', 'z@g.us', 'Zeta']);
  });

  it('sem identidade do número ninguém vira admin', () => {
    const [group] = toZapiGroups(
      { a: { id: 'a@g.us', participants: [{ id: '@s.whatsapp.net', admin: 'admin' }] } },
      {},
    );
    expect(group.botIsAdmin).toBe(false);
  });
});
