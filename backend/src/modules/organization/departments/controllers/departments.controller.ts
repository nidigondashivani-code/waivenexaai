import { Body, Controller, Delete, Get, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { DepartmentsService } from '../services/departments.service.js';
import {
  CreateDepartmentDto,
  ListDepartmentsQueryDto,
  SetDepartmentMembersDto,
  UpdateDepartmentDto,
} from '../models/dto/department.dto.js';

@ApiTags('departments')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get()
  @Permissions('department:read')
  @ApiOperation({ summary: 'List departments (search, sort, paginate)' })
  list(@OrgId() organizationId: string, @Query() query: ListDepartmentsQueryDto) {
    return this.departments.list(organizationId, query);
  }

  @Post()
  @Permissions('department:create')
  @ApiOperation({ summary: 'Create a department' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'DEPARTMENT_EXISTS' })
  create(@OrgId() organizationId: string, @Body() dto: CreateDepartmentDto) {
    return this.departments.create(organizationId, dto);
  }

  @Get(':departmentId')
  @Permissions('department:read')
  @ApiOperation({ summary: 'Department with its members' })
  get(@OrgId() organizationId: string, @UuidParam('departmentId') id: string) {
    return this.departments.get(organizationId, id);
  }

  @Patch(':departmentId')
  @Permissions('department:update')
  @ApiOperation({ summary: 'Update name, description, head (and optionally the member list)' })
  update(@OrgId() organizationId: string, @UuidParam('departmentId') id: string, @Body() dto: UpdateDepartmentDto) {
    return this.departments.update(organizationId, id, dto);
  }

  @Put(':departmentId/members')
  @Permissions('department:update')
  @ApiOperation({ summary: 'Replace the member list (the head always stays a member)' })
  setMembers(@OrgId() organizationId: string, @UuidParam('departmentId') id: string, @Body() dto: SetDepartmentMembersDto) {
    return this.departments.setMembers(organizationId, id, dto.userIds);
  }

  @Delete(':departmentId')
  @Permissions('department:delete')
  @ApiOperation({ summary: 'Delete a department (members and teams are kept, just unassigned)' })
  remove(@OrgId() organizationId: string, @UuidParam('departmentId') id: string) {
    return this.departments.remove(organizationId, id);
  }
}
