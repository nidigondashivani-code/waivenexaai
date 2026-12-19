import { PrismaService, type DatabaseHealth } from '#app/prisma/prisma.service.js';

/** Database reachability probe (`SELECT 1` via PrismaService). */
export class HealthRepository {
  constructor(private readonly prisma: PrismaService) {}

  ping(): Promise<DatabaseHealth> {
    return this.prisma.check();
  }
}
