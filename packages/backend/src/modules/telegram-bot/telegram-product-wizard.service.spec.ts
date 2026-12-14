import { HttpException, HttpStatus } from '@nestjs/common';
import { TelegramProductWizardService } from './telegram-product-wizard.service';
import { AffiliateLinksService } from '../affiliate-links/affiliate-links.service';
import { SalesPostsService } from '../automation/sales-posts.service';
import { CategoriesService } from '../categories/categories.service';
import { ComposerService } from '../composer/composer.service';
import { ProductsService } from '../products/products.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { TelegramApiClient } from './telegram-api.client';

interface PrismaMock {
  telegramConversationState: {
    findUnique: jest.Mock;
    upsert: jest.Mock;
    deleteMany: jest.Mock;
  };
  affiliateLink: { findMany: jest.Mock };
  socialConnection: { findMany: jest.Mock };
  contentTemplate: { findFirst: jest.Mock };
  channelList: { findMany: jest.Mock };
}

describe('TelegramProductWizardService', () => {
  let service: TelegramProductWizardService;
  let prisma: PrismaMock;
  let telegram: { sendMessage: jest.Mock };
  let categories: { findAll: jest.Mock };
  let affiliateLinks: { create: jest.Mock };
  let salesPosts: { create: jest.Mock };
  let products: { suggest: jest.Mock };
  let planAccess: { hasAutomationAccess: jest.Mock };
  let composer: { compose: jest.Mock };

  beforeEach(() => {
    prisma = {
      telegramConversationState: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
      },
      affiliateLink: { findMany: jest.fn() },
      socialConnection: { findMany: jest.fn() },
      contentTemplate: { findFirst: jest.fn() },
      channelList: { findMany: jest.fn() },
    };
    telegram = { sendMessage: jest.fn().mockResolvedValue(undefined) };
    categories = { findAll: jest.fn() };
    affiliateLinks = { create: jest.fn() };
    salesPosts = { create: jest.fn() };
    products = { suggest: jest.fn() };
    planAccess = { hasAutomationAccess: jest.fn().mockResolvedValue(true) };
    composer = { compose: jest.fn() };

    service = new TelegramProductWizardService(
      prisma as unknown as PrismaService,
      telegram as unknown as TelegramApiClient,
      categories as unknown as CategoriesService,
      affiliateLinks as unknown as AffiliateLinksService,
      salesPosts as unknown as SalesPostsService,
      products as unknown as ProductsService,
      planAccess as unknown as PlanAccessService,
      composer as unknown as ComposerService,
    );
  });

  describe('colar o link no privado', () => {
    const URL_ = 'https://www.amazon.com.br/dp/B0TEST';
    const savedState = (draft: object, step = 'COLAR_CONFIRMA') =>
      prisma.telegramConversationState.findUnique.mockResolvedValue({ step, draft });

    beforeEach(() => {
      prisma.contentTemplate.findFirst.mockResolvedValue({ id: 'tpl-1' });
    });

    it('com uma só lista, pede confirmação sem publicar', async () => {
      prisma.channelList.findMany.mockResolvedValue([
        { id: 'l1', name: 'Ofertas', _count: { items: 2 } },
      ]);

      await service.startColarLink('user-1', 'chat-1', URL_);

      expect(prisma.telegramConversationState.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ step: 'COLAR_CONFIRMA' }),
        }),
      );
      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringContaining('Ofertas'),
      );
      expect(composer.compose).not.toHaveBeenCalled();
    });

    it('com várias listas, pergunta qual', async () => {
      prisma.channelList.findMany.mockResolvedValue([
        { id: 'l1', name: 'A', _count: { items: 1 } },
        { id: 'l2', name: 'B', _count: { items: 3 } },
      ]);

      await service.startColarLink('user-1', 'chat-1', URL_);

      expect(telegram.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringContaining('1) A'));
      expect(composer.compose).not.toHaveBeenCalled();
    });

    it('sem modelo com {link}, avisa e não segue', async () => {
      prisma.contentTemplate.findFirst.mockResolvedValue(null);

      await service.startColarLink('user-1', 'chat-1', URL_);

      expect(telegram.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringMatching(/modelo/i));
      expect(prisma.channelList.findMany).not.toHaveBeenCalled();
    });

    it('sem plano de automação, recusa antes de consultar o banco', async () => {
      planAccess.hasAutomationAccess.mockResolvedValue(false);

      await service.startColarLink('user-1', 'chat-1', URL_);

      expect(prisma.contentTemplate.findFirst).not.toHaveBeenCalled();
    });

    it('"sim" responde com a lista gravada (não a última pergunta mostrada)', async () => {
      savedState({
        colarUrl: URL_,
        templateId: 'tpl-1',
        channelListId: 'l2',
        listChoices: [
          { id: 'l1', label: 'A (1 canal)', name: 'A' },
          { id: 'l2', label: 'B (3 canais)', name: 'B' },
        ],
        idempotencyKey: 'tg:abc',
      });
      composer.compose.mockResolvedValue({ affiliateLink: { shortUrl: 'https://s.io/x' } });

      await service.handleFreeText('user-1', 'chat-1', 'sim');

      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringMatching(/na lista B!/),
      );
    });

    it('"sim" publica pelo compose com a chave de idempotência do rascunho', async () => {
      savedState({
        colarUrl: URL_,
        templateId: 'tpl-1',
        channelListId: 'l1',
        idempotencyKey: 'tg:abc',
      });
      composer.compose.mockResolvedValue({ affiliateLink: { shortUrl: 'https://s.io/x' } });

      await service.handleFreeText('user-1', 'chat-1', 'sim');

      expect(composer.compose).toHaveBeenCalledWith(
        'user-1',
        { productUrl: URL_, templateId: 'tpl-1', channelListId: 'l1', mode: 'publish' },
        'tg:abc',
      );
      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringContaining('https://s.io/x'),
      );
    });

    it('falha só no aviso de sucesso não vira "não consegui divulgar"', async () => {
      savedState({
        colarUrl: URL_,
        templateId: 'tpl-1',
        channelListId: 'l1',
        idempotencyKey: 'tg:abc',
      });
      composer.compose.mockResolvedValue({ affiliateLink: { shortUrl: 'https://s.io/x' } });
      telegram.sendMessage.mockRejectedValueOnce(new Error('rede'));

      await service.handleFreeText('user-1', 'chat-1', 'sim');

      expect(composer.compose).toHaveBeenCalledTimes(1);
      expect(telegram.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('lista todas as listas do usuário, até 30', async () => {
      prisma.channelList.findMany.mockResolvedValue(
        Array.from({ length: 12 }, (_, i) => ({
          id: `l${i}`,
          name: `L${i}`,
          _count: { items: 1 },
        })),
      );

      await service.startColarLink('user-1', 'chat-1', URL_);

      expect(prisma.channelList.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 30 }),
      );
      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringContaining('12) L11'),
      );
    });

    it('qualquer outra resposta cancela sem publicar', async () => {
      savedState({
        colarUrl: URL_,
        templateId: 'tpl-1',
        channelListId: 'l1',
        idempotencyKey: 'tg:abc',
      });

      await service.handleFreeText('user-1', 'chat-1', 'não');

      expect(composer.compose).not.toHaveBeenCalled();
      expect(prisma.telegramConversationState.deleteMany).toHaveBeenCalled();
    });

    it('erro do compose vira mensagem amigável', async () => {
      savedState({
        colarUrl: URL_,
        templateId: 'tpl-1',
        channelListId: 'l1',
        idempotencyKey: 'tg:abc',
      });
      composer.compose.mockRejectedValue(
        new HttpException('Loja não suportada', HttpStatus.BAD_REQUEST),
      );

      await service.handleFreeText('user-1', 'chat-1', 'sim');

      expect(telegram.sendMessage).toHaveBeenCalledWith('chat-1', 'Loja não suportada');
    });
  });

  describe('cancel', () => {
    it('limpa o estado e confirma', async () => {
      await service.cancel('user-1', 'chat-1');

      expect(prisma.telegramConversationState.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringMatching(/cancelada/i),
      );
    });
  });

  describe('/montarproduto — fluxo completo', () => {
    it('vai de nome até URL reconhecida, sugere o produto e gera o link', async () => {
      // 1) inicia
      await service.startMontarProduto('user-1', 'chat-1');
      expect(prisma.telegramConversationState.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({ create: expect.objectContaining({ step: 'PRODUCT_NAME' }) }),
      );

      // 2) nome
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_NAME',
        draft: {},
      });
      await service.handleFreeText('user-1', 'chat-1', 'Fone Bluetooth X');
      expect(prisma.telegramConversationState.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ step: 'PRODUCT_DESCRIPTION' }),
        }),
      );

      // 3) descrição
      categories.findAll.mockResolvedValue([
        { id: 'cat-1', name: 'Eletrônicos' },
        { id: 'cat-2', name: 'Casa' },
      ]);
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_DESCRIPTION',
        draft: { name: 'Fone Bluetooth X' },
      });
      await service.handleFreeText('user-1', 'chat-1', 'Um fone sem fio muito bom');
      expect(prisma.telegramConversationState.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({ update: expect.objectContaining({ step: 'PRODUCT_CATEGORY' }) }),
      );

      // 4) categoria (case-insensitive)
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_CATEGORY',
        draft: { name: 'Fone Bluetooth X', description: 'Um fone sem fio muito bom' },
      });
      await service.handleFreeText('user-1', 'chat-1', 'eletrônicos');
      expect(prisma.telegramConversationState.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            step: 'PRODUCT_URL',
            draft: expect.objectContaining({ categoryId: 'cat-1' }),
          }),
        }),
      );

      // 5) URL de marketplace reconhecido -> finaliza
      products.suggest.mockResolvedValue({ id: 'prod-1', name: 'Fone Bluetooth X' });
      affiliateLinks.create.mockResolvedValue({ shortUrl: 'https://short/abc' });
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_URL',
        draft: {
          name: 'Fone Bluetooth X',
          description: 'Um fone sem fio muito bom',
          categoryId: 'cat-1',
        },
      });
      await service.handleFreeText(
        'user-1',
        'chat-1',
        'https://www.mercadolivre.com.br/produto/123',
      );

      expect(products.suggest).toHaveBeenCalledWith('user-1', {
        name: 'Fone Bluetooth X',
        description: 'Um fone sem fio muito bom',
        categoryId: 'cat-1',
      });
      expect(affiliateLinks.create).toHaveBeenCalledWith('user-1', {
        marketplace: 'MERCADO_LIVRE',
        productUrl: 'https://www.mercadolivre.com.br/produto/123',
        productId: 'prod-1',
      });
      expect(prisma.telegramConversationState.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
      expect(telegram.sendMessage).toHaveBeenLastCalledWith(
        'chat-1',
        expect.stringMatching(/aguardando aprovação/i),
      );
    });

    it('pede a categoria de novo quando o nome digitado não bate com nenhuma', async () => {
      categories.findAll.mockResolvedValue([{ id: 'cat-1', name: 'Eletrônicos' }]);
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_CATEGORY',
        draft: { name: 'x', description: 'y' },
      });

      await service.handleFreeText('user-1', 'chat-1', 'Categoria Inexistente');

      expect(prisma.telegramConversationState.upsert).not.toHaveBeenCalled();
      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringMatching(/não encontrada/i),
      );
    });

    it('pede o marketplace manualmente quando a URL não é reconhecida, depois finaliza', async () => {
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_URL',
        draft: { name: 'x', description: 'y', categoryId: 'cat-1' },
      });
      await service.handleFreeText('user-1', 'chat-1', 'https://loja-desconhecida.exemplo.com/p/1');

      expect(prisma.telegramConversationState.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ step: 'PRODUCT_MARKETPLACE_MANUAL' }),
        }),
      );

      products.suggest.mockResolvedValue({ id: 'prod-1', name: 'x' });
      affiliateLinks.create.mockResolvedValue({ shortUrl: 'https://short/abc' });
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_MARKETPLACE_MANUAL',
        draft: {
          name: 'x',
          description: 'y',
          categoryId: 'cat-1',
          productUrl: 'https://loja-desconhecida.exemplo.com/p/1',
        },
      });
      await service.handleFreeText('user-1', 'chat-1', 'shopee');

      expect(products.suggest).toHaveBeenCalled();
      expect(affiliateLinks.create).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ marketplace: 'SHOPEE' }),
      );
    });

    it('avisa o limite diário de sugestões, sem gerar link e sem deixar o webhook falhar (#81)', async () => {
      products.suggest.mockRejectedValue(
        new HttpException(
          'Limite diário de sugestões de produto atingido. Tente novamente mais tarde.',
          HttpStatus.TOO_MANY_REQUESTS,
        ),
      );
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'PRODUCT_MARKETPLACE_MANUAL',
        draft: {
          name: 'x',
          description: 'y',
          categoryId: 'cat-1',
          productUrl: 'https://loja-desconhecida.exemplo.com/p/1',
        },
      });

      await expect(service.handleFreeText('user-1', 'chat-1', 'shopee')).resolves.toBeUndefined();

      expect(affiliateLinks.create).not.toHaveBeenCalled();
      expect(telegram.sendMessage).toHaveBeenLastCalledWith(
        'chat-1',
        expect.stringContaining('Limite diário'),
      );
    });
  });

  describe('/divulgar', () => {
    it('avisa quando não há link de produto aprovado', async () => {
      prisma.affiliateLink.findMany.mockResolvedValue([]);

      await service.startDivulgar('user-1', 'chat-1');

      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringMatching(/não tem nenhum link/i),
      );
      expect(prisma.telegramConversationState.upsert).not.toHaveBeenCalled();
    });

    it('fluxo completo: escolhe link, escolhe canal, manda mensagem e cria o post', async () => {
      prisma.affiliateLink.findMany.mockResolvedValue([
        { id: 'link-1', marketplace: 'MERCADO_LIVRE', product: { name: 'Fone X' } },
      ]);
      await service.startDivulgar('user-1', 'chat-1');

      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'DIVULGAR_LINK',
        draft: { linkChoices: [{ affiliateLinkId: 'link-1', label: 'Fone X (MERCADO_LIVRE)' }] },
      });
      prisma.socialConnection.findMany.mockResolvedValue([
        { id: 'conn-1', platform: 'TELEGRAM', label: 'Canal principal' },
      ]);
      await service.handleFreeText('user-1', 'chat-1', '1');
      expect(prisma.telegramConversationState.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            step: 'DIVULGAR_CHANNEL',
            draft: expect.objectContaining({ affiliateLinkId: 'link-1' }),
          }),
        }),
      );

      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'DIVULGAR_CHANNEL',
        draft: {
          affiliateLinkId: 'link-1',
          connectionChoices: [{ connectionId: 'conn-1', label: 'TELEGRAM — Canal principal' }],
        },
      });
      await service.handleFreeText('user-1', 'chat-1', '1');
      expect(prisma.telegramConversationState.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            step: 'DIVULGAR_MESSAGE',
            draft: expect.objectContaining({ connectionId: 'conn-1' }),
          }),
        }),
      );

      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'DIVULGAR_MESSAGE',
        draft: { affiliateLinkId: 'link-1', connectionId: 'conn-1' },
      });
      await service.handleFreeText('user-1', 'chat-1', 'Oferta imperdível, corre!');

      expect(salesPosts.create).toHaveBeenCalledWith('user-1', {
        message: 'Oferta imperdível, corre!',
        affiliateLinkId: 'link-1',
        connectionIds: ['conn-1'],
      });
      expect(prisma.telegramConversationState.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
      // plano conferido na abertura e de novo imediatamente antes de criar o post
      expect(planAccess.hasAutomationAccess).toHaveBeenCalledTimes(2);
      expect(planAccess.hasAutomationAccess).toHaveBeenCalledWith('user-1');
    });

    describe('plano com automação (BR-PUB-003)', () => {
      const PLAN_MESSAGE = /Profissional e Agência/;

      function mockLastStep(): void {
        prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
          step: 'DIVULGAR_MESSAGE',
          draft: { affiliateLinkId: 'link-1', connectionId: 'conn-1' },
        });
      }

      it('plano sem automação não abre o fluxo: não lista links nem grava estado', async () => {
        planAccess.hasAutomationAccess.mockResolvedValue(false);

        await service.startDivulgar('user-1', 'chat-1');

        expect(planAccess.hasAutomationAccess).toHaveBeenCalledWith('user-1');
        expect(telegram.sendMessage).toHaveBeenCalledWith(
          'chat-1',
          expect.stringMatching(PLAN_MESSAGE),
        );
        expect(prisma.affiliateLink.findMany).not.toHaveBeenCalled();
        expect(prisma.telegramConversationState.upsert).not.toHaveBeenCalled();
        expect(salesPosts.create).not.toHaveBeenCalled();
      });

      it('plano perdido no último passo: limpa o estado e não cria o post', async () => {
        planAccess.hasAutomationAccess.mockResolvedValue(false);
        mockLastStep();

        await service.handleFreeText('user-1', 'chat-1', 'Oferta imperdível, corre!');

        expect(salesPosts.create).not.toHaveBeenCalled();
        expect(prisma.telegramConversationState.deleteMany).toHaveBeenCalledWith({
          where: { userId: 'user-1' },
        });
        expect(telegram.sendMessage).toHaveBeenCalledWith(
          'chat-1',
          expect.stringMatching(PLAN_MESSAGE),
        );
        expect(telegram.sendMessage).not.toHaveBeenCalledWith(
          'chat-1',
          expect.stringMatching(/Post agendado/),
        );
      });

      it('erro ao consultar o plano no último passo: não cria o post e avisa sem vazar o erro', async () => {
        planAccess.hasAutomationAccess.mockRejectedValue(new Error('db down: segredo-interno'));
        mockLastStep();

        await service.handleFreeText('user-1', 'chat-1', 'Oferta imperdível, corre!');

        expect(salesPosts.create).not.toHaveBeenCalled();
        expect(telegram.sendMessage).toHaveBeenCalledWith(
          'chat-1',
          expect.stringMatching(/Não consegui agendar/),
        );
        expect(telegram.sendMessage).not.toHaveBeenCalledWith(
          'chat-1',
          expect.stringContaining('segredo-interno'),
        );
      });
    });

    it('rejeita uma escolha de número fora da faixa', async () => {
      prisma.telegramConversationState.findUnique.mockResolvedValueOnce({
        step: 'DIVULGAR_LINK',
        draft: { linkChoices: [{ affiliateLinkId: 'link-1', label: 'Fone X' }] },
      });

      await service.handleFreeText('user-1', 'chat-1', '99');

      expect(prisma.telegramConversationState.upsert).not.toHaveBeenCalled();
      expect(telegram.sendMessage).toHaveBeenCalledWith(
        'chat-1',
        expect.stringMatching(/número da opção/i),
      );
    });
  });
});
