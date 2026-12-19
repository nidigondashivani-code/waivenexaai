/**
 * "Verify your email" message: responsive HTML (table layout and inline styles, which every mail client
 * renders) in the GAVOX AI blue and white, plus a plain-text alternative.
 */
export function verificationOtpEmail({ code, expiresInMinutes, logoUrl }: { code: string; expiresInMinutes: number; logoUrl: string }) {
  if (!/^\d{4,8}$/.test(code)) throw new Error('Invalid verification code');
  const minutes = `${expiresInMinutes} minute${expiresInMinutes === 1 ? '' : 's'}`;
  const subject = 'GAVOX AI - Verify Your Email Address';

  const text = [
    'Welcome to GAVOX AI!',
    'Your email verification code is:',
    code,
    `This verification code is valid for ${minutes}.`,
    'If you did not request this verification, please ignore this email.',
    'Regards,\nGAVOX AI Team',
  ].join('\n\n');

  const logo = logoUrl.replace(/"/g, '%22');
  const font = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${subject}</title>
<style>
  @media (max-width: 520px) {
    .card { padding: 28px 20px !important; }
    .code { font-size: 34px !important; letter-spacing: 12px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#eef3fc;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your GAVOX AI verification code is ${code}. It expires in ${minutes}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef3fc;">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td align="center" style="padding-bottom:20px;">
            <img src="${logo}" width="56" height="56" alt="GAVOX AI" style="display:block;border:0;border-radius:14px;">
            <div style="margin-top:10px;font:800 20px/1.2 ${font};color:#0B2A6F;letter-spacing:-0.3px;">GAVOX <span style="color:#0066FF;">AI</span></div>
          </td>
        </tr>
        <tr>
          <td class="card" style="background:#ffffff;border-radius:20px;padding:36px 40px;border:1px solid #dbe6fb;box-shadow:0 12px 32px -16px rgba(11,42,111,0.25);">
            <h1 style="margin:0 0 8px;font:700 22px/1.3 ${font};color:#0B2A6F;text-align:center;">Welcome to GAVOX AI!</h1>
            <p style="margin:0 0 24px;font:400 15px/1.6 ${font};color:#40506e;text-align:center;">Your email verification code is:</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" style="background:#eff4ff;border:1px solid #cddcfb;border-radius:14px;padding:18px 8px;">
                  <span class="code" style="font:700 40px/1 'SFMono-Regular',Consolas,'Liberation Mono',monospace;letter-spacing:16px;color:#0066FF;padding-left:16px;">${code}</span>
                </td>
              </tr>
            </table>
            <p style="margin:24px 0 0;font:600 14px/1.6 ${font};color:#0B2A6F;text-align:center;">This verification code is valid for ${minutes}.</p>
            <p style="margin:8px 0 0;font:400 13px/1.6 ${font};color:#6b7a96;text-align:center;">If you did not request this verification, please ignore this email.</p>
            <hr style="border:0;border-top:1px solid #e6edf9;margin:28px 0 20px;">
            <p style="margin:0;font:400 14px/1.6 ${font};color:#40506e;">Regards,<br><strong style="color:#0B2A6F;">GAVOX AI Team</strong></p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding-top:18px;font:400 12px/1.6 ${font};color:#8090ad;">
            For your security, never share this code with anyone. GAVOX AI will never ask for it.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { subject, text, html };
}
