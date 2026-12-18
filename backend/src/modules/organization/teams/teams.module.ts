import { Module } from '@nestjs/common';
import { TeamsController } from './controllers/teams.controller.js';
import { TeamsRepository } from './models/repositories/teams.repository.js';
import { TeamsService } from './services/teams.service.js';

/** Foundation › Teams: teams with a manager, an optional department and members. */
@Module({
  controllers: [TeamsController],
  providers: [TeamsService, TeamsRepository],
  exports: [TeamsService],
})
export class TeamsModule {}
