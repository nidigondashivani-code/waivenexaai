import { Module } from '@nestjs/common';
import { DepartmentsController } from './controllers/departments.controller.js';
import { DepartmentsRepository } from './models/repositories/departments.repository.js';
import { DepartmentsService } from './services/departments.service.js';

/** Foundation › Departments. Reference implementation of the controller → service → repository pattern. */
@Module({
  controllers: [DepartmentsController],
  providers: [DepartmentsService, DepartmentsRepository],
  exports: [DepartmentsService],
})
export class DepartmentsModule {}
