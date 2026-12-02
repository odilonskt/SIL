import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { describeProblems, findGroupProblems } from '../domain/group-policy';
import { canonicalGroupId } from '../domain/zapi-credential';
import { ZapiConnectionRepository, ZapiGateway } from '../domain/zapi.ports';
import {
  ZapiChannelAuth,
  ZapiCredential,
  ZapiFailureReason,
  ZapiGroupInfo,
} from '../domain/zapi.types';
import { ZapiAccessService } from './zapi-access.service';
import { CHANNEL_DISCONNECTED_PROBLEM, CONNECT_FAILURE_MESSAGES } from './zapi-messages';

/** Teto da listagem: o cliente escolhe um grupo, não navega pelo catálogo inteiro. */
const MAX_LISTED_GROUPS = 200;

function failed(reason: ZapiFailureReason): never {
  throw new BadRequestException(CONNECT_FAILURE_MESSAGES[reason]);
}

export interface ConnectGroupInput extends ZapiChannelAuth {
  label: string;
  groupId: string;
}

/** Casos de uso de parear, conectar, listar, reverificar e remover grupos. Sem HTTP, sem banco: só orquestra as portas. */
@Injectable()
export class ZapiConnectionService {
  constructor(
    private readonly access: ZapiAccessService,
    private readonly gateway: ZapiGateway,
    private readonly connections: ZapiConnectionRepository,
  ) {}

  /**
   * Parear o número por QR Code. Conectado: devolve o número (nada de QR). Desconectado: devolve o QR atual (ele
   * expira em segundos, a tela repete a chamada). Não grava nada. Mesmos requisitos de conectar grupo.
   */
  async pairing(userId: string, auth: ZapiChannelAuth) {
    await this.access.assertCanUse(userId);
    const status = await this.qrChannelStatus(auth);
    if (status.connected) {
      return { connected: true as const, botPhone: status.phone };
    }
    const qr = await this.gateway.pairingQr(auth);
    if (qr.ok === false) {
      return failed(qr.reason);
    }
    // O QR some quando o canal acaba de conectar entre as duas chamadas: a tela confirma na próxima volta.
    return qr.data.imageDataUrl
      ? { connected: false as const, qrCode: qr.data.imageDataUrl }
      : { connected: true as const, botPhone: status.phone };
  }

  /**
   * Conecta um grupo verificado no WhatsApp: o número precisa ser admin e o grupo só-admin-fala. Qualquer
   * condição que falte responde 422 com os motivos; a verificação é gravada com a data.
   */
  async connect(userId: string, input: ConnectGroupInput) {
    await this.access.assertCanUse(userId);
    const groupId = canonicalGroupId(input.groupId);
    if (!groupId) {
      throw new BadRequestException('groupId: formato inválido');
    }
    const group = (await this.groupsOf(input)).find((g) => g.groupId === groupId);
    const problems = findGroupProblems(group);
    if (problems.length > 0) {
      throw new UnprocessableEntityException({
        message: 'O grupo não atende às condições para divulgar',
        problems: describeProblems(problems),
      });
    }
    await this.assertNotAlreadyConnected(userId, input.channelId, groupId);
    const status = await this.qrChannelStatus(input);
    const credential: ZapiCredential = {
      channelId: input.channelId,
      groupId,
      verifiedAt: new Date().toISOString(),
      botPhone: status.phone || undefined,
    };
    return this.connections.create(userId, input.label, credential);
  }

  /** Grupos do número para o cliente escolher. Só o nome do grupo sai aqui: nada de participantes ou telefones. */
  async listGroups(userId: string, channelId: string) {
    await this.access.assertCanUse(userId);
    const groups = await this.groupsOf({ channelId });
    return {
      groups: groups.slice(0, MAX_LISTED_GROUPS).map((group) => ({
        groupId: group.groupId,
        subject: group.subject,
        problems: describeProblems(findGroupProblems(group)),
      })),
      truncated: groups.length > MAX_LISTED_GROUPS,
    };
  }

  list(userId: string) {
    return this.connections.list(userId);
  }

  /** Reconfere agora se o grupo ainda atende à regra, sem enviar nada. */
  async verify(userId: string, connectionId: string) {
    const credential = await this.connections.findCredential(userId, connectionId);
    if (!credential) {
      throw new NotFoundException('Conexão não encontrada');
    }
    const result = await this.gateway.groups(credential);
    if (result.ok === false && result.reason !== 'not_connected') {
      return failed(result.reason);
    }
    const problems = result.ok
      ? describeProblems(
          findGroupProblems(result.data.find((group) => group.groupId === credential.groupId)),
        )
      : [CHANNEL_DISCONNECTED_PROBLEM];
    return {
      approved: problems.length === 0,
      checkedAt: new Date().toISOString(),
      problems,
    };
  }

  async remove(userId: string, connectionId: string) {
    if (!(await this.connections.remove(userId, connectionId))) {
      throw new NotFoundException('Conexão não encontrada');
    }
    return { message: 'Conexão removida com sucesso' };
  }

  /** Estado da sessão do canal. */
  private async qrChannelStatus(auth: ZapiChannelAuth) {
    const status = await this.gateway.channelStatus(auth);
    if (status.ok === false) {
      return failed(status.reason);
    }
    return status.data;
  }

  private async groupsOf(auth: ZapiChannelAuth): Promise<ZapiGroupInfo[]> {
    const result = await this.gateway.groups(auth);
    if (result.ok === false) {
      return failed(result.reason);
    }
    return result.data;
  }

  private async assertNotAlreadyConnected(userId: string, channelId: string, groupId: string) {
    const existing = await this.connections.listCredentials(userId);
    if (existing.some((c) => c.channelId === channelId && c.groupId === groupId)) {
      throw new ConflictException('Este grupo já está conectado');
    }
  }
}
