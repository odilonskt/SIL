import type { GroupMetadata, GroupParticipant } from 'baileys';
import { ZapiGroupInfo } from '../domain/zapi.types';

const GROUP_SERVER = '@g.us';

/** Tira o sufixo de dispositivo: `5531…:12@s.whatsapp.net` vira `5531…@s.whatsapp.net`. */
const stripDevice = (jid: string) => jid.replace(/:\d+(?=@)/, '');

/** Identidade exata do participante: id, LID ou telefone igual a um dos ids do próprio número. Nunca por prefixo. */
function isSelf(participant: GroupParticipant, self: ReadonlySet<string>): boolean {
  return [participant.id, participant.lid, participant.phoneNumber].some(
    (jid) => jid !== undefined && self.has(stripDevice(jid)),
  );
}

function toZapiGroup(
  groupId: string,
  group: GroupMetadata,
  self: ReadonlySet<string>,
): ZapiGroupInfo {
  const me = group.participants.find((participant) => isSelf(participant, self));
  return {
    groupId,
    subject: group.subject,
    botIsAdmin: me?.admin === 'admin' || me?.admin === 'superadmin',
    adminOnlyMessages: group.announce === true,
  };
}

/** Converte o retorno do `groupFetchAllParticipating` em grupos do domínio. `self` são os ids do próprio número. */
export function toZapiGroups(all: Record<string, GroupMetadata>, self: string[]): ZapiGroupInfo[] {
  const selfIds = new Set(self.map(stripDevice));
  return Object.entries(all)
    .filter(([jid]) => jid.endsWith(GROUP_SERVER))
    .map(([jid, group]) => toZapiGroup(jid, group, selfIds));
}
