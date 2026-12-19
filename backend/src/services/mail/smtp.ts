import nodemailer from 'nodemailer';

type Lookup = (key: string) => string | undefined;
const failure = (code: string) => Object.assign(new Error('SMTP unavailable'), { code });

export function smtpSettings(read: Lookup) {
  const value = (key: string) => read(key)?.trim() ?? '';
  const host = value('SMTP_HOST').toLowerCase();
  const port = Number(value('SMTP_PORT'));
  const flag = value('SMTP_SECURE').toLowerCase();
  const user = value('SMTP_USER');
  const pass = read('SMTP_PASS');
  const from = value('SMTP_FROM');
  const gmail = host === 'smtp.gmail.com';
  if (!/^[a-z0-9.-]+$/.test(host) || !/^\d+$/.test(value('SMTP_PORT')) ||
      !Number.isInteger(port) || port < 1 || port > 65535 || !['true', 'false'].includes(flag) ||
      !user || !pass?.trim() || !/^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(from) ||
      (gmail && (port !== 587 || flag !== 'false' || user.toLowerCase() !== from.toLowerCase()))) {
    throw failure('ECONFIG');
  }
  return { host, port, secure: flag === 'true', user, pass, from };
}

export function smtpClient(settings: ReturnType<typeof smtpSettings>) {
  const { host, port, secure, user, pass } = settings;
  const transport = nodemailer.createTransport({
    host, port, secure, requireTLS: !secure, auth: { user, pass },
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    dnsTimeout: 10000, disableFileAccess: true, disableUrlAccess: true,
  });
  let verifiedUntil = 0;
  let pending: Promise<void> | undefined;
  async function verify() {
    if (Date.now() < verifiedUntil) return;
    if (!pending) {
      pending = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(failure('ETIMEDOUT')), 20000);
        transport.verify().then(() => {
          clearTimeout(timer);
          resolve();
        }, error => { clearTimeout(timer); reject(error); });
      }).then(() => { verifiedUntil = Date.now() + 60000; })
        .finally(() => { pending = undefined; });
    }
    await pending;
  }
  return {
    verify,
    async submit(to: string, subject: string, text: string, html?: string) {
      await verify();
      try {
        const info = await transport.sendMail({ from: settings.from, to, subject, text, html });
        const accepted = info.accepted ?? [];
        if (!info.messageId || !/^250\b/.test(info.response) || accepted.length !== 1 ||
            String(accepted[0]).toLowerCase() !== to.toLowerCase() || info.rejected?.length) {
          throw failure('ERECIPIENT');
        }
      } catch (error) {
        verifiedUntil = 0;
        throw error;
      }
    },
  };
}

export function smtpReason(error: unknown) {
  const code = (error as { code?: string })?.code;
  switch (code) {
    case 'ECONFIG': return 'invalid configuration';
    case 'EAUTH': return 'authentication failed';
    case 'ETIMEDOUT': return 'timeout';
    case 'ETLS': return 'TLS negotiation failed';
    case 'ESOCKET': case 'ECONNECTION': case 'EDNS': return 'connection failed';
    case 'ERECIPIENT': case 'EENVELOPE': return 'recipient acceptance unconfirmed';
    default: return 'submission failed';
  }
}
