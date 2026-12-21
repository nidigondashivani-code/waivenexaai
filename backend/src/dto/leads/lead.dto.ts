import { IsEmail, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { PartialType } from '#app/validators/common/partial-type.js';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

export const LEAD_OPEN_STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL'] as const;
export const LEAD_CLOSED_STATUSES = ['WON', 'LOST'] as const;
export const LEAD_STATUSES = [...LEAD_OPEN_STATUSES, ...LEAD_CLOSED_STATUSES] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export const LEAD_SORT = ['createdAt', 'updatedAt', 'name', 'status', 'priority'] as const;

export class CreateLeadDto {
  @Trim() @IsString() @Length(2, 120)
  name!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(160)
  company?: string | null;

  @IsOptional() @Trim() @IsString() @MaxLength(40)
  phone?: string | null;

  @IsOptional() @ValidateIf((_o, v) => v !== null && v !== '') @Trim() @IsEmail() @MaxLength(254)
  email?: string | null;

  @IsOptional() @IsIn(LEAD_PRIORITIES)
  priority?: (typeof LEAD_PRIORITIES)[number];

  @IsOptional() @Trim() @IsString() @MaxLength(5000)
  notes?: string | null;

  @IsOptional() @Trim() @IsString() @MaxLength(80)
  source?: string | null;

  /** Needs lead:assign. Without it the lead goes to the person who created it. */
  @IsOptional() @IsUUID()
  assignedEmployeeId?: string | null;
}

export class UpdateLeadDto extends PartialType(CreateLeadDto) {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 120)
  declare name?: string;

  /** Open statuses only; use the close endpoint for WON / LOST. */
  @IsOptional() @IsIn(LEAD_OPEN_STATUSES)
  status?: (typeof LEAD_OPEN_STATUSES)[number];
}

export class AssignLeadDto {
  /** null takes the lead away from its current employee */
  @ValidateIf((_o, v) => v !== null) @IsUUID()
  employeeId!: string | null;
}

export class CloseLeadDto {
  @IsIn(LEAD_CLOSED_STATUSES)
  outcome!: (typeof LEAD_CLOSED_STATUSES)[number];

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  note?: string;
}

export class LeadNoteDto {
  @Trim() @IsString() @Length(1, 2000)
  note!: string;
}

export class ListLeadsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(LEAD_STATUSES)
  status?: LeadStatus;

  @IsOptional() @IsIn(LEAD_PRIORITIES)
  priority?: (typeof LEAD_PRIORITIES)[number];

  /** A user id, or "me" */
  @IsOptional() @ValidateIf((_o, v) => v !== 'me' && v !== 'unassigned') @IsUUID()
  assignedTo?: string;

  @IsOptional() @IsIn(LEAD_SORT)
  declare sort?: (typeof LEAD_SORT)[number];
}

export class LeadTimelineQueryDto extends PaginationQueryDto {}

// ── Tasks ──

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_SORT = ['createdAt', 'updatedAt', 'dueAt', 'title', 'status'] as const;

export class CreateTaskDto {
  @Trim() @IsString() @Length(2, 160)
  title!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(5000)
  description?: string | null;

  @IsOptional() @IsUUID()
  leadId?: string | null;

  @IsOptional() @IsUUID()
  assignedEmployeeId?: string | null;

  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsISO8601()
  dueAt?: string | null;
}

export class UpdateTaskDto extends PartialType(CreateTaskDto) {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 160)
  declare title?: string;

  @IsOptional() @IsIn(TASK_STATUSES)
  status?: TaskStatus;
}

export class ListTasksQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(TASK_STATUSES)
  status?: TaskStatus;

  @IsOptional() @IsUUID()
  leadId?: string;

  @IsOptional() @ValidateIf((_o, v) => v !== 'me' && v !== 'unassigned') @IsUUID()
  assignedTo?: string;

  @IsOptional() @IsIn(TASK_SORT)
  declare sort?: (typeof TASK_SORT)[number];
}
