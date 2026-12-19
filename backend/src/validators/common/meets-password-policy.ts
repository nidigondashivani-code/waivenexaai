import {
  registerDecorator,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidationOptions,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { checkPasswordPolicy } from '#app/utils/password/password-policy.js';

export interface MeetsPasswordPolicyOptions {
  /** Name of a sibling property holding the user's email (for the "no email in password" rule). */
  emailField?: string;
}

@ValidatorConstraint({ name: 'meetsPasswordPolicy', async: false })
export class MeetsPasswordPolicyConstraint implements ValidatorConstraintInterface {
  private emailOf(args: ValidationArguments): string | undefined {
    const [opts] = args.constraints as [MeetsPasswordPolicyOptions | undefined];
    if (!opts?.emailField) return undefined;
    const value = (args.object as Record<string, unknown>)[opts.emailField];
    return typeof value === 'string' ? value : undefined;
  }

  validate(value: unknown, args: ValidationArguments): boolean {
    if (typeof value !== 'string') return false;
    return checkPasswordPolicy(value, { email: this.emailOf(args) }).valid;
  }

  defaultMessage(args: ValidationArguments): string {
    if (typeof args.value !== 'string') return `${args.property} must be a string`;
    return checkPasswordPolicy(args.value, { email: this.emailOf(args) }).errors.join('; ');
  }
}

/**
 * Enforces the WaveNexa password policy: >= 10 chars, upper + lower + digit + symbol,
 * not a common password, and not containing the email local part (when `emailField` is given).
 *
 * @example
 *   @MeetsPasswordPolicy({ emailField: 'email' }) password!: string;
 */
export function MeetsPasswordPolicy(options: MeetsPasswordPolicyOptions = {}, validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [options],
      validator: MeetsPasswordPolicyConstraint,
    });
  };
}
