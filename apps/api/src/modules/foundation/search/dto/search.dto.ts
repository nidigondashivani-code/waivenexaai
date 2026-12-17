import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export const SEARCH_TYPES = ['user', 'team', 'department', 'apikey', 'workspace', 'webhook', 'integration', 'file', 'role'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export class SearchQueryDto {
  @ApiProperty({ minLength: 2, maxLength: 100, example: 'jane' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString() @MinLength(2, { message: 'Type at least 2 characters' }) @MaxLength(100)
  q!: string;

  @ApiPropertyOptional({ description: 'Comma-separated subset of: ' + SEARCH_TYPES.join(', ') })
  @IsOptional()
  @Transform(({ value }) =>
    (Array.isArray(value) ? value : String(value ?? '').split(','))
      .map((s: string) => String(s).trim())
      .filter(Boolean),
  )
  @IsArray() @ArrayUnique() @IsIn(SEARCH_TYPES, { each: true })
  types?: SearchType[];

  @ApiPropertyOptional({ minimum: 1, maximum: 20, default: 5, description: 'Results per type' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20)
  limit: number = 5;
}

export interface SearchResult {
  type: SearchType;
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}
