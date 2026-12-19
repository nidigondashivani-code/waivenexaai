import { describe, expect, it } from '@jest/globals';
import { makeConfig } from '../../../support/test-config.js';
import { SmtpMailService } from '#app/services/mail/mail.service.js';
import { verificationOtpEmail } from '#app/services/mail/templates/verification-otp.js';

describe('verification email', () => {
  const mail = verificationOtpEmail({ code: '0427', expiresInMinutes: 5, logoUrl: 'https://app.example.com/gavox-icon.png' });

  it('uses the agreed subject and copy in both the HTML and plain-text parts', () => {
    expect(mail.subject).toBe('GAVOX AI - Verify Your Email Address');
    for (const line of ['Welcome to GAVOX AI!', 'Your email verification code is:', 'This verification code is valid for 5 minutes.',
      'If you did not request this verification, please ignore this email.', 'GAVOX AI Team']) {
      expect(mail.text).toContain(line);
      expect(mail.html).toContain(line);
    }
    expect(mail.text).toContain('0427');
    expect(mail.html).toContain('>0427</span>');
    expect(mail.html).toContain('src="https://app.example.com/gavox-icon.png"');
  });

  it('refuses anything but a numeric code', () => {
    expect(() => verificationOtpEmail({ code: '<b>1</b>', expiresInMinutes: 5, logoUrl: 'x' })).toThrow();
  });
});

describe('SmtpMailService', () => {
  it('fails with 503 MAIL_UNAVAILABLE (and sends nothing) when SMTP is not configured', async () => {
    const saved = { ...process.env };
    for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) delete process.env[key];
    try {
      const service = new SmtpMailService(makeConfig());
      await expect(service.sendVerificationOtp({ to: 'a@example.com', name: 'A', code: '1234', expiresInMinutes: 5 }))
        .rejects.toMatchObject({ status: 503, response: { code: 'MAIL_UNAVAILABLE' } });
    } finally {
      process.env = saved;
    }
  });
});
