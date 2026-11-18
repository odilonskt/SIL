import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  GroupDeclaration,
  describeProblems,
  findDeclarationProblems,
} from '../domain/group-eligibility';
import { ZapiConnectionRepository, ZapiGateway } from '../domain/zapi.ports';
import { ZapiChannelAuth, ZapiCredential, ZapiFailureReason } from '../domain/zapi.types';
import { ZapiAccessService } from './zapi-access.service';
import { CONNECT_FAILURE_MESSAGES, WRONG_CHANNEL_TYPE_MESSAGE } from './zapi-messages';

function failed(reason: ZapiFailureReason): never {
  throw new BadRequestException(CONNECT_FAILURE_MESSAGES[reason]);
}

export interface ConnectGroupInput extends ZapiChannelAuth, GroupDeclaration {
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
   * Conecta um grupo. O Omni não permite conferir admin nem "só admin fala": o cliente DECLARA os dois (regra em
   * `group-eligibility.ts`) e a data da declaração fica na credencial.
   */
  async connect(userId: string, input: ConnectGroupInput) {
    await this.access.assertCanUse(userId);
    const problems = findDeclarationProblems(input);
    if (problems.length > 0) {
      throw new UnprocessableEntityException({
        message: 'Confirme as duas condições do grupo para divulgar',
        problems: describeProblems(problems),
      });
    }
    const status = await this.qrChannelStatus(input);
    if (!status.connected) {
      return failed('not_connected');
    }
    await this.assertNotAlreadyConnected(userId, input.channelId, input.groupId);
    const credential: ZapiCredential = {
      channelId: input.channelId,
      secretKey: input.secretKey,
      groupId: input.groupId,
      adminDeclaredAt: new Date().toISOString(),
      botPhone: status.phone || undefined,
    };
    return this.connections.create(userId, input.label, credential);
  }

  list(userId: string) {
    return this.connections.list(userId);
  }

  /** Reconfere agora se o canal continua conectado, sem enviar nada. */
  async verify(userId: string, connectionId: string) {
    const credential = await this.connections.findCredential(userId, connectionId);
    if (!credential) {
      throw new NotFoundException('Conexão não encontrada');
    }
    const status = await this.gateway.channelStatus(credential);
    if (status.ok === false) {
      return failed(status.reason);
    }
    const connected = status.data.connected;
    return {
      approved: connected,
      adminDeclaredAt: credential.adminDeclaredAt,
      problems: connected
        ? []
        : [
            {
              code: 'CHANNEL_DISCONNECTED',
              message: 'O canal está desconectado do WhatsApp. Escaneie o QR Code de novo',
            },
          ],
    };
  }

  async remove(userId: string, connectionId: string) {
    if (!(await this.connections.remove(userId, connectionId))) {
      throw new NotFoundException('Conexão não encontrada');
    }
    return { message: 'Conexão removida com sucesso' };
  }

  /** Canal existe neste workspace, é WhatsApp por QR Code e a chave vale. */
  private async qrChannelStatus(auth: ZapiChannelAuth) {
    const status = await this.gateway.channelStatus(auth);
    if (status.ok === false) {
      return failed(status.reason);
    }
    if (!status.data.isQrWhatsapp) {
      throw new BadRequestException(WRONG_CHANNEL_TYPE_MESSAGE);
    }
    return status.data;
  }

  private async assertNotAlreadyConnected(userId: string, channelId: string, groupId: string) {
    const existing = await this.connections.listCredentials(userId);
    if (existing.some((c) => c.channelId === channelId && c.groupId === groupId)) {
      throw new ConflictException('Este grupo já está conectado');
    }
  }
}
