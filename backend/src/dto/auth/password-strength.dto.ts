import { IsOptional, IsString, MaxLength } from 'class-validator';
import { NormalizeEmail } from '#app/validators/common/transforms.js';

export class PasswordStrengthDto {
  @IsString()
  @MaxLength(256)
  password!: string;

  @IsOptional()
  @NormalizeEmail()
  @IsString()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;
}
