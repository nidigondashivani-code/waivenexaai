import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { MeetsPasswordPolicy } from '#common/services/password/meets-password-policy.decorator.js';
import { NormalizeEmail, Trim } from '#common/controllers/http/transforms.js';

export class RegisterDto {
  @ApiProperty({ example: 'Ada Lovelace', minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100)
  name!: string;

  @ApiProperty({ example: 'ada@example.com', maxLength: 254 })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    example: 'Correct-Horse-42',
    description: '>= 10 chars, upper + lower + digit + symbol, not common, must not contain the email local part',
  })
  @IsString()
  @MeetsPasswordPolicy({ emailField: 'email' })
  password!: string;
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

  @ApiProperty({ example: '123456', pattern: '^\\d{6}$' })
  @Trim()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit number' })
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
