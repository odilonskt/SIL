import type { GroupMetadata, GroupParticipant } from 'baileys';
import { toZapiGroups } from './baileys-group.mapper';

const SELF_PHONE = '5531999990000@s.whatsapp.net';
const SELF_LID = '900000000000001@lid';

function group(overrides: Partial<GroupMetadata> = {}): GroupMetadata {
  return {
    id: '120363019502650977@g.us',
    owner: undefined,
    subject: 'Ofertas',
    participants: [],
    ...overrides,
  } as GroupMetadata;
}

const others: GroupParticipant[] = [{ id: '5531888880000@s.whatsapp.net' }];

/** Grupo listado com o número do bot como participante `me` (e o resto da lista `others`). */
function mapped(me: Partial<GroupParticipant>, overrides: Partial<GroupMetadata> = {}) {
  const participants = [{ id: SELF_PHONE, ...me }, ...others];
  const all = { '120363019502650977@g.us': group({ participants, ...overrides }) };
  return toZapiGroups(all, [SELF_PHONE])[0];
}

describe('toZapiGroups (metadados do WhatsApp -> grupos do domínio)', () => {
  it('devolve o jid completo, o nome e o estado do grupo', () => {
    const [info] = toZapiGroups({ '120363019502650977@g.us': group({ announce: true }) }, []);
    expect(info).toEqual({
      groupId: '120363019502650977@g.us',
      subject: 'Ofertas',
      botIsAdmin: false,
      adminOnlyMessages: true,
    });
  });

  it('ignora chaves que não são grupo (@g.us)', () => {
    const all = {
      '5531888880000@s.whatsapp.net': group({ id: '5531888880000@s.whatsapp.net' }),
      '120363019502650977@g.us': group(),
      'lista@broadcast': group({ id: 'lista@broadcast' }),
    };
    expect(toZapiGroups(all, []).map((g) => g.groupId)).toEqual(['120363019502650977@g.us']);
  });
});

describe('identidade do número no grupo', () => {
  it('casa pelo id do telefone, mesmo com sufixo de dispositivo no número do bot', () => {
    const all = {
      '120363019502650977@g.us': group({ participants: [{ id: SELF_PHONE, admin: 'admin' }] }),
    };
    const [info] = toZapiGroups(all, ['5531999990000:12@s.whatsapp.net']);
    expect(info.botIsAdmin).toBe(true);
  });

  it('casa pelo LID do participante', () => {
    const all = {
      '120363019502650977@g.us': group({ participants: [{ id: SELF_LID, admin: 'admin' }] }),
    };
    const [info] = toZapiGroups(all, ['5531999990000@s.whatsapp.net', SELF_LID]);
    expect(info.botIsAdmin).toBe(true);
  });

  it('casa pelo telefone quando o id do participante é LID', () => {
    const all = {
      '120363019502650977@g.us': group({
        participants: [{ id: '777@lid', phoneNumber: SELF_PHONE, admin: 'superadmin' }],
      }),
    };
    const [info] = toZapiGroups(all, [SELF_PHONE]);
    expect(info.botIsAdmin).toBe(true);
  });

  it('não casa por prefixo: um participante cujo id só começa com o número do bot não é o bot', () => {
    const lookalike = '55319999900001@s.whatsapp.net';
    const all = {
      '120363019502650977@g.us': group({ participants: [{ id: lookalike, admin: 'admin' }] }),
    };
    const [info] = toZapiGroups(all, ['5531999990000@s.whatsapp.net']);
    expect(info.botIsAdmin).toBe(false);
  });
});

describe('botIsAdmin', () => {
  it('admin e superadmin valem', () => {
    expect(mapped({ admin: 'admin' }).botIsAdmin).toBe(true);
    expect(mapped({ admin: 'superadmin' }).botIsAdmin).toBe(true);
  });

  it('membro comum, null ou ausente não vale', () => {
    expect(mapped({ admin: null }).botIsAdmin).toBe(false);
    expect(mapped({ admin: undefined }).botIsAdmin).toBe(false);
    expect(mapped({}).botIsAdmin).toBe(false);
  });

  it('número fora do grupo não é admin', () => {
    const all = { '120363019502650977@g.us': group({ participants: others }) };
    const [info] = toZapiGroups(all, [SELF_PHONE]);
    expect(info.botIsAdmin).toBe(false);
  });
});

describe('adminOnlyMessages (announce)', () => {
  it('announce true vale; false e ausente não valem', () => {
    expect(mapped({}, { announce: true }).adminOnlyMessages).toBe(true);
    expect(mapped({}, { announce: false }).adminOnlyMessages).toBe(false);
    expect(mapped({}, { announce: undefined }).adminOnlyMessages).toBe(false);
  });
});
