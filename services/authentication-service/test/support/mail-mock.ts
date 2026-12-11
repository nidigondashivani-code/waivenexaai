import { jest } from '@jest/globals';
import type { MailService, PasswordResetMail, VerificationOtpMail } from '../../src/mail/mail.service.js';

export type MailMock = MailService & {
  sendVerificationOtp: jest.Mock<(m: VerificationOtpMail) => Promise<void>>;
  sendPasswordReset: jest.Mock<(m: PasswordResetMail) => Promise<void>>;
  lastOtp(to: string): string;
  lastResetToken(to: string): string;
};

export function createMailMock(): MailMock {
  const sendVerificationOtp = jest.fn<(m: VerificationOtpMail) => Promise<void>>(async () => undefined);
  const sendPasswordReset = jest.fn<(m: PasswordResetMail) => Promise<void>>(async () => undefined);
  return {
    sendVerificationOtp,
    sendPasswordReset,
    lastOtp(to: string) {
      const call = [...sendVerificationOtp.mock.calls].reverse().find(([m]) => m.to === to);
      if (!call) throw new Error(`no OTP mail sent to ${to}`);
      return call[0].code;
    },
    lastResetToken(to: string) {
      const call = [...sendPasswordReset.mock.calls].reverse().find(([m]) => m.to === to);
      if (!call) throw new Error(`no reset mail sent to ${to}`);
      return new URL(call[0].resetUrl).searchParams.get('token')!;
    },
  } as MailMock;
}
