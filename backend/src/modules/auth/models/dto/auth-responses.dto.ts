import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PERMISSIONS } from '#common/services/rbac/rbac.js';

export class PublicUserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) avatarUrl!: string | null;
  @ApiProperty() emailVerified!: boolean;
  @ApiProperty({ description: 'false for OAuth-only accounts' }) hasPassword!: boolean;
  @ApiProperty({ type: String, nullable: true }) firstName!: string | null;
  @ApiProperty({ type: String, nullable: true }) lastName!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'E.164' }) phone!: string | null;
  @ApiProperty({ description: 'Two-factor authentication is on' }) mfaEnabled!: boolean;
  @ApiProperty({ type: Date, nullable: true }) lastLoginAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export class OtpInfoDto {
  @ApiProperty({ example: 600 }) expiresInSeconds!: number;
  @ApiProperty({ example: 60 }) resendAvailableInSeconds!: number;
}

export class RegisterResponseDto {
  @ApiProperty({ type: () => PublicUserDto }) user!: PublicUserDto;
  @ApiProperty({ example: true }) verificationRequired!: true;
  @ApiProperty({ type: () => OtpInfoDto }) otp!: OtpInfoDto;
}

export class SessionSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty() rememberMe!: boolean;
}

export class AuthResponseDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ example: 'Bearer' }) tokenType!: 'Bearer';
  @ApiProperty({ example: 900, description: 'Access token lifetime in seconds' }) expiresIn!: number;
  @ApiProperty({ type: () => PublicUserDto }) user!: PublicUserDto;
  @ApiProperty({ type: () => SessionSummaryDto }) session!: SessionSummaryDto;
}

export class MessageResponseDto {
  @ApiProperty() message!: string;
}

export class ResendOtpResponseDto {
  @ApiProperty() message!: string;
  @ApiProperty({ example: 60 }) resendAvailableInSeconds!: number;
  @ApiProperty({ example: 600 }) expiresInSeconds!: number;
}

export class SuccessResponseDto {
  @ApiProperty({ example: true }) success!: boolean;
}

export class MembershipOrgDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
}

export class MembershipDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER', 'VIEWER'] }) role!: string;
  @ApiProperty({ enum: PERMISSIONS, isArray: true }) permissions!: string[];
  @ApiProperty({ type: () => MembershipOrgDto }) organization!: MembershipOrgDto;
  @ApiProperty() createdAt!: Date;
}

export class MeResponseDto {
  @ApiProperty({ type: () => PublicUserDto }) user!: PublicUserDto;
  @ApiProperty({ type: () => MembershipDto, isArray: true }) memberships!: MembershipDto[];
}

export class SessionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ nullable: true, type: String }) userAgent!: string | null;
  @ApiProperty({ nullable: true, type: String }) ip!: string | null;
  @ApiProperty() rememberMe!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() lastUsedAt!: Date;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({ description: 'true for the session making this request' }) current!: boolean;
}

export class SessionsResponseDto {
  @ApiProperty({ type: () => SessionDto, isArray: true }) sessions!: SessionDto[];
}

export class RevokeOthersResponseDto {
  @ApiProperty({ example: 2 }) revokedCount!: number;
}

export class RevokeSessionResponseDto {
  @ApiProperty() success!: boolean;
  @ApiProperty({ description: 'true when the caller revoked its own session (refresh cookie cleared)' })
  current!: boolean;
}

export class PasswordChecksDto {
  @ApiProperty() minLength!: boolean;
  @ApiProperty() maxLength!: boolean;
  @ApiProperty() lowercase!: boolean;
  @ApiProperty() uppercase!: boolean;
  @ApiProperty() digit!: boolean;
  @ApiProperty() symbol!: boolean;
  @ApiProperty() notCommon!: boolean;
  @ApiProperty() notContainsEmail!: boolean;
}

export class PasswordFeedbackDto {
  @ApiPropertyOptional({ nullable: true, type: String }) warning!: string | null;
  @ApiProperty({ type: String, isArray: true }) suggestions!: string[];
}

export class PasswordStrengthResponseDto {
  @ApiProperty({ minimum: 0, maximum: 4 }) score!: number;
  @ApiProperty({ enum: ['very-weak', 'weak', 'fair', 'strong', 'very-strong'] }) label!: string;
  @ApiProperty({ description: 'Meets the server policy (what register/reset enforce)' }) valid!: boolean;
  @ApiProperty({ type: () => PasswordChecksDto }) checks!: PasswordChecksDto;
  @ApiProperty({ type: () => PasswordFeedbackDto }) feedback!: PasswordFeedbackDto;
  @ApiProperty() entropyBits!: number;
}

export class OAuthProvidersResponseDto {
  @ApiProperty({ enum: ['google', 'microsoft', 'github'], isArray: true }) providers!: string[];
}

export class ErrorResponseDto {
  @ApiProperty({ example: 400 }) statusCode!: number;
  @ApiProperty({ example: 'Bad Request' }) error!: string;
  @ApiProperty({ oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] })
  message!: string | string[];
  @ApiProperty({ nullable: true, type: String }) requestId!: string | null;
  @ApiPropertyOptional({ example: 'VALIDATION_FAILED' }) code?: string;
  @ApiPropertyOptional({ type: Object }) details?: Record<string, unknown>;
}
