import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';

const SIX_DIGITS = /^\d{6}$/;
/** `abcde-fghij` (dash and case optional) */
const RECOVERY = /^[a-z2-7]{5}-?[a-z2-7]{5}$/i;

export class MfaCodeDto {
  @Trim() @IsString() @Matches(SIX_DIGITS, { message: 'code must be a 6-digit number' })
  code!: string;
}

export class DisableMfaDto {
  @IsOptional() @IsString() @MaxLength(128)
  password?: string;

  @IsOptional() @Trim() @IsString() @Matches(SIX_DIGITS, { message: 'code must be a 6-digit number' })
  code?: string;

  @IsOptional() @Trim() @IsString() @Matches(RECOVERY, { message: 'recoveryCode must look like abcde-fghij' })
  recoveryCode?: string;
}
