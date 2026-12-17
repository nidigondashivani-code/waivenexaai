/** Small, dependency-free user-agent summary for audit logs and the devices list. */
export interface ParsedUserAgent {
  browser: string | null;
  os: string | null;
  device: 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown';
  /** e.g. "Chrome 131 on macOS" */
  label: string | null;
}

const BROWSERS: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
  [/Firefox\/(\d+)/, 'Firefox'],
  [/FxiOS\/(\d+)/, 'Firefox'],
  [/CriOS\/(\d+)/, 'Chrome'],
  [/Chrome\/(\d+)/, 'Chrome'],
  [/Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari/, 'Safari'],
];
const SYSTEMS: [RegExp, string][] = [
  [/Windows NT/, 'Windows'],
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Android/, 'Android'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

export function parseUserAgent(ua: string | null | undefined): ParsedUserAgent {
  if (!ua) return { browser: null, os: null, device: 'unknown', label: null };
  if (/bot|crawler|spider|curl|wget|httpclient|python-requests|node-fetch|axios|postman/i.test(ua)) {
    const tool = ua.split(/[/ ]/)[0] || 'Bot';
    return { browser: tool, os: null, device: 'bot', label: tool };
  }
  let browser: string | null = null;
  for (const [re, name] of BROWSERS) {
    const m = ua.match(re);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  const os = SYSTEMS.find(([re]) => re.test(ua))?.[1] ?? null;
  const device = /iPad|Tablet/.test(ua) ? 'tablet' : /Mobi|iPhone|Android.*Mobile/.test(ua) ? 'mobile' : 'desktop';
  const label = browser && os ? `${browser} on ${os}` : (browser ?? os);
  return { browser, os, device, label };
}
