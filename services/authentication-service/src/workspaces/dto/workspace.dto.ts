import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { Trim } from '../../common/http/transforms.js';
import { SLUG_PATTERN } from '../../common/slug.js';

export class CreateWorkspaceDto {
  @ApiProperty({ example: 'Marketing', minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  name!: string;

  @ApiPropertyOptional({ example: 'marketing', description: 'Unique within the organization. Derived from name when omitted.' })
  @IsOptional()
  @Trim()
  @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;
}

export class WorkspaceResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organizationId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) createdById!: string | null;
  @ApiProperty() createdAt!: Date;
}

export class WorkspaceListResponseDto {
  @ApiProperty({ type: () => WorkspaceResponseDto, isArray: true }) workspaces!: WorkspaceResponseDto[];
}
