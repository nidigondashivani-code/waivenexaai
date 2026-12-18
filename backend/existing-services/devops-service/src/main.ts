import { createApp } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';
import { API_PREFIX, createHttpServer } from './http/server.ts';
import { configureLogger, log } from './log.ts';

function start(): void {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    process.stderr.write(`${JSON.stringify({ level: 'error', time: new Date().toISOString(), msg: 'invalid_configuration', error: err instanceof ConfigError ? err.message : String(err) })}\n`);
    process.exit(1);
  }
  configureLogger(config.logLevel, { service: config.serviceName, environment: config.appEnv });

  let app;
  try {
    app = createApp(config);
  } catch (err) {
    log('error', 'invalid_configuration', { error: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  }
  if (!app.authenticator.enabled) log('warn', 'auth_disabled', { detail: 'No DEVOPS_API_TOKENS or DEVOPS_JWT_SECRET: every API call is refused with 401' });

  const { server, setReady } = createHttpServer(app);
  server.listen(config.port, config.host, () => {
    log('info', 'started', {
      port: config.port,
      prefix: API_PREFIX,
      orchestrator: config.orchestrator,
      ciProvider: config.ci.provider,
      prometheus: Boolean(config.prometheusUrl),
      loki: Boolean(config.lokiUrl),
      alertmanager: Boolean(config.alertmanagerUrl),
      healthTargets: app.services.healthTargets.length,
      version: config.version,
    });
  });

  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    log('info', 'shutting_down', { signal });
    setReady(false);
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
