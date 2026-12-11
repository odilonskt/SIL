import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';
import { resolveLogLevels } from './config/log-levels';
import { uploadsStaticOptions } from './config/static-assets';
import { applyBodyParsers } from './config/canvas-body-parser';
import { applyTrustProxy } from './config/trust-proxy';
import { configureFetchTimeout } from './modules/shared/http/fetch-with-timeout';

async function bootstrap() {
  // bodyParser: false: os parsers de corpo vêm de applyBodyParsers (config/canvas-body-parser.ts), que mantém o
  // req.rawBody (Buffer) em toda rota, necessário pra verificar a assinatura Ed25519 do Discord sobre os bytes exatos
  // do corpo (ver DiscordInteractionsController), e dá um limite maior só a /canvas/designs.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  // Sem isto o Nest não escuta SIGTERM, e o Node como PID 1 do container o ignora: o `docker stop` espera o
  // prazo e mata com SIGKILL no meio de jobs do BullMQ. Com os hooks, o Nest fecha os workers (que esperam
  // o job atual terminar) e as conexões antes de sair.
  app.enableShutdownHooks();
  const configService = app.get(ConfigService);
  app.useLogger(resolveLogLevels(configService.get<string>('LOG_LEVEL')));
  applyTrustProxy(app, configService.get<number>('TRUST_PROXY_HOPS') ?? 0);
  configureFetchTimeout(configService.get<number>('HTTP_FETCH_TIMEOUT_MS') ?? 15_000);

  // Middleware
  const isProduction = configService.get('NODE_ENV') === 'production';
  app.use(
    helmet({
      // A API não serve HTML/scripts pro navegador (é consumida via
      // fetch/axios pelo frontend Next.js, que roda em outra origem e tem
      // sua própria CSP) — em produção liga uma CSP restritiva (a API não
      // deveria carregar nenhum recurso externo). Em dev deixa desligada só
      // pra não quebrar o Swagger UI em /docs, que só existe fora de
      // produção mesmo (ver `SwaggerModule.setup` abaixo).
      contentSecurityPolicy: isProduction
        ? {
            directives: {
              defaultSrc: ["'none'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
    }),
  );
  // Estático de uploads (avatares) DEPOIS do helmet, para receber os headers de segurança;
  // `nosniff` e CORP cross-origin ficam em config/static-assets.ts.
  app.useStaticAssets(join(process.cwd(), 'uploads'), uploadsStaticOptions);

  app.use(cookieParser());

  // Prefixo global da API (deixa /docs fora, para o Swagger ficar em /docs)
  app.setGlobalPrefix('api/v1', { exclude: ['docs'] });

  // Global pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // CORS
  app.enableCors({
    origin: configService.get('FRONTEND_URL') || 'http://localhost:3000',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cookie'],
  });

  // Depois do helmet e do CORS: os 413/400/415 do parser saem com os headers de segurança e de CORS. Nada acima lê req.body
  // (helmet, estático, cookie-parser, CORS); as rotas só são montadas no listen, depois de todos os app.use.
  applyBodyParsers(app);

  // Documentação da API (desabilitada em produção por segurança)
  if (configService.get('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Plataforma de Afiliados — API')
      .setDescription(
        'Geração de links afiliados, catálogo de produtos, planos, assinatura e automação de divulgação (Telegram, Discord, WhatsApp, Instagram).',
      )
      .setVersion('1.0')
      .addCookieAuth('access_token', {
        type: 'apiKey',
        in: 'cookie',
        description: 'JWT emitido em /api/v1/auth/login ou /api/v1/auth/register',
      })
      .build();
    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, swaggerDocument);
  }

  // Sem isto o SIGTERM de um deploy mata o processo na hora: o @nestjs/bullmq só fecha os workers (esperando o job
  // em andamento terminar) e o Prisma e o Redis só desconectam pelos hooks de encerramento do Nest (#60).
  app.enableShutdownHooks();

  const port = configService.get<number>('PORT') ?? 3001;
  await app.listen(port);
  console.log(`🚀 Servidor rodando em: http://localhost:${port}`);
}

bootstrap();
