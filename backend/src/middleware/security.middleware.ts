import cookieParser from 'cookie-parser';
import cors from 'cors';
import { json, type Request, type RequestHandler, urlencoded } from 'express';
import helmet from 'helmet';
import type { AppConfigService } from '#app/config/app-config.service.js';

/** Security headers, cookies, CORS (only the web app's origin, with credentials) and bounded body parsers. */
export function securityMiddleware(config: AppConfigService): RequestHandler[] {
  return [
    helmet({
      // Swagger UI needs inline scripts/styles in development; API responses are JSON.
      contentSecurityPolicy: config.isProduction ? undefined : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
    cookieParser(),
    cors({
      origin: [config.frontendUrl],
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-organization-id', 'x-workspace-id', 'x-api-key', 'x-voice-provider-key', 'x-voice-provider-config'],
      exposedHeaders: [
        'x-request-id', 'retry-after', 'content-disposition',
        // Voice Platform audio responses
        'x-voice-provider', 'x-voice-id', 'x-voice-characters', 'x-voice-latency-ms', 'x-voice-generation-id', 'x-voice-request-id',
      ],
    }),
    json({
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
    urlencoded({ extended: true }),
  ];
}
