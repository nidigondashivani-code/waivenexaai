import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppConfigService } from './config/app-config.service.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { API_PREFIX } from './auth/refresh-cookie.service.js';

/** Shared by main.ts and e2e tests so both run the exact same pipeline. */
export function configureApp(app: NestExpressApplication, opts: { swagger?: boolean } = {}): INestApplication {
  const config = app.get(AppConfigService);

  if (config.get('TRUST_PROXY')) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      // Swagger UI needs inline scripts/styles; API responses are JSON so CSP matters little here.
      contentSecurityPolicy: config.isProduction ? undefined : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(cookieParser());
  app.enableCors({
    origin: [config.frontendUrl],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-organization-id'],
    exposedHeaders: ['x-request-id', 'retry-after'],
  });

  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: false,
    }),
  );
  app.enableShutdownHooks();

  if (opts.swagger !== false) {
    const doc = new DocumentBuilder()
      .setTitle('WaveNexa AI — Authentication Service')
      .setDescription(
        'Auth, sessions, OAuth, organizations, workspaces and RBAC. ' +
          'Access token: `Authorization: Bearer <token>`. Refresh token: httpOnly cookie scoped to /api/v1/auth/refresh.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth(config.get('REFRESH_COOKIE_NAME'), { type: 'apiKey', in: 'cookie' }, 'refresh-cookie')
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, doc), {
      jsonDocumentUrl: 'docs/json',
    });
  }
  return app;
}
