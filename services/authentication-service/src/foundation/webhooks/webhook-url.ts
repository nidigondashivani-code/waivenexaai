import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ipMatches, normalizeIp } from '../../common/security/ip.js';

/**
 * SSRF protection for webhook endpoints: the platform makes outbound requests to customer URLs, so
 * those URLs must never reach loopback, private networks, link-local / cloud metadata services or
 * other special-purpose ranges. Checked when an endpoint is saved and again before every delivery
 * (DNS answers can change after the URL was accepted).
 */
export const BLOCKED_RANGES: readonly string[] = [
  // IPv4
  '0.0.0.0/8', // "this" network
  '10.0.0.0/8', // private
  '100.64.0.0/10', // carrier-grade NAT
  '127.0.0.0/8', // loopback
  '169.254.0.0/16', // link-local, incl. 169.254.169.254 cloud metadata
  '172.16.0.0/12', // private
  '192.0.0.0/24', // IETF protocol assignments
  '192.0.2.0/24', // TEST-NET-1
  '192.88.99.0/24', // 6to4 relay
  '192.168.0.0/16', // private
  '198.18.0.0/15', // benchmarking
  '198.51.100.0/24', // TEST-NET-2
  '203.0.113.0/24', // TEST-NET-3
  '224.0.0.0/4', // multicast
  '240.0.0.0/4', // reserved + broadcast
  // IPv6
  '::/128', // unspecified
  '::1/128', // loopback
  '64:ff9b::/96', // NAT64 (can map onto private IPv4)
  '100::/64', // discard
  '2001:db8::/32', // documentation
  'fc00::/7', // unique local
  'fe80::/10', // link-local
  'fec0::/10', // site-local (deprecated)
  'ff00::/8', // multicast
];

const BLOCKED_HOSTNAMES = [/^localhost$/i, /\.localhost$/i, /\.local$/i, /\.internal$/i, /^metadata$/i];

export function isBlockedAddress(ip: string): boolean {
  const addr = normalizeIp(ip);
  if (!isIP(addr)) return true;
  return ipMatches(addr, BLOCKED_RANGES);
}

export class WebhookUrlError extends Error {
  constructor(
    readonly code: 'WEBHOOK_URL_INVALID' | 'WEBHOOK_URL_INSECURE' | 'WEBHOOK_URL_FORBIDDEN' | 'WEBHOOK_URL_UNRESOLVABLE',
    message: string,
  ) {
    super(message);
  }
}

export interface UrlPolicy {
  /** Allow loopback / private targets (local development, tests). Never in production. */
  allowPrivate: boolean;
  /** Require https:// (production). */
  requireHttps: boolean;
  /** Injectable resolver (tests); defaults to the system resolver. */
  resolve?: (hostname: string) => Promise<string[]>;
}

const systemResolve = async (hostname: string) => (await lookup(hostname, { all: true, verbatim: true })).map((a) => a.address);

/** Throws WebhookUrlError unless `raw` is a public http(s) URL under the policy. Returns the parsed URL. */
export async function assertSafeWebhookUrl(raw: string, policy: UrlPolicy): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebhookUrlError('WEBHOOK_URL_INVALID', 'Enter a full URL, e.g. https://example.com/webhooks');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new WebhookUrlError('WEBHOOK_URL_INVALID', 'Webhook URLs must use https://');
  }
  if (policy.requireHttps && url.protocol !== 'https:') {
    throw new WebhookUrlError('WEBHOOK_URL_INSECURE', 'Webhook URLs must use https://');
  }
  if (url.username || url.password) {
    throw new WebhookUrlError('WEBHOOK_URL_INVALID', 'Put credentials in a custom header, not in the URL');
  }
  if (policy.allowPrivate) return url;

  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (BLOCKED_HOSTNAMES.some((re) => re.test(host))) {
    throw new WebhookUrlError('WEBHOOK_URL_FORBIDDEN', 'Webhook URLs cannot point to internal hosts');
  }
  let addresses: string[];
  if (isIP(host)) {
    addresses = [host];
  } else {
    try {
      addresses = await (policy.resolve ?? systemResolve)(host);
    } catch {
      throw new WebhookUrlError('WEBHOOK_URL_UNRESOLVABLE', `Couldn't resolve ${host}`);
    }
    if (addresses.length === 0) throw new WebhookUrlError('WEBHOOK_URL_UNRESOLVABLE', `Couldn't resolve ${host}`);
  }
  if (addresses.some(isBlockedAddress)) {
    throw new WebhookUrlError('WEBHOOK_URL_FORBIDDEN', 'Webhook URLs cannot point to private, loopback or link-local addresses');
  }
  return url;
}
