import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface BusinessHourRecord {
  dayOfWeek: number;
  isWorkingDay: boolean;
  opensAt: string | null;
  closesAt: string | null;
}

/** Data access for the weekly schedule (one row per weekday). */
@Injectable()
export class BusinessHoursRepository {
  constructor(private readonly prisma: PrismaService) {}

  async timezone(organizationId: string): Promise<string | undefined> {
    return (await this.prisma.organization.findUnique({ where: { id: organizationId } }))?.timezone;
  }

  findAll(organizationId: string) {
    return this.prisma.organizationBusinessHour.findMany({ where: { organizationId }, orderBy: { dayOfWeek: 'asc' } });
  }

  /** Replaces the whole week in one transaction. */
  async replaceAll(organizationId: string, days: BusinessHourRecord[]): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.organizationBusinessHour.deleteMany({ where: { organizationId } }),
      this.prisma.organizationBusinessHour.createMany({
        data: days.map((d) => ({
          organizationId,
          dayOfWeek: d.dayOfWeek,
          isWorkingDay: d.isWorkingDay,
          opensAt: d.opensAt,
          closesAt: d.closesAt,
        })),
      }),
    ]);
  }
}
