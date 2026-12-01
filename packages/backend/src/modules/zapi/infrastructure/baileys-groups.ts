import { ZapiGroup } from '../domain/zapi.types';

interface RawParticipant {
  id?: string;
  phoneNumber?: string;
  lid?: string;
  admin?: string | null;
}

export interface RawGroup {
  id: string;
  subject?: string;
  announce?: boolean;
  size?: number;
  participants?: RawParticipant[];
}

/** `5531999990000:12@s.whatsapp.net` e `123@lid` viram só a parte que identifica a pessoa. */
const idOf = (jid?: string) => (jid ?? '').split(':')[0].split('@')[0];

/**
 * Grupos do Baileys para o domínio. O Baileys 7 pode identificar a mesma pessoa pelo número (id/phoneNumber) ou
 * pelo LID, então o número conectado é procurado pelos dois.
 */
export function toZapiGroups(
  raw: Record<string, RawGroup>,
  me: { id?: string; lid?: string },
): ZapiGroup[] {
  const mine = new Set([idOf(me.id), idOf(me.lid)].filter(Boolean));
  return Object.values(raw)
    .map((group) => {
      const participants = group.participants ?? [];
      const self = participants.find((p) =>
        [p.id, p.phoneNumber, p.lid].some((jid) => mine.has(idOf(jid))),
      );
      return {
        id: group.id,
        name: group.subject?.trim() || group.id,
        size: group.size ?? participants.length,
        botIsAdmin: self?.admin === 'admin' || self?.admin === 'superadmin',
        adminOnlyMessages: group.announce === true,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
