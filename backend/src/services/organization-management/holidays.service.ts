import { BadRequestException, ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import type { Holiday } from '#app/prisma/generated/prisma/client.js';
import type { CreateHolidayDto, UpdateHolidayDto } from '#app/dto/organization-management/org-management.dto.js';
import { HolidaysRepository } from '#app/repositories/organization-management/holidays.repository.js';
import { OrganizationChangeRecorder } from './organization-change-recorder.service.js';

export interface HolidayView {
  id: string;
  name: string;
  /** Stored date, YYYY-MM-DD */
  date: string;
  recurring: boolean;
  description: string | null;
  /** Date it falls on in the requested year (equals `date` when no year filter) */
  occursOn: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Parses YYYY-MM-DD as a UTC calendar date, rejecting impossible dates like 2026-02-30. */
export function parseCalendarDate(value: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException({ message: `${value} is not a valid calendar date`, code: 'INVALID_DATE' });
  }
  return d;
}

const fmt = (d: Date) => d.toISOString().slice(0, 10);
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Projects a recurring holiday onto `year` (Feb 29 falls on Feb 28 in non-leap years). */
function projectToYear(date: Date, year: number): string {
  let md = fmt(date).slice(5);
  if (md === '02-29' && !isLeap(year)) md = '02-28';
  return `${String(year).padStart(4, '0')}-${md}`;
}

export class HolidaysService {
  constructor(
    private readonly holidays: HolidaysRepository,
    private readonly changes: OrganizationChangeRecorder,
  ) {}

  async list(organizationId: string, year?: number): Promise<{ holidays: HolidayView[] }> {
    const rows: Holiday[] = await this.holidays.findAll(organizationId, year);
    const holidays = rows
      .filter((h) => !year || !h.recurring || h.date.getUTCFullYear() <= year)
      .map((h) => this.view(h, year))
      .sort((a, b) => a.occursOn.localeCompare(b.occursOn) || a.name.localeCompare(b.name));
    return { holidays };
  }

  async create(organizationId: string, dto: CreateHolidayDto): Promise<HolidayView> {
    let created: HolidayView;
    try {
      const row = await this.holidays.create({
        organizationId,
        name: dto.name,
        date: parseCalendarDate(dto.date),
        recurring: dto.recurring ?? false,
        description: dto.description ?? null,
      });
      created = this.view(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicate();
      throw err;
    }
    await this.changes.created(organizationId, 'holidays', 'Holiday', created);
    return created;
  }

  async update(organizationId: string, holidayId: string, dto: UpdateHolidayDto): Promise<HolidayView> {
    const before = (await this.list(organizationId)).holidays.find((h) => h.id === holidayId);
    await this.findOwned(organizationId, holidayId);
    let after: HolidayView;
    try {
      const row = await this.holidays.update(holidayId, {
        name: dto.name,
        date: dto.date ? parseCalendarDate(dto.date) : undefined,
        recurring: dto.recurring,
        description: dto.description,
      });
      after = this.view(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw duplicate();
      throw err;
    }
    await this.changes.updated(organizationId, 'holidays', 'Holiday', before ?? {}, after);
    return after;
  }

  async remove(organizationId: string, holidayId: string): Promise<{ success: true }> {
    const before = (await this.list(organizationId)).holidays.find((h) => h.id === holidayId);
    await this.findOwned(organizationId, holidayId);
    await this.holidays.delete(holidayId);
    if (before) await this.changes.deleted(organizationId, 'holidays', 'Holiday', before);
    return { success: true };
  }

  private async findOwned(organizationId: string, holidayId: string): Promise<Holiday> {
    const row = await this.holidays.findById(holidayId);
    if (!row || row.organizationId !== organizationId) {
      throw new NotFoundException({ message: 'Holiday not found', code: 'HOLIDAY_NOT_FOUND' });
    }
    return row;
  }

  private view(h: Holiday, year?: number): HolidayView {
    return {
      id: h.id,
      name: h.name,
      date: fmt(h.date),
      recurring: h.recurring,
      description: h.description ?? null,
      occursOn: year && h.recurring ? projectToYear(h.date, year) : fmt(h.date),
      createdAt: h.createdAt,
      updatedAt: h.updatedAt,
    };
  }
}

function duplicate() {
  return new ConflictException({
    message: 'A holiday with this name already exists on that date',
    code: 'HOLIDAY_EXISTS',
  });
}
