import { Transform, Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export const SEARCH_TYPES = ['user', 'team', 'department', 'apikey', 'workspace', 'webhook', 'integration', 'file', 'role'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export class SearchQueryDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString() @MinLength(2, { message: 'Type at least 2 characters' }) @MaxLength(100)
  q!: string;

  @IsOptional()
  @Transform(({ value }) =>
    (Array.isArray(value) ? value : String(value ?? '').split(','))
      .map((s: string) => String(s).trim())
      .filter(Boolean),
  )
  @IsArray() @ArrayUnique() @IsIn(SEARCH_TYPES, { each: true })
  types?: SearchType[];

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
