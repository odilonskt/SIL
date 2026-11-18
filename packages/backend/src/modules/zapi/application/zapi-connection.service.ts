import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { describeProblems, findGroupProblems } from '../domain/group-eligibility';
import { ZapiConnectionRepository, ZapiGateway } from '../domain/zapi.ports';
import { ZapiCredential, ZapiFailureReason, ZapiInstanceAuth } from '../domain/zapi.types';
import { CONNECT_FAILURE_MESSAGES } from './zapi-messages';
import { ZapiAccessService } from './zapi-access.service';

function failed(reason: ZapiFailureReason): never {
  throw new BadRequestException(CONNECT_FAILURE_MESSAGES[reason]);
}

/** Casos de uso de conectar, listar, reverificar e remover grupos. Sem HTTP, sem banco: só orquestra as portas. */
@Injectable()
export class ZapiConnectionService {
  constructor(
    private readonly access: ZapiAccessService,
    private readonly gateway: ZapiGateway,
    private readonly connections: ZapiConnectionRepository,
  ) {}

  /** Lista os grupos da instância para o cliente escolher. Não grava nada, nem as credenciais. */
  async discoverGroups(userId: string, auth: ZapiInstanceAuth) {
    await this.access.assertCanUse(userId);
    const botPhone = await this.connectedPhone(auth);
    const groups = await this.gateway.listGroups(auth);
    if (groups.ok === false) {
      return failed(groups.reason);
    }
    return { botPhone, groups: groups.data };
  }

  /**
   * Parear o número por QR Code. Conectada: devolve o número do bot (nada de QR). Desconectada: devolve o QR atual
   * (ele expira em poucos segundos, a tela repete a chamada) ou avisa que o aparelho exige Passkey no painel da Z-API.
   * Não grava nada. Mesmos requisitos de conectar grupo (termo aceito e plano com Z-API).
   */
  async pairing(userId: string, auth: ZapiInstanceAuth) {
    await this.access.assertCanUse(userId);
    const status = await this.gateway.status(auth);
    if (status.ok === false) {
      return failed(status.reason);
    }
    if (status.data.connected) {
      const device = await this.gateway.device(auth);
      if (device.ok === false) {
        return failed(device.reason);
      }
      return { connected: true as const, botPhone: device.data.phone };
    }
    const qr = await this.gateway.pairingQr(auth);
    if (qr.ok === false) {
      return failed(qr.reason);
    }
    return qr.data.kind === 'qr'
      ? { connected: false as const, qrCode: qr.data.imageDataUrl }
      : { connected: false as const, passkeyRequired: true as const };
  }

  async connect(userId: string, input: ZapiInstanceAuth & { label: string; groupId: string }) {
    await this.access.assertCanUse(userId);
    const botPhone = await this.connectedPhone(input);
    await this.assertGroupApproved(input, input.groupId, botPhone);
    await this.assertNotAlreadyConnected(userId, input.instanceId, input.groupId);
    const credential: ZapiCredential = {
      instanceId: input.instanceId,
      token: input.token,
      clientToken: input.clientToken,
      groupId: input.groupId,
      botPhone,
    };
    return this.connections.create(userId, input.label, credential);
  }

  list(userId: string) {
    return this.connections.list(userId);
  }

  /** Reconfere agora (bot admin + só admin fala), sem enviar nada. */
  async verify(userId: string, connectionId: string) {
    const credential = await this.connections.findCredential(userId, connectionId);
    if (!credential) {
      throw new NotFoundException('Conexão não encontrada');
    }
    const metadata = await this.gateway.groupMetadata(credential, credential.groupId);
    if (metadata.ok === false) {
      return failed(metadata.reason);
    }
    const problems = findGroupProblems(metadata.data, credential.botPhone);
    return { approved: problems.length === 0, problems: describeProblems(problems) };
  }

  async remove(userId: string, connectionId: string) {
    if (!(await this.connections.remove(userId, connectionId))) {
      throw new NotFoundException('Conexão não encontrada');
    }
    return { message: 'Conexão removida com sucesso' };
  }

  /** Instância responde, está pareada ao WhatsApp e devolve o número do bot. */
  private async connectedPhone(auth: ZapiInstanceAuth): Promise<string> {
    const status = await this.gateway.status(auth);
    if (status.ok === false) {
      return failed(status.reason);
    }
    if (!status.data.connected) {
      return failed('not_connected');
    }
    const device = await this.gateway.device(auth);
    if (device.ok === false) {
      return failed(device.reason);
    }
    return device.data.phone;
  }

  private async assertGroupApproved(auth: ZapiInstanceAuth, groupId: string, botPhone: string) {
    const metadata = await this.gateway.groupMetadata(auth, groupId);
    if (metadata.ok === false) {
      return failed(metadata.reason);
    }
    const problems = findGroupProblems(metadata.data, botPhone);
    if (problems.length > 0) {
      throw new UnprocessableEntityException({
        message: 'Este grupo ainda não atende às regras para divulgação',
        problems: describeProblems(problems),
      });
    }
  }

  private async assertNotAlreadyConnected(userId: string, instanceId: string, groupId: string) {
    const existing = await this.connections.listCredentials(userId);
    if (existing.some((c) => c.instanceId === instanceId && c.groupId === groupId)) {
      throw new ConflictException('Este grupo já está conectado');
    }
  }
}
