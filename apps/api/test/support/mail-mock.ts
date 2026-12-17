import { jest } from '@jest/globals';
import type { GenericMail, MailService, PasswordResetMail, VerificationOtpMail } from '#shared/services/mail/mail.service.js';

export type MailMock = MailService & {
  sendVerificationOtp: jest.Mock<(m: VerificationOtpMail) => Promise<void>>;
  sendPasswordReset: jest.Mock<(m: PasswordResetMail) => Promise<void>>;
  send: jest.Mock<(m: GenericMail) => Promise<void>>;
  /** Last generic mail of `kind` sent to `to` (throws if none). */
  last(to: string, kind: string): GenericMail;
  lastOtp(to: string): string;
  lastResetToken(to: string): string;
};

export function createMailMock(): MailMock {
  const sendVerificationOtp = jest.fn<(m: VerificationOtpMail) => Promise<void>>(async () => undefined);
  const sendPasswordReset = jest.fn<(m: PasswordResetMail) => Promise<void>>(async () => undefined);
  const send = jest.fn<(m: GenericMail) => Promise<void>>(async () => undefined);
  return {
    sendVerificationOtp,
    sendPasswordReset,
    send,
    last(to: string, kind: string) {
      const call = [...send.mock.calls].reverse().find(([m]) => m.to === to && m.kind === kind);
      if (!call) throw new Error(`no ${kind} mail sent to ${to}`);
      return call[0];
    },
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
