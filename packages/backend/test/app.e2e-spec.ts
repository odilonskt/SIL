import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from './../src/app.module';

describe('AppController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    // Replica o essencial do bootstrap real em src/main.ts (prefixo global +
    // cookie parser) — sem isso as rotas reais (com prefixo /api/v1) não
    // existiriam neste app de teste.
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1', { exclude: ['docs'] });
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/v1/status é pública e responde mesmo sem um usuário autenticado', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/status');

    // 200 (tudo ok) ou 503 (algum serviço indisponível, ex.: sem Postgres/
    // Redis reais neste ambiente) são ambos respostas válidas - o que este
    // teste garante é que a rota é alcançável e pública, não que os serviços
    // dependentes estejam de pé.
    expect([200, 503]).toContain(response.status);
    expect(response.body).toHaveProperty('status');
    expect(response.body).toHaveProperty('services');
  });

  it('uma rota protegida sem cookie de sessão retorna 401, não vaza dados', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/auth/me');

    expect(response.status).toBe(401);
  });
});
