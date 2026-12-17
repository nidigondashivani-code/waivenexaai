import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/**
 * Standard list query for every Foundation table: `?page=1&pageSize=25&search=&sort=createdAt&order=desc`.
 * Modules extend it with their own filters.
 *
 * Built by a factory so a module can raise the page-size limit (picker lists). A subclass cannot do that
 * by redeclaring `pageSize`: class-validator keeps the base class's `@Max` for every class below the one
 * that redeclares it.
 */
export function PaginationQuery(maxPageSize: number) {
  class PaginationQueryBase {
    @ApiPropertyOptional({ minimum: 1, default: 1 })
    @IsOptional() @Type(() => Number) @IsInt() @Min(1)
    page: number = 1;

    @ApiPropertyOptional({ minimum: 1, maximum: maxPageSize, default: 25 })
    @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(maxPageSize)
    pageSize: number = 25;

    @ApiPropertyOptional({ description: 'Free-text search' })
    @IsOptional() @IsString() @MaxLength(200)
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value))
    search?: string;

    @ApiPropertyOptional({ description: 'Field to sort by (module-specific allow-list)' })
    @IsOptional() @IsString() @MaxLength(40)
    sort?: string;

    @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
    @IsOptional() @IsIn(['asc', 'desc'])
    order: 'asc' | 'desc' = 'desc';
  }
  return PaginationQueryBase;
}

export class PaginationQueryDto extends PaginationQuery(100) {}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export function paginated<T>(items: T[], total: number, q: Pick<PaginationQueryDto, 'page' | 'pageSize'>): Paginated<T> {
  return { items, total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
}

/** `skip` / `take` for Prisma. */
export function pageArgs(q: Pick<PaginationQueryDto, 'page' | 'pageSize'>): { skip: number; take: number } {
  return { skip: (q.page - 1) * q.pageSize, take: q.pageSize };
}

/** Resolves `sort` against an allow-list, falling back to `fallback`. Returns a Prisma orderBy. */
export function sortArgs<K extends string>(
  q: Pick<PaginationQueryDto, 'sort' | 'order'>,
  allowed: readonly K[],
  fallback: K,
): Record<K, 'asc' | 'desc'> {
  const field = (allowed as readonly string[]).includes(q.sort ?? '') ? (q.sort as K) : fallback;
  return { [field]: q.order } as Record<K, 'asc' | 'desc'>;
}

/** Case-insensitive `contains` for Prisma string filters. */
export const ilike = (value: string) => ({ contains: value, mode: 'insensitive' as const });
