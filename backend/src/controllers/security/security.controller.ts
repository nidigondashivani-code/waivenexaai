import type { AuthUser } from '#app/types/auth-user.js';
import { pathParam, validatedBody, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { BlockedIpsService } from '#app/services/security/blocked-ips.service.js';
import { MemberSessionsService } from '#app/services/security/member-sessions.service.js';
import { SecurityScoreService } from '#app/services/security/security-score.service.js';
import { SecuritySettingsService } from '#app/services/security/security-settings.service.js';
import {
  CreateBlockedIpDto,
  ListMemberSessionsQueryDto,
  LoginHistoryQueryDto,
  RevokeUserSessionsDto,
  UpdateAuthenticationPolicyDto,
  UpdateDomainsDto,
  UpdateIpAllowlistDto,
  UpdateSsoDto,
} from '#app/dto/security/security.dto.js';

const userOf = (req: Request) => (req.user as AuthUser | undefined) ?? null;

export class SecurityController {
  constructor(
    private readonly settings: SecuritySettingsService,
    private readonly blockedIps: BlockedIpsService,
    private readonly memberSessions: MemberSessionsService,
    private readonly scoring: SecurityScoreService,
  ) {}

  /** Security score (0–100) with the factor checklist */
  score = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.scoring.score(organizationId));
  };

  /** Every security policy (SSO secret never returned) plus the caller's IP */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.settings.get(organizationId));
  };

  /** Require 2FA, password policy, session timeout / limit and allowed sign-in methods */
  updateAuthentication = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateAuthenticationPolicyDto>(req);
    return reply(res, 200, await this.settings.updateAuthentication(organizationId, userOf(req)?.id ?? null, dto));
  };

  /** Replace the IP allowlist (empty = no restriction) */
  updateIpAllowlist = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateIpAllowlistDto>(req);
    return reply(res, 200, await this.settings.updateIpAllowlist(organizationId, dto));
  };

  /** Replace the email domains allowed to be invited / join (empty = any) */
  updateDomains = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateDomainsDto>(req);
    return reply(res, 200, await this.settings.updateDomains(organizationId, dto));
  };

  /** Configure OIDC single sign-on (validates the issuer's discovery document). SAML is not supported yet. */
  updateSso = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateSsoDto>(req);
    return reply(res, 200, await this.settings.updateSso(organizationId, dto));
  };

  /** Re-check the configured issuer's discovery document */
  testSso = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.settings.testSso(organizationId));
  };

  /** Remove the SSO configuration */
  removeSso = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.settings.removeSso(organizationId));
  };

  /** Blocked IP addresses and ranges */
  listBlocked = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.blockedIps.list(organizationId));
  };

  /** Block an IP address or CIDR range (optionally until a date) */
  block = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateBlockedIpDto>(req);
    return reply(res, 201, await this.blockedIps.create(organizationId, userOf(req)?.id ?? null, dto));
  };

  /** Unblock */
  unblock = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'blockedIpId');
    return reply(res, 200, await this.blockedIps.remove(organizationId, id));
  };

  /** Active sessions and devices of the organization's members */
  sessions = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<ListMemberSessionsQueryDto>(req);
    return reply(res, 200, await this.memberSessions.list(organizationId, q, userOf(req)?.sessionId || null));
  };

  /** Sign out one session of a member (ends it on every organization) */
  revokeSession = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const sessionId = pathParam(req, 'sessionId');
    return reply(res, 200, await this.memberSessions.revoke(organizationId, sessionId, req.membership!));
  };

  /** Sign a member out of every session (keeps your own current session) */
  revokeAll = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<RevokeUserSessionsDto>(req);
    return reply(res, 200, await this.memberSessions.revokeAllForUser(organizationId, dto.userId, req.membership!, userOf(req)?.sessionId || null));
  };

  /** Successful and failed sign-ins of members */
  loginHistory = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<LoginHistoryQueryDto>(req);
    return reply(res, 200, await this.memberSessions.loginHistory(organizationId, q));
  };
}
