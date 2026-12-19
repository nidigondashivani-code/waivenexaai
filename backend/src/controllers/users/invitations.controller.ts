import { validatedQuery, currentUser, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { getRequestMeta } from '#app/utils/request-meta.js';
import { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';
import { AcceptInvitationDto, AcceptInvitationNewAccountDto, InvitationTokenQueryDto } from '#app/dto/users/users.dto.js';
import { InvitationsService } from '#app/services/users/invitations.service.js';

/**
 * Invitee side of invitations (not organization-scoped: the invitee is not a member yet).
 * Errors: INVITATION_INVALID (404), INVITATION_EXPIRED / INVITATION_REVOKED / INVITATION_ACCEPTED (410).
 */
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly cookie: RefreshCookieService,
  ) {}

  /** What an invitation link is for: organization, role, inviter, expiry, whether the account exists */
  preview = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<InvitationTokenQueryDto>(req);
    return reply(res, 200, await this.invitations.preview(q.token));
  };

  /** Accept as the signed-in user (the invitation must be addressed to their email) */
  accept = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const dto = validatedBody<AcceptInvitationDto>(req);
    return reply(res, 200, await this.invitations.accept(user.id, dto.token));
  };

  /** Accept by creating the account (name + password). Signs in and sets the refresh cookie. */
  acceptNew = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<AcceptInvitationNewAccountDto>(req);
    const { issued, organization } = await this.invitations.acceptWithNewAccount(dto.token, dto.name, dto.password, getRequestMeta(req));
    this.cookie.set(res, issued.refreshToken, issued.rememberMe, issued.refreshExpiresAt);
    return reply(res, 200, { ...issued.body, organization });
  };
}
