import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { MeetsPasswordPolicy } from '#common/services/password/meets-password-policy.decorator.js';
import { NormalizeEmail, Trim } from '#common/controllers/http/transforms.js';

/**
 * Sign-up. Rules and messages match the Create Account form (frontend/src/modules/authentication/utils/
 * password-rules.ts and hooks/use-register-form.ts), so both sides accept and refuse the same input.
 */
export class RegisterDto {
  @ApiProperty({ example: 'Ada Lovelace', maxLength: 100 })
  @Trim()
  @IsString({ message: 'Full name is required.' })
  @IsNotEmpty({ message: 'Full name is required.' })
  @MaxLength(100, { message: 'Full name must be 100 characters or fewer.' })
  name!: string;

  @ApiPropertyOptional({ description: 'Optional: the organization is created in the onboarding wizard.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  organization?: string;

  @ApiProperty({ example: 'ada@example.com', maxLength: 254 })
  @NormalizeEmail()
  @IsNotEmpty({ message: 'Email address is required.' })
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254, { message: 'Enter a valid email address.' })
  email!: string;

  @ApiProperty({
    example: 'Correct-Horse-42',
    description: '8-128 characters with an uppercase letter, a lowercase letter, a number and a special character',
  })
  @IsString({ message: 'Password is required.' })
  @IsNotEmpty({ message: 'Password is required.' })
  @MinLength(8, { message: 'Password must contain at least 8 characters.' })
  @MaxLength(128, { message: 'Password must be 128 characters or fewer.' })
  @Matches(/\p{Lu}/u, { message: 'Password must contain at least one uppercase letter.' })
  @Matches(/\p{Ll}/u, { message: 'Password must contain at least one lowercase letter.' })
  @Matches(/\p{Nd}/u, { message: 'Password must contain at least one number.' })
  @Matches(/[^\p{L}\p{N}\s]/u, { message: 'Password must contain at least one special character.' })
  password!: string;

  @ApiProperty()
  @IsString({ message: 'Confirm password is required.' })
  @IsNotEmpty({ message: 'Confirm password is required.' })
  confirmPassword!: string;

  @ApiProperty({ description: 'Must be true' })
  @Equals(true, { message: 'You must accept the Terms and Conditions.' })
  terms!: boolean;
}

export class LoginDto {
  @ApiProperty({ example: 'ada@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Correct-Horse-42' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'true -> persistent 30-day refresh cookie; false -> 1-day session cookie',
  })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class VerifyEmailDto {
  @ApiProperty({ example: 'ada@example.com' })
  @NormalizeEmail()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '1234', pattern: '^\\d{4}$' })
  @Trim()
  @IsString()
  @Matches(/^\d{4}$/, { message: 'code must be a 4-digit number' })
  code!: string;
}

export class EmailOnlyDto {
  @ApiProperty({ example: 'ada@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token from the reset link (?token=...)' })
  @IsString()
  @Length(20, 256)
  token!: string;

  @ApiProperty({ example: 'New-Secure-Pass-9' })
  @IsString()
  @MeetsPasswordPolicy()
  password!: string;
}

export class PasswordStrengthDto {
  @ApiProperty({ example: 'Correct-Horse-42' })
  @IsString()
  @MaxLength(256)
  password!: string;

  @ApiPropertyOptional({ example: 'ada@example.com', description: 'Enables the "no email in password" check' })
  @IsOptional()
  @NormalizeEmail()
  @IsString()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: 'Ada Lovelace', description: 'Penalises passwords containing the name' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;
}
