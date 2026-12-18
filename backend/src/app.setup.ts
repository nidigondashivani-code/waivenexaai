import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppConfigService } from './config/app-config.service.js';
import { requestIdMiddleware } from './common/controllers/middleware/request-id.middleware.js';
import { createHttpLogger } from './common/controllers/middleware/http-logger.middleware.js';
import { API_PREFIX } from './modules/auth/services/refresh-cookie.service.js';

/** Shared by main.ts and e2e tests so both run the exact same pipeline. */
export function configureApp(app: NestExpressApplication, opts: { swagger?: boolean; shutdownHooks?: boolean } = {}): INestApplication {
  const config = app.get(AppConfigService);

  if (config.get('TRUST_PROXY')) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  if (config.get('NODE_ENV') !== 'test') {
    app.use(createHttpLogger(config.get('LOG_FORMAT') ?? (config.isProduction ? 'json' : 'pretty')));
  }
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
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-organization-id', 'x-workspace-id', 'x-api-key', 'x-voice-provider-key', 'x-voice-provider-config'],
    exposedHeaders: [
      'x-request-id', 'retry-after', 'content-disposition',
      // Voice Platform audio responses
      'x-voice-provider', 'x-voice-id', 'x-voice-characters', 'x-voice-latency-ms', 'x-voice-generation-id', 'x-voice-request-id',
    ],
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
  if (opts.shutdownHooks !== false) app.enableShutdownHooks();

  if (opts.swagger !== false) {
    const doc = new DocumentBuilder()
      .setTitle('WaiveNexa AI — Foundation Platform API')
      .setDescription(
        'Identity, organizations, workspaces, users, departments, teams, RBAC, API keys, webhooks, integrations, ' +
          'notifications, activity & audit logs, storage, billing, security and settings. ' +
          'Authenticate with a session access token (`Authorization: Bearer <jwt>`) or an API key (`x-api-key: wnk_…`). ' +
          'Organization-scoped routes take the organization from the path or the `x-organization-id` header.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'api-key')
      .addCookieAuth(config.get('REFRESH_COOKIE_NAME'), { type: 'apiKey', in: 'cookie' }, 'refresh-cookie')
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, doc), {
      jsonDocumentUrl: 'docs/json',
    });
  }
  return app;
}
