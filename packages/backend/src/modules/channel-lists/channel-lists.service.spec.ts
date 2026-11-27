import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ChannelListsService } from './channel-lists.service';

const U1 = 'user-1';
const LIST = 'list-1';
const CONN = 'conn-1';

function p2002(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

function build() {
  const prisma = {
    channelList: {
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    channelListItem: { create: jest.fn(), deleteMany: jest.fn() },
    socialConnection: { findFirst: jest.fn() },
  };
  const planAccess = {
    assertCanCreateChannelList: jest.fn().mockResolvedValue(undefined),
    assertCanAddChannelListItem: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ChannelListsService(
    prisma as unknown as PrismaService,
    planAccess as unknown as PlanAccessService,
  );
  return { service, prisma, planAccess };
}

describe('ChannelListsService (#206)', () => {
  describe('addItem', () => {
    it('conexão de outro usuário -> 404, sem criar item nem checar o teto', async () => {
      const { service, prisma, planAccess } = build();
      prisma.channelList.findFirst.mockResolvedValue({ id: LIST });
      prisma.socialConnection.findFirst.mockResolvedValue(null);

      await expect(service.addItem(U1, LIST, 'conn-de-outro')).rejects.toThrow(NotFoundException);

      expect(prisma.socialConnection.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'conn-de-outro', userId: U1 } }),
      );
      expect(planAccess.assertCanAddChannelListItem).not.toHaveBeenCalled();
      expect(prisma.channelListItem.create).not.toHaveBeenCalled();
    });

    it('lista de outro usuário -> 404 com consulta escopada por userId', async () => {
      const { service, prisma } = build();
      prisma.channelList.findFirst.mockResolvedValue(null);

      await expect(service.addItem(U1, 'lista-de-outro', CONN)).rejects.toThrow(NotFoundException);

      expect(prisma.channelList.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'lista-de-outro', userId: U1 } }),
      );
      expect(prisma.socialConnection.findFirst).not.toHaveBeenCalled();
    });

    it('teto de itens do plano estourado -> 403 e nada é criado', async () => {
      const { service, prisma, planAccess } = build();
      prisma.channelList.findFirst.mockResolvedValue({ id: LIST });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: CONN });
      planAccess.assertCanAddChannelListItem.mockRejectedValue(new ForbiddenException('limite'));

      await expect(service.addItem(U1, LIST, CONN)).rejects.toThrow(ForbiddenException);

      expect(planAccess.assertCanAddChannelListItem).toHaveBeenCalledWith(U1, LIST);
      expect(prisma.channelListItem.create).not.toHaveBeenCalled();
    });

    it('cria o item e devolve a lista sem `credential`', async () => {
      const { service, prisma } = build();
      prisma.channelList.findFirst.mockResolvedValue({ id: LIST });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: CONN });
      prisma.channelListItem.create.mockResolvedValue({});

      await service.addItem(U1, LIST, CONN);

      expect(prisma.channelListItem.create).toHaveBeenCalledWith({
        data: { channelListId: LIST, socialConnectionId: CONN },
      });
      const lastFind = prisma.channelList.findFirst.mock.calls.at(-1)?.[0];
      expect(JSON.stringify(lastFind.select)).not.toContain('credential');
    });

    it('mesma conexão duas vezes -> 409', async () => {
      const { service, prisma } = build();
      prisma.channelList.findFirst.mockResolvedValue({ id: LIST });
      prisma.socialConnection.findFirst.mockResolvedValue({ id: CONN });
      prisma.channelListItem.create.mockRejectedValue(p2002());

      await expect(service.addItem(U1, LIST, CONN)).rejects.toThrow(ConflictException);
    });
  });

  describe('create / rename / remove', () => {
    it('create checa o teto do plano antes de gravar e grava com o userId do token', async () => {
      const { service, prisma, planAccess } = build();
      prisma.channelList.create.mockResolvedValue({ id: LIST });

      await service.create(U1, 'Promoções');

      expect(planAccess.assertCanCreateChannelList).toHaveBeenCalledWith(U1);
      expect(prisma.channelList.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { userId: U1, name: 'Promoções' } }),
      );
    });

    it('teto de listas estourado -> 403 sem gravar', async () => {
      const { service, prisma, planAccess } = build();
      planAccess.assertCanCreateChannelList.mockRejectedValue(new ForbiddenException('limite'));

      await expect(service.create(U1, 'Outra')).rejects.toThrow(ForbiddenException);
      expect(prisma.channelList.create).not.toHaveBeenCalled();
    });

    it('nome repetido do mesmo usuário -> 409 (create e rename)', async () => {
      const { service, prisma } = build();
      prisma.channelList.create.mockRejectedValue(p2002());
      prisma.channelList.updateMany.mockRejectedValue(p2002());

      await expect(service.create(U1, 'Promoções')).rejects.toThrow(ConflictException);
      await expect(service.rename(U1, LIST, 'Promoções')).rejects.toThrow(ConflictException);
    });

    it('rename e remove de lista alheia -> 404, sempre com where { id, userId }', async () => {
      const { service, prisma } = build();
      prisma.channelList.updateMany.mockResolvedValue({ count: 0 });
      prisma.channelList.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.rename(U1, 'x', 'Novo')).rejects.toThrow(NotFoundException);
      await expect(service.remove(U1, 'x')).rejects.toThrow(NotFoundException);

      expect(prisma.channelList.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'x', userId: U1 } }),
      );
      expect(prisma.channelList.deleteMany).toHaveBeenCalledWith({
        where: { id: 'x', userId: U1 },
      });
    });
  });

  describe('listagem e leitura', () => {
    it('findAll e findOne filtram por userId; findOne alheia -> 404', async () => {
      const { service, prisma } = build();
      prisma.channelList.findFirst.mockResolvedValue(null);

      await service.findAll(U1);
      await expect(service.findOne(U1, 'x')).rejects.toThrow(NotFoundException);

      expect(prisma.channelList.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: U1 } }),
      );
      expect(prisma.channelList.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'x', userId: U1 } }),
      );
    });
  });

  describe('removeItem', () => {
    it('remove só o item da lista do próprio usuário (where com channelList.userId)', async () => {
      const { service, prisma } = build();
      prisma.channelListItem.deleteMany.mockResolvedValue({ count: 1 });
      prisma.channelList.findFirst.mockResolvedValue({ id: LIST, items: [] });

      await service.removeItem(U1, LIST, CONN);

      expect(prisma.channelListItem.deleteMany).toHaveBeenCalledWith({
        where: { channelListId: LIST, socialConnectionId: CONN, channelList: { userId: U1 } },
      });
      expect(prisma.channelList.deleteMany).not.toHaveBeenCalled();
    });

    it('item inexistente ou de lista alheia -> 404', async () => {
      const { service, prisma } = build();
      prisma.channelListItem.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.removeItem(U1, LIST, CONN)).rejects.toThrow(NotFoundException);
    });
  });
});

// Sem Postgres local, a garantia "apagar a conexão remove só o item, não a lista" é conferida no
// schema (a cascata é do banco); o e2e com banco fica para o CI.
describe('schema.prisma: cascatas de ChannelList (#206)', () => {
  const schema = readFileSync(join(__dirname, '../../../prisma/schema.prisma'), 'utf8');
  const block = (name: string): string =>
    schema.match(new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? '';

  it('o item cai em cascata com a conexão e com a lista; a lista não depende da conexão', () => {
    const item = block('ChannelListItem');
    expect(item).toMatch(/socialConnection\s+SocialConnection\s+@relation\([^)]*onDelete: Cascade/);
    expect(item).toMatch(/channelList\s+ChannelList\s+@relation\([^)]*onDelete: Cascade/);
    expect(item).toContain('@@unique([channelListId, socialConnectionId])');
    expect(block('ChannelList')).not.toMatch(/SocialConnection\b/);
  });
});
