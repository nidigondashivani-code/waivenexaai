import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';

export interface ApiKeyRequestRecord {
  organizationId: string;
  apiKeyId: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

/** Data access for API key authentication and per-request usage tracking. */
@Injectable()
export class ApiKeyAuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByHash(keyHash: string) {
    return this.prisma.apiKey.findUnique({ where: { keyHash } });
  }

  async userEmail(userId: string): Promise<string | null> {
    return (await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } }))?.email ?? null;
  }

  markUsed(apiKeyId: string, ip: string | null) {
    return this.prisma.apiKey.update({
      where: { id: apiKeyId },
      data: { lastUsedAt: new Date(), lastUsedIp: ip, usageCount: { increment: 1 } },
    });
  }

  incrementDailyUsage(apiKeyId: string, date: Date, failed: boolean) {
    return this.prisma.apiKeyUsage.upsert({
      where: { apiKeyId_date: { apiKeyId, date } },
      create: { apiKeyId, date, count: 1, errors: failed ? 1 : 0 },
      update: { count: { increment: 1 }, ...(failed ? { errors: { increment: 1 } } : {}) },
    });
  }

  logRequest(data: ApiKeyRequestRecord) {
    return this.prisma.apiRequestLog.create({ data });
  }
}
