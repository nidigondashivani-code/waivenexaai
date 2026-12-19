import { createApp } from './app.js';
import { loadEnvFiles } from './config/load-env.js';
import { API_PREFIX } from './constants/api.js';
import { createContainer } from './container/index.js';
import { Logger } from './logs/logger.js';

const logger = new Logger('Server');
/** Requests still running after this long are cut off during shutdown. */
const SHUTDOWN_GRACE_MS = 10_000;

async function main(): Promise<void> {
  loadEnvFiles();
  const container = createContainer();
  await container.start();

  const port = container.config.get('PORT');
  const server = createApp(container).listen(port, (err?: Error) => {
    if (err) {
      logger.error(`Could not listen on port ${port}: ${err.message}`);
      void container.stop().finally(() => process.exit(1));
      return;
    }
    logger.log(`API listening on http://localhost:${port}${API_PREFIX}`);
    logger.log(`API reference at http://localhost:${port}/docs`);
  });

  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.log(`${signal} received, shutting down`);
    const force = setTimeout(() => server.closeAllConnections(), SHUTDOWN_GRACE_MS);
    server.close(() => {
      clearTimeout(force);
      container.stop().then(
        () => process.exit(0),
        (err: Error) => {
          logger.error(`Shutdown failed: ${err.message}`, err.stack);
          process.exit(1);
        },
      );
    });
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => shutdown(signal));
}

main().catch((err: Error) => {
  logger.error(err.message, err.stack);
  process.exit(1);
});
