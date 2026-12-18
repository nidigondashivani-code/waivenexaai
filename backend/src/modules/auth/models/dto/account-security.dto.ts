import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';

const SIX_DIGITS = /^\d{6}$/;
/** `abcde-fghij` (dash and case optional) */
const RECOVERY = /^[a-z2-7]{5}-?[a-z2-7]{5}$/i;

export class MfaCodeDto {
  @ApiProperty({ example: '123456', description: 'Current code from the authenticator app' })
  @Trim() @IsString() @Matches(SIX_DIGITS, { message: 'code must be a 6-digit number' })
  code!: string;
}

export class MfaLoginDto {
  @ApiProperty({ description: 'mfaToken returned by POST /auth/login' })
  @IsString() @Length(20, 256)
  mfaToken!: string;

  @ApiPropertyOptional({ example: '123456' })
  @IsOptional() @Trim() @IsString() @Matches(SIX_DIGITS, { message: 'code must be a 6-digit number' })
  code?: string;

  @ApiPropertyOptional({ example: '7hc2q-xk4mz', description: 'One of the single-use recovery codes' })
  @IsOptional() @Trim() @IsString() @Matches(RECOVERY, { message: 'recoveryCode must look like abcde-fghij' })
  recoveryCode?: string;
}

export class DisableMfaDto {
  @ApiPropertyOptional({ description: 'Account password' })
  @IsOptional() @IsString() @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({ example: '123456' })
  @IsOptional() @Trim() @IsString() @Matches(SIX_DIGITS, { message: 'code must be a 6-digit number' })
  code?: string;

  @ApiPropertyOptional({ example: '7hc2q-xk4mz' })
  @IsOptional() @Trim() @IsString() @Matches(RECOVERY, { message: 'recoveryCode must look like abcde-fghij' })
  recoveryCode?: string;
}

export class ChangePasswordDto {
  @ApiPropertyOptional({ description: 'Required when the account already has a password' })
  @IsOptional() @IsString() @MaxLength(128)
  currentPassword?: string;

  @ApiProperty({ description: 'Must meet the platform policy and your organizations\' password policies' })
  @IsString() @Length(1, 128)
  newPassword!: string;
}
