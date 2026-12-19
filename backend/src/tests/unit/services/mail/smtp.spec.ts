import { describe, expect, it, jest, afterEach } from '@jest/globals';
import nodemailer from 'nodemailer';
import { smtpClient, smtpSettings, smtpReason } from '#app/services/mail/smtp.js';

const env: Record<string, string> = {
  SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'test@example.com', SMTP_PASS: 'fixture',
  SMTP_FROM: 'test@example.com', SMTP_PORT: '587', SMTP_SECURE: 'false',
};
const settings = smtpSettings(key => env[key]);

describe('SMTP submission', () => {
  afterEach(() => { jest.restoreAllMocks(); });
  it.each(Object.keys(env))('rejects missing %s', key => {
    expect(() => smtpSettings(name => key === name ? undefined : env[name])).toThrow();
  });
  it.each([['SMTP_FROM', 'other@example.com'], ['SMTP_PORT', '465'], ['SMTP_SECURE', 'yes'], ['SMTP_SECURE', 'true']])(
    'rejects invalid Gmail settings for %s', (key, value) => {
      expect(() => smtpSettings(name => key === name ? value : env[name])).toThrow();
    });
  it('uses STARTTLS and validates the SMTP receipt', async () => {
    const receipt = { messageId: 'id', accepted: [settings.from], rejected: [] as string[], response: '250 OK' };
    const sendMail = jest.fn(async () => receipt);
    const verify = jest.fn(async () => true);
    const create = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ verify, sendMail } as never);
    const client = smtpClient(settings);
    const submit = () => client.submit(settings.from, 'test', 'test');
    await submit();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      secure: false, requireTLS: true, tls: expect.objectContaining({ rejectUnauthorized: true }),
    }));
    expect(verify).toHaveBeenCalledTimes(1);
    for (const change of [{ accepted: [] }, { rejected: [settings.from] }, { response: '550' }, { messageId: '' }]) {
      sendMail.mockResolvedValueOnce({ ...receipt, ...change });
      await expect(submit()).rejects.toMatchObject({ code: 'ERECIPIENT' });
    }
    expect(smtpReason({ code: 'EAUTH', message: 'private' })).toBe('authentication failed');
  });
});
