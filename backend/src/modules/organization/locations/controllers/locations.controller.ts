import { Body, Controller, Delete, Get, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { CreateLocationDto, ListLocationsQueryDto, UpdateLocationDto } from '../models/dto/location.dto.js';
import { LocationsService } from '../services/locations.service.js';

@ApiTags('organization-management')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  @Permissions('org:read')
  @ApiOperation({ summary: 'List locations (primary first; search, sort, paginate)' })
  list(@OrgId() organizationId: string, @Query() query: ListLocationsQueryDto) {
    return this.locations.list(organizationId, query);
  }

  @Post()
  @Permissions('org:update')
  @ApiOperation({ summary: 'Add a location (the first one becomes primary)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'LOCATION_EXISTS' })
  create(@OrgId() organizationId: string, @Body() dto: CreateLocationDto) {
    return this.locations.create(organizationId, dto);
  }

  @Get(':locationId')
  @Permissions('org:read')
  @ApiOperation({ summary: 'One location' })
  get(@OrgId() organizationId: string, @UuidParam('locationId') id: string) {
    return this.locations.get(organizationId, id);
  }

  @Patch(':locationId')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Update a location (isPrimary: true moves the primary flag here)' })
  update(@OrgId() organizationId: string, @UuidParam('locationId') id: string, @Body() dto: UpdateLocationDto) {
    return this.locations.update(organizationId, id, dto);
  }

  @Delete(':locationId')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Delete a location (the oldest remaining one becomes primary if needed)' })
  remove(@OrgId() organizationId: string, @UuidParam('locationId') id: string) {
    return this.locations.remove(organizationId, id);
  }
}
