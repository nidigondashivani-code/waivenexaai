import { Injectable } from '@nestjs/common';
import { PrismaService } from '#database/prisma.service.js';
import type { Holiday } from '#database/generated/prisma/client.js';

/** Data access for the holiday calendar. */
@Injectable()
export class HolidaysRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** All holidays, or (with `year`) recurring ones plus those dated in that year; oldest first. */
  findAll(organizationId: string, year?: number): Promise<Holiday[]> {
    return this.prisma.holiday.findMany({
      where: year
        ? {
            organizationId,
            OR: [
              { recurring: true },
              { date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
            ],
          }
        : { organizationId },
      orderBy: { date: 'asc' },
    });
  }

  findById(id: string): Promise<Holiday | null> {
    return this.prisma.holiday.findUnique({ where: { id } });
  }

  create(data: { organizationId: string; name: string; date: Date; recurring: boolean; description: string | null }): Promise<Holiday> {
    return this.prisma.holiday.create({ data });
  }

  update(id: string, data: { name?: string; date?: Date; recurring?: boolean; description?: string | null }): Promise<Holiday> {
    return this.prisma.holiday.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.prisma.holiday.delete({ where: { id } });
  }
}
