import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { API_PREFIX, ENVELOPE_PREFIX } from '#app/constants/api.js';
import { createContainer } from '#app/container/index.js';
import { createRouteGuards } from '#app/middleware/index.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { envelopeRoutes } from '#app/routes/api/index.js';
import { apiRoutes, type MountedRoutes } from '#app/routes/index.js';
import { createMailMock } from '../../support/mail-mock.js';

const METHODS = ['get', 'put', 'post', 'patch', 'delete'];

function operations(prefix: string, mounted: MountedRoutes[]): string[] {
  return mounted.flatMap(({ path, router }) =>
    router.stack.flatMap(({ route }) => {
      if (!route) return [];
      const methods = Object.keys((route as unknown as { methods: Record<string, boolean> }).methods);
      return [route.path as string | string[]].flat().flatMap((sub) => {
        const full = (prefix + path + sub).replace(/\/$/, '').replace(/[:*](\w+)/g, '{$1}');
        return methods.filter((m) => METHODS.includes(m)).map((m) => `${m} ${full}`);
      });
    }),
  );
}

describe('docs/openapi.json', () => {
  it('documents every route, and no route that does not exist', () => {
    const container = createContainer({ prisma: {} as PrismaService, mail: createMailMock() });
    const guards = createRouteGuards(container);
    const routes = [...operations(API_PREFIX, apiRoutes(container, guards)), ...operations(ENVELOPE_PREFIX, envelopeRoutes(container, guards))];
    const { paths } = JSON.parse(readFileSync('docs/openapi.json', 'utf8')) as { paths: Record<string, Record<string, unknown>> };
    const documented = Object.entries(paths).flatMap(([path, item]) =>
      Object.keys(item).filter((m) => METHODS.includes(m)).map((m) => `${m} ${path}`),
    );
    expect([...new Set(routes)].filter((r) => !documented.includes(r))).toEqual([]);
    expect(documented.filter((d) => !routes.includes(d))).toEqual([]);
  });
});
