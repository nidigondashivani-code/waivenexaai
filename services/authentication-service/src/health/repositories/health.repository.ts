import { Injectable } from '@nestjs/common';
import { PrismaService, type DatabaseHealth } from '../../prisma/prisma.service.js';

/** Database reachability probe (`SELECT 1` via PrismaService). */
@Injectable()
export class HealthRepository {
  constructor(private readonly prisma: PrismaService) {}

  ping(): Promise<DatabaseHealth> {
    return this.prisma.check();
  }
}
