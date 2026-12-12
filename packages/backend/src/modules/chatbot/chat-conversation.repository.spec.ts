import { ChatConversationRepository } from './chat-conversation.repository';
import type { PrismaService } from '../shared/prisma/prisma.service';

describe('ChatConversationRepository (escopo por userId, #880)', () => {
  const prisma = {
    chatConversation: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    chatMessage: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
    $transaction: jest.fn().mockResolvedValue([]),
  };
  const repo = new ChatConversationRepository(prisma as unknown as PrismaService);
  const cursor = { at: new Date('2026-01-01T00:00:00Z'), id: 'x' };
  beforeEach(() => jest.clearAllMocks());

  it('findOwned filtra por id e userId', async () => {
    await repo.findOwned('u1', 'c1');
    expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', userId: 'u1' } }),
    );
  });

  it('lista de conversas com cursor mantém userId no where e limit+1', async () => {
    await repo.listConversations('u1', 20, cursor);
    const arg = prisma.chatConversation.findMany.mock.calls[0][0];
    expect(arg.where.userId).toBe('u1');
    expect(arg.take).toBe(21);
    expect(arg.orderBy).toEqual([{ lastMessageAt: 'desc' }, { id: 'desc' }]);
  });

  it('mensagens e histórico filtram por conversationId e userId', async () => {
    await repo.listMessages('u1', 'c1', 10, cursor);
    await repo.lastMessages('u1', 'c1', 5);
    for (const call of prisma.chatMessage.findMany.mock.calls) {
      expect(call[0].where).toMatchObject({ conversationId: 'c1', userId: 'u1' });
    }
  });

  it('exclusão alheia devolve false e usa where {id, userId}', async () => {
    expect(await repo.deleteOwned('u2', 'c1')).toBe(false);
    expect(prisma.chatConversation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'c1', userId: 'u2' },
    });
  });
});
