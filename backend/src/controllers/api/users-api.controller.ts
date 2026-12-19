import type { Request, Response } from 'express';
import type { UpdateProfileDto } from '#app/dto/users/profile.dto.js';
import { success } from '#app/helpers/envelope.js';
import { currentUser, validatedBody } from '#app/helpers/request.js';
import type { ProfileService } from '#app/services/users/profile.service.js';

/** /api/users/me */
export class UsersApiController {
  constructor(private readonly profile: ProfileService) {}

  get = async (req: Request, res: Response): Promise<void> => {
    success(res, 200, 'Your profile.', await this.profile.get(currentUser(req).id));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    success(res, 200, 'Profile updated.', await this.profile.update(currentUser(req).id, validatedBody<UpdateProfileDto>(req)));
  };
}
