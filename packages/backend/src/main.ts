import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // Middleware
  app.use(
    helmet({
      // A API não serve HTML/scripts pro navegador (é consumida via
      // fetch/axios pelo frontend Next.js, que roda em outra origem e tem
      // sua própria CSP) — desliga a CSP padrão do Helmet pra não quebrar o
      // Swagger UI em /docs, mas mantém todos os outros headers (HSTS,
      // X-Content-Type-Options, X-Frame-Options, etc.).
      contentSecurityPolicy: false,
    }),
  );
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

  const port = configService.get('PORT') || 3001; // ← Porta 3001
  await app.listen(port);
  console.log(`🚀 Servidor rodando em: http://localhost:${port}`);
}

bootstrap();
