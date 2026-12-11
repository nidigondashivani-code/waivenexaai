import { Module } from '@nestjs/common';
import { UsersLookupController } from './users-lookup.controller.js';

/** Foundation › Users. */
@Module({
  controllers: [UsersLookupController],
})
export class UsersModule {}
