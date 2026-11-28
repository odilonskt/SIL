import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  describeGroupProblems,
  findGroupProblems,
  GroupProblem,
  sameGroup,
} from '../domain/group-eligibility';
import { VerifyCooldown, ZapiConnectionRepository, ZapiGateway } from '../domain/zapi.ports';
import { ZapiChannelAuth, ZapiCredential, ZapiFailureReason } from '../domain/zapi.types';
import { ZapiAccessService } from './zapi-access.service';
import { CONNECT_FAILURE_MESSAGES } from './zapi-messages';

function failed(reason: ZapiFailureReason): never {
  throw new BadRequestException(CONNECT_FAILURE_MESSAGES[reason]);
}

export interface ConnectGroupInput extends ZapiChannelAuth {
  label: string;
  groupId: string;
}

/** Intervalo entre duas verificações do mesmo grupo. A tela mostra a barra com o tempo que o servidor devolve. */
export const VERIFY_COOLDOWN_SECONDS = 30;

/** Casos de uso de parear, conectar, listar, reverificar e remover grupos. Sem HTTP, sem banco: só orquestra as portas. */
@Injectable()
export class ZapiConnectionService {
  constructor(
    private readonly access: ZapiAccessService,
    private readonly gateway: ZapiGateway,
    private readonly connections: ZapiConnectionRepository,
    private readonly cooldown: VerifyCooldown,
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
   * Grupos do número conectado, cada um já com o veredito: o sistema lê no WhatsApp se o número é admin e se só
   * admins falam (regra em `group-eligibility.ts`). `alreadyConnected` evita oferecer de novo o que já está ligado.
   */
  async groups(userId: string, auth: ZapiChannelAuth) {
    await this.access.assertCanUse(userId);
    const groups = await this.fetchGroups(auth);
    const credentials = await this.connections.listCredentials(userId);
    return groups.map((group) => {
      const problems = findGroupProblems(group);
      return {
        ...group,
        eligible: problems.length === 0,
        problems: describeGroupProblems(problems),
        alreadyConnected: credentials.some(
          (c) => c.channelId === auth.channelId && sameGroup(c.groupId, group.id),
        ),
      };
    });
  }

  /** Conecta um grupo depois de conferir no WhatsApp: o número está nele, é admin e só admins falam. */
  async connect(userId: string, input: ConnectGroupInput) {
    await this.access.assertCanUse(userId);
    const status = await this.qrChannelStatus(input);
    if (!status.connected) {
      return failed('not_connected');
    }
    const group = (await this.fetchGroups(input)).find((g) => sameGroup(g.id, input.groupId));
    const problems: GroupProblem[] = group ? findGroupProblems(group) : ['GROUP_NOT_FOUND'];
    if (problems.length > 0) {
      throw new UnprocessableEntityException({
        message: 'Este grupo não atende às condições para divulgar',
        problems: describeGroupProblems(problems),
      });
    }
    await this.assertNotAlreadyConnected(userId, input.channelId, input.groupId);
    const credential: ZapiCredential = {
      channelId: input.channelId,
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
    // Só depois de confirmar que a conexão é do usuário: um id alheio não gera trava nenhuma.
    const wait = await this.cooldown.acquire(connectionId, VERIFY_COOLDOWN_SECONDS);
    if (wait !== null) {
      throw new HttpException(
        { message: `Aguarde ${wait}s para verificar de novo`, retryAfterSeconds: wait },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const status = await this.gateway.channelStatus(credential);
    if (status.ok === false) {
      return failed(status.reason);
    }
    const problems: { code: string; message: string }[] = [];
    if (!status.data.connected) {
      problems.push({
        code: 'CHANNEL_DISCONNECTED',
        message: 'O canal está desconectado do WhatsApp. Escaneie o QR Code de novo',
      });
    } else {
      // Reconfere o grupo no WhatsApp: o número pode ter saído, perdido o admin ou o grupo ter sido reaberto.
      const group = (await this.fetchGroups(credential)).find((g) => sameGroup(g.id, credential.groupId));
      problems.push(...describeGroupProblems(group ? findGroupProblems(group) : ['GROUP_NOT_FOUND']));
    }
    return {
      approved: problems.length === 0,
      adminDeclaredAt: credential.adminDeclaredAt,
      problems,
      // A tela usa isto para a barra: quanto falta até poder verificar de novo.
      retryAfterSeconds: VERIFY_COOLDOWN_SECONDS,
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

  private async fetchGroups(auth: ZapiChannelAuth) {
    const result = await this.gateway.listGroups(auth);
    if (result.ok === false) {
      return failed(result.reason);
    }
    return result.data;
  }

  private async assertNotAlreadyConnected(userId: string, channelId: string, groupId: string) {
    const existing = await this.connections.listCredentials(userId);
    if (existing.some((c) => c.channelId === channelId && sameGroup(c.groupId, groupId))) {
      throw new ConflictException('Este grupo já está conectado');
    }
  }
}
