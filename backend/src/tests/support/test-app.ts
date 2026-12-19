import { createServer, type Server } from 'node:http';
import { createApp } from '#app/app.js';
import { type Container, createContainer } from '#app/container/index.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import type { MailService } from '#app/services/mail/mail.service.js';

export interface TestApp {
  container: Container;
  getHttpServer(): Server;
  /** The application's instance of a service class. */
  get<T>(type: abstract new (...args: never[]) => T): T;
  close(): Promise<void>;
}

/** Boots the real application (same pipeline as server.ts) on an in-memory database and a mail mock. */
export async function createTestApp(overrides: { prisma: unknown; mail: MailService }): Promise<TestApp> {
  const container = createContainer({ prisma: overrides.prisma as PrismaService, mail: overrides.mail });
  await container.start();
  const server = createServer(createApp(container, { docs: false }));
  return {
    container,
    getHttpServer: () => server,
    get<T>(type: abstract new (...args: never[]) => T): T {
      const found = Object.values(container.services).find((s) => s instanceof type);
      if (!found) throw new Error(`${type.name} is not in the container`);
      return found as T;
    },
    async close() {
      if (server.listening) await new Promise((resolve) => server.close(resolve));
      await container.stop();
    },
  };
}
