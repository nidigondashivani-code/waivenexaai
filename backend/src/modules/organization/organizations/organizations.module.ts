import { Module } from '@nestjs/common';
import { OrganizationsController } from './controllers/organizations.controller.js';
import { OrganizationsRepository } from './models/repositories/organizations.repository.js';
import { OrganizationsService } from './services/organizations.service.js';

@Module({ controllers: [OrganizationsController], providers: [OrganizationsService, OrganizationsRepository] })
export class OrganizationsModule {}
