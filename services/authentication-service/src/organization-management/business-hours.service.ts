import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BusinessHourDto } from './dto/org-management.dto.js';

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const DEFAULT_OPEN = '09:00';
const DEFAULT_CLOSE = '17:00';

export interface BusinessDay {
  dayOfWeek: number;
  dayName: (typeof DAY_NAMES)[number];
  isWorkingDay: boolean;
  opensAt: string | null;
  closesAt: string | null;
}

export interface BusinessHoursView {
  timezone: string;
  days: BusinessDay[];
}

/** Monday–Friday 09:00–17:00. */
export function defaultBusinessDays(): BusinessDay[] {
  return DAY_NAMES.map((dayName, dayOfWeek) => {
    const isWorkingDay = dayOfWeek >= 1 && dayOfWeek <= 5;
    return {
      dayOfWeek,
      dayName,
      isWorkingDay,
      opensAt: isWorkingDay ? DEFAULT_OPEN : null,
      closesAt: isWorkingDay ? DEFAULT_CLOSE : null,
    };
  });
}

/**
 * Business hours and working days share one table (one row per weekday), so the two endpoints
 * can never disagree. Times are "HH:mm" in the organization's time zone; overnight shifts
 * (closing after midnight) are not supported.
 */
@Injectable()
export class BusinessHoursService {
  constructor(private readonly prisma: PrismaService) {}

  async get(organizationId: string): Promise<BusinessHoursView> {
    const [org, rows] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: organizationId } }),
      this.prisma.organizationBusinessHour.findMany({ where: { organizationId }, orderBy: { dayOfWeek: 'asc' } }),
    ]);
    const days = defaultBusinessDays();
    for (const r of rows) {
      days[r.dayOfWeek] = {
        dayOfWeek: r.dayOfWeek,
        dayName: DAY_NAMES[r.dayOfWeek]!,
        isWorkingDay: r.isWorkingDay,
        opensAt: r.isWorkingDay ? r.opensAt : null,
        closesAt: r.isWorkingDay ? r.closesAt : null,
      };
    }
    return { timezone: org?.timezone ?? 'UTC', days };
  }

  async replace(organizationId: string, input: BusinessHourDto[]): Promise<BusinessHoursView> {
    const seen = new Set(input.map((d) => d.dayOfWeek));
    if (input.length !== 7 || seen.size !== 7) {
      throw new BadRequestException({
        message: 'days must contain exactly one entry for each dayOfWeek 0-6',
        code: 'BUSINESS_HOURS_INCOMPLETE',
      });
    }
    const invalid = input.filter((d) => d.isWorkingDay && !(d.opensAt! < d.closesAt!));
    if (invalid.length) {
      throw new BadRequestException({
        message: 'closesAt must be later than opensAt on working days',
        code: 'BUSINESS_HOURS_INVALID',
        details: { days: invalid.map((d) => d.dayOfWeek) },
      });
    }
    await this.write(
      organizationId,
      input.map((d) => ({
        dayOfWeek: d.dayOfWeek,
        dayName: DAY_NAMES[d.dayOfWeek]!,
        isWorkingDay: d.isWorkingDay,
        opensAt: d.isWorkingDay ? d.opensAt! : null,
        closesAt: d.isWorkingDay ? d.closesAt! : null,
      })),
    );
    return this.get(organizationId);
  }

  async getWorkingDays(organizationId: string): Promise<{ workingDays: number[] }> {
    const { days } = await this.get(organizationId);
    return { workingDays: days.filter((d) => d.isWorkingDay).map((d) => d.dayOfWeek) };
  }

  /** Toggles working days; days newly marked working get 09:00–17:00 unless they had hours before. */
  async setWorkingDays(organizationId: string, workingDays: number[]): Promise<{ workingDays: number[] }> {
    const { days } = await this.get(organizationId);
    const set = new Set(workingDays);
    await this.write(
      organizationId,
      days.map((d) => {
        const isWorkingDay = set.has(d.dayOfWeek);
        return {
          ...d,
          isWorkingDay,
          opensAt: isWorkingDay ? (d.opensAt ?? DEFAULT_OPEN) : null,
          closesAt: isWorkingDay ? (d.closesAt ?? DEFAULT_CLOSE) : null,
        };
      }),
    );
    return { workingDays: [...set].sort((a, b) => a - b) };
  }

  private async write(organizationId: string, days: BusinessDay[]): Promise<void> {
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
