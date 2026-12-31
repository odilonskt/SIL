import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SocialConnectionsService } from './social-connections.service';
import { CredentialCryptoService } from '../shared/crypto/credential-crypto.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';

interface PrismaMock {
  socialConnection: {
    create: jest.Mock;
    findMany: jest.Mock;
    findFirst: jest.Mock;
    updateMany: jest.Mock;
    deleteMany: jest.Mock;
  };
  salesPostTarget: { count: jest.Mock; updateMany: jest.Mock };
  campaign: { count: jest.Mock; findMany: jest.Mock; update: jest.Mock };
  offerMonitor: { count: jest.Mock };
  auditLog: { create: jest.Mock; findFirst: jest.Mock };
  $transaction: jest.Mock;
}

describe('SocialConnectionsService', () => {
  let service: SocialConnectionsService;
  let prisma: PrismaMock;
  let credentialCrypto: { encrypt: jest.Mock; decrypt: jest.Mock };
  let planAccess: {
    assertCanUsePlatform: jest.Mock;
    assertCanCreateConnection: jest.Mock;
    assertCanUseOwnBot: jest.Mock;
  };

  beforeEach(() => {
    prisma = {
      socialConnection: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      salesPostTarget: {
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      campaign: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      offerMonitor: { count: jest.fn().mockResolvedValue(0) },
      auditLog: { create: jest.fn().mockResolvedValue({}), findFirst: jest.fn() },
      // O próprio mock faz o papel do `tx`: operação e auditoria passam pelos mesmos jest.fn.
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    credentialCrypto = {
      encrypt: jest.fn((value: string) => `enc(${value})`),
      decrypt: jest.fn(),
    };

    planAccess = {
      assertCanUsePlatform: jest.fn().mockResolvedValue(undefined),
      assertCanCreateConnection: jest.fn().mockResolvedValue(undefined),
      assertCanUseOwnBot: jest.fn().mockResolvedValue(undefined),
    };

    service = new SocialConnectionsService(
      prisma as unknown as PrismaService,
      credentialCrypto as unknown as CredentialCryptoService,
      planAccess as unknown as PlanAccessService,
    );
  });

  describe('create: plataforma fora do plano (#307, Fase 2)', () => {
    it('403 sem criar a conexão, sem cifrar a credencial e sem auditar', async () => {
      planAccess.assertCanUsePlatform.mockRejectedValue(
        new ForbiddenException('A plataforma DISCORD não está incluída no seu plano'),
      );
      const credential = JSON.stringify({ webhookUrl: 'https://discord.com/api/webhooks/1/x' });

      await expect(
        service.create('user-1', { platform: 'DISCORD', label: 'd', credential }),
      ).rejects.toThrow(ForbiddenException);

      expect(planAccess.assertCanUsePlatform).toHaveBeenCalledWith('user-1', 'DISCORD');
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
      expect(credentialCrypto.encrypt).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('plataforma incluída no plano cria normalmente', async () => {
      prisma.socialConnection.create.mockResolvedValue({ id: 'c1' });

      await service.create('user-1', { platform: 'TELEGRAM', label: 't', credential: '{}' });

      expect(planAccess.assertCanUsePlatform).toHaveBeenCalledWith('user-1', 'TELEGRAM');
      expect(prisma.socialConnection.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('bot próprio só com o recurso do plano (BR-CHAN-020)', () => {
    const deny = () =>
      planAccess.assertCanUseOwnBot.mockRejectedValue(new ForbiddenException('bot próprio'));

    it.each(['TELEGRAM', 'DISCORD'] as const)(
      '%s sem a flag: 403 antes de cifrar ou gravar',
      async (platform) => {
        deny();
        const credential = JSON.stringify({ webhookUrl: 'https://discord.com/api/webhooks/1/x' });

        await expect(
          service.create('user-1', { platform, label: 'x', credential }),
        ).rejects.toBeInstanceOf(ForbiddenException);

        expect(credentialCrypto.encrypt).not.toHaveBeenCalled();
        expect(prisma.socialConnection.create).not.toHaveBeenCalled();
      },
    );

    it('WhatsApp assistido e demais plataformas não exigem a flag', async () => {
      deny();
      prisma.socialConnection.create.mockResolvedValue({ id: 'c1' });

      await service.create('user-1', { platform: 'WHATSAPP_ASSISTED', label: 'w' });

      expect(planAccess.assertCanUseOwnBot).not.toHaveBeenCalled();
    });

    it('com a flag, Telegram é criado normalmente', async () => {
      prisma.socialConnection.create.mockResolvedValue({ id: 'c1' });

      await service.create('user-1', { platform: 'TELEGRAM', label: 't', credential: '{}' });

      expect(planAccess.assertCanUseOwnBot).toHaveBeenCalledWith('user-1');
      expect(prisma.socialConnection.create).toHaveBeenCalled();
    });

    it('trocar o token de bot próprio sem a flag: 403 sem gravar; só renomear segue livre', async () => {
      deny();
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c1', platform: 'TELEGRAM' });
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.update('user-1', 'c1', { credential: 'novo' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.socialConnection.updateMany).not.toHaveBeenCalled();

      await service.update('user-1', 'c1', { label: 'novo nome' });
      expect(prisma.socialConnection.updateMany).toHaveBeenCalled();
    });

    it('trocar a credencial de outra plataforma não exige a flag', async () => {
      deny();
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c2', platform: 'X' });
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });

      await service.update('user-1', 'c2', { credential: 'novo' });

      expect(planAccess.assertCanUseOwnBot).not.toHaveBeenCalled();
    });
  });

  describe('create: teto de grupos/canais do plano', () => {
    it('confere o teto DENTRO da transação (com o tx) antes de gravar a conexão', async () => {
      const order: string[] = [];
      planAccess.assertCanCreateConnection.mockImplementation(async () => {
        order.push('limite');
      });
      prisma.socialConnection.create.mockImplementation(async () => {
        order.push('create');
        return { id: 'c1' };
      });

      await service.create('user-1', { platform: 'TELEGRAM', label: 't', credential: '{}' });

      expect(planAccess.assertCanCreateConnection).toHaveBeenCalledWith('user-1', prisma);
      expect(order).toEqual(['limite', 'create']);
    });

    it('teto atingido: 403 sem gravar conexão nem auditoria', async () => {
      planAccess.assertCanCreateConnection.mockRejectedValue(new ForbiddenException('limite'));

      await expect(
        service.create('user-1', { platform: 'TELEGRAM', label: 't', credential: '{}' }),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  describe('create: WhatsApp pela Z-API só nasce em /zapi/connections', () => {
    it('recusa com 400, sem checar plano nem gravar nada', async () => {
      await expect(
        service.create('user-1', { platform: 'WHATSAPP_ZAPI', label: 'Grupo', credential: '{}' }),
      ).rejects.toThrow('POST /zapi/connections');

      expect(planAccess.assertCanUsePlatform).not.toHaveBeenCalled();
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });
  });

  describe('create: API oficial do WhatsApp fora por enquanto (BR-CHAN-021)', () => {
    it('recusa com 400, sem checar plano nem gravar nada', async () => {
      await expect(
        service.create('user-1', { platform: 'WHATSAPP', label: 'Oficial', credential: '{}' }),
      ).rejects.toThrow('A API oficial do WhatsApp ainda não está disponível');

      expect(planAccess.assertCanUsePlatform).not.toHaveBeenCalled();
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });
  });

  describe('create: WhatsApp em envio assistido (#176)', () => {
    it('sem credencial: grava `{}` criptografado, ativa e do usuário, e passa pela checagem de plano', async () => {
      prisma.socialConnection.create.mockResolvedValue({ id: 'c1' });

      await service.create('user-1', {
        platform: 'WHATSAPP_ASSISTED',
        label: 'Grupo Ofertas Tech',
      });

      expect(planAccess.assertCanUsePlatform).toHaveBeenCalledWith('user-1', 'WHATSAPP_ASSISTED');
      expect(credentialCrypto.encrypt).toHaveBeenCalledWith('{}');
      expect(prisma.socialConnection.create.mock.calls[0][0].data).toEqual({
        userId: 'user-1',
        platform: 'WHATSAPP_ASSISTED',
        label: 'Grupo Ofertas Tech',
        credential: 'enc({})',
      });
    });

    it('credencial enviada por engano para a plataforma assistida é descartada (nunca gravada)', async () => {
      prisma.socialConnection.create.mockResolvedValue({ id: 'c1' });

      await service.create('user-1', {
        platform: 'WHATSAPP_ASSISTED',
        label: 'Grupo',
        credential: '{"accessToken":"segredo"}',
      });

      expect(credentialCrypto.encrypt).toHaveBeenCalledTimes(1);
      expect(credentialCrypto.encrypt).toHaveBeenCalledWith('{}');
    });

    it('outra plataforma sem credencial (o DTO já barra) não cria nada', async () => {
      await expect(service.create('user-1', { platform: 'TELEGRAM', label: 'x' })).rejects.toThrow(
        BadRequestException,
      );

      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });
  });

  describe('create: webhook do Discord (#28)', () => {
    it.each([
      ['host interno', JSON.stringify({ webhookUrl: 'http://10.0.0.1/hook' })],
      [
        'metadata da nuvem',
        JSON.stringify({ webhookUrl: 'https://169.254.169.254/api/webhooks/1' }),
      ],
      ['não é JSON', 'https://discord.com/api/webhooks/1/x'],
      ['sem webhookUrl', '{}'],
    ])('%s: 400 sem gravar', async (_caso, credential) => {
      await expect(
        service.create('user-1', { platform: 'DISCORD', label: 'd', credential }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });

    it('webhook oficial é gravado cifrado', async () => {
      prisma.socialConnection.create.mockResolvedValue({ id: 'c1' });
      const credential = JSON.stringify({ webhookUrl: 'https://discord.com/api/webhooks/1/x' });

      await service.create('user-1', { platform: 'DISCORD', label: 'd', credential });

      expect(prisma.socialConnection.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ credential: `enc(${credential})` }),
        }),
      );
    });
  });

  describe('viaPlatformBot não vem do cliente (BR-CHAN-019)', () => {
    const forged = JSON.stringify({ viaPlatformBot: true, chatId: '-100' });

    it('create com viaPlatformBot na credencial: 400 sem gravar', async () => {
      await expect(
        service.create('user-1', { platform: 'TELEGRAM', label: 't', credential: forged }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.socialConnection.create).not.toHaveBeenCalled();
    });

    it('update com viaPlatformBot na credencial: 400 sem gravar', async () => {
      await expect(service.update('user-1', 'c1', { credential: forged })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.socialConnection.updateMany).not.toHaveBeenCalled();
    });

    it('trocar a credencial de conexão do bot do SIL (chat verificado): 400 sem gravar', async () => {
      prisma.socialConnection.findFirst.mockResolvedValue({
        platform: 'TELEGRAM',
        viaPlatformBot: true,
      });

      await expect(
        service.update('user-1', 'c1', { credential: '{"botToken":"x","chatId":"-1"}' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.socialConnection.updateMany).not.toHaveBeenCalled();
    });

    it('só rótulo ou isActive:false em conexão do bot do SIL continua permitido', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
      prisma.socialConnection.findFirst.mockResolvedValue({
        platform: 'TELEGRAM',
        viaPlatformBot: true,
        isActive: true,
      });

      await service.update('user-1', 'c1', { label: 'novo' });
      await service.update('user-1', 'c1', { isActive: false });

      expect(prisma.socialConnection.updateMany).toHaveBeenCalledTimes(2);
    });

    describe('reativar conexão pausada por revogação (bot saiu do chat)', () => {
      beforeEach(() => {
        prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
        prisma.socialConnection.findFirst.mockResolvedValue({
          platform: 'TELEGRAM',
          viaPlatformBot: true,
          isActive: false,
        });
      });

      it('isActive:true com a última auditoria REVOKED: 400 sem gravar', async () => {
        prisma.auditLog.findFirst.mockResolvedValue({ action: 'SOCIAL_CONNECTION_REVOKED' });

        await expect(service.update('user-1', 'c1', { isActive: true })).rejects.toBeInstanceOf(
          BadRequestException,
        );
        expect(prisma.socialConnection.updateMany).not.toHaveBeenCalled();
      });

      it('pausa feita pelo usuário (última auditoria UPDATED): reativa', async () => {
        prisma.auditLog.findFirst.mockResolvedValue({ action: 'SOCIAL_CONNECTION_UPDATED' });

        await service.update('user-1', 'c1', { isActive: true });

        expect(prisma.socialConnection.updateMany).toHaveBeenCalled();
      });

      it('bot próprio (viaPlatformBot=false) reativa sem consultar a auditoria', async () => {
        prisma.socialConnection.findFirst.mockResolvedValue({
          platform: 'TELEGRAM',
          viaPlatformBot: false,
          isActive: false,
        });

        await service.update('user-1', 'c1', { isActive: true });

        expect(prisma.auditLog.findFirst).not.toHaveBeenCalled();
        expect(prisma.socialConnection.updateMany).toHaveBeenCalled();
      });
    });
  });

  describe('update', () => {
    it('atualiza e recifra a credencial quando a conexão pertence ao usuário', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c1', platform: 'TELEGRAM' });

      const result = await service.update('user-1', 'c1', { credential: 'novo-token' });

      expect(prisma.socialConnection.updateMany).toHaveBeenCalledWith({
        where: { id: 'c1', userId: 'user-1' },
        data: { credential: 'enc(novo-token)' },
      });
      expect(result).toEqual({ id: 'c1', platform: 'TELEGRAM' });
    });

    it('lança 404 ao tentar atualizar conexão de outro usuário', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-2', 'c1', { label: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('lança 404 ao tentar atualizar conexão inexistente', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-1', 'inexistente', { label: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('remove quando a conexão pertence ao usuário', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.remove('user-1', 'c1');

      expect(prisma.socialConnection.deleteMany).toHaveBeenCalledWith({
        where: { id: 'c1', userId: 'user-1' },
      });
      expect(result).toEqual({ message: 'Conexão removida com sucesso' });
    });

    it('grava a plataforma nos alvos antes de apagar, para o histórico sobreviver (#70)', async () => {
      prisma.socialConnection.findFirst.mockResolvedValue({ platform: 'TELEGRAM' });
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 1 });

      await service.remove('user-1', 'c1');

      expect(prisma.socialConnection.findFirst).toHaveBeenCalledWith({
        where: { id: 'c1', userId: 'user-1' },
        select: { platform: true },
      });
      expect(prisma.salesPostTarget.updateMany).toHaveBeenCalledWith({
        where: { connectionId: 'c1' },
        data: { platform: 'TELEGRAM' },
      });
      const copied = prisma.salesPostTarget.updateMany.mock.invocationCallOrder[0];
      const deleted = prisma.socialConnection.deleteMany.mock.invocationCallOrder[0];
      expect(copied).toBeLessThan(deleted);
    });

    it('conexão de outro usuário não copia plataforma nenhuma', async () => {
      prisma.socialConnection.findFirst.mockResolvedValue(null);
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-2', 'c1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.salesPostTarget.updateMany).not.toHaveBeenCalled();
    });

    it('promove outro canal a principal antes de apagar a conexão (#478)', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 1 });
      prisma.campaign.findMany.mockResolvedValue([
        { id: 'camp-1', channels: [{ connectionId: 'b' }] },
      ]);

      await service.remove('user-1', 'c1');

      expect(prisma.campaign.update).toHaveBeenCalledWith({
        where: { id: 'camp-1' },
        data: { connectionId: 'b' },
      });
      expect(prisma.campaign.update.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.socialConnection.deleteMany.mock.invocationCallOrder[0],
      );
    });

    it('lança 404 ao tentar remover conexão de outro usuário', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-2', 'c1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lança 404 ao tentar remover conexão inexistente', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('user-1', 'inexistente')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    describe('conexão em uso (#70)', () => {
      it('devolve 409 e não apaga nada quando o canal tem envio agendado ou campanha ativa', async () => {
        prisma.salesPostTarget.count.mockResolvedValue(2);

        await expect(service.remove('user-1', 'c1')).rejects.toBeInstanceOf(ConflictException);

        expect(prisma.socialConnection.deleteMany).not.toHaveBeenCalled();
      });

      it('a checagem é feita com o usuário e o canal da requisição (regra completa em connection-usage.spec)', async () => {
        prisma.socialConnection.deleteMany.mockResolvedValue({ count: 1 });

        await service.remove('user-1', 'c1');

        expect(prisma.salesPostTarget.count).toHaveBeenCalledWith(
          expect.objectContaining({ where: expect.objectContaining({ connectionId: 'c1' }) }),
        );
        expect(prisma.campaign.count).toHaveBeenCalledWith({
          where: { connectionId: 'c1', userId: 'user-1', status: 'ACTIVE' },
        });
      });
    });
  });

  describe('findAll: filtro por plataforma no servidor', () => {
    it('sem plataforma, lista todos os canais do dono', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([]);
      await service.findAll('user-1');
      expect(prisma.socialConnection.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } }),
      );
    });

    it('com plataforma, o filtro vai para o banco (nunca filtrado no cliente)', async () => {
      prisma.socialConnection.findMany.mockResolvedValue([]);
      await service.findAll('user-1', 'DISCORD');
      expect(prisma.socialConnection.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1', platform: 'DISCORD' } }),
      );
    });
  });

  describe('auditoria (#74)', () => {
    const audit = (action: string, entityId: string) => ({
      data: { action, entity: 'SocialConnection', entityId, userId: 'user-1' },
    });

    it('criar grava SOCIAL_CONNECTION_CREATED com o id da conexão criada, na mesma transação', async () => {
      prisma.socialConnection.create.mockResolvedValue({ id: 'c9', platform: 'TELEGRAM' });

      await service.create('user-1', { platform: 'TELEGRAM', label: 'Canal', credential: 'tok' });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.auditLog.create).toHaveBeenCalledWith(audit('SOCIAL_CONNECTION_CREATED', 'c9'));
    });

    it('trocar a credencial grava SOCIAL_CONNECTION_UPDATED', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c1' });

      await service.update('user-1', 'c1', { credential: 'novo-token' });

      expect(prisma.auditLog.create).toHaveBeenCalledWith(audit('SOCIAL_CONNECTION_UPDATED', 'c1'));
    });

    it('ativar ou desativar o canal também grava SOCIAL_CONNECTION_UPDATED', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c1' });

      await service.update('user-1', 'c1', { isActive: false });

      expect(prisma.auditLog.create).toHaveBeenCalledWith(audit('SOCIAL_CONNECTION_UPDATED', 'c1'));
    });

    it('mudar só o rótulo não grava auditoria', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c1' });

      await service.update('user-1', 'c1', { label: 'Novo nome' });

      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('remover grava SOCIAL_CONNECTION_REVOKED', async () => {
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 1 });

      await service.remove('user-1', 'c1');

      expect(prisma.auditLog.create).toHaveBeenCalledWith(audit('SOCIAL_CONNECTION_REVOKED', 'c1'));
    });

    it('conexão de outro usuário (404): não grava auditoria', async () => {
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 0 });
      prisma.socialConnection.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.update('user-2', 'c1', { credential: 'x' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.remove('user-2', 'c1')).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('o registro nunca carrega credencial nem rótulo', async () => {
      prisma.socialConnection.create.mockResolvedValue({ id: 'c9' });
      prisma.socialConnection.updateMany.mockResolvedValue({ count: 1 });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: 'c9' });

      await service.create('user-1', {
        platform: 'TELEGRAM',
        label: 'rotulo-secreto',
        credential: 'token-secreto',
      });
      await service.update('user-1', 'c9', { credential: 'outro-token-secreto' });

      const gravado = JSON.stringify(prisma.auditLog.create.mock.calls);
      expect(gravado).not.toContain('token-secreto');
      expect(gravado).not.toContain('rotulo-secreto');
    });
  });
});
