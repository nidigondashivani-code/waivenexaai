import { BlockList, isIP } from 'node:net';

/** "::ffff:10.0.0.1" → "10.0.0.1" so IPv4 rules match IPv4-mapped IPv6 clients. */
export function normalizeIp(ip: string): string {
  const v = ip.trim();
  return v.toLowerCase().startsWith('::ffff:') && isIP(v.slice(7)) === 4 ? v.slice(7) : v;
}

/** Single address or CIDR (IPv4 / IPv6). */
export function parseCidr(value: string): { address: string; prefix: number; family: 'ipv4' | 'ipv6' } | null {
  const [addr, bits] = value.trim().split('/');
  const version = isIP(addr ?? '');
  if (!version) return null;
  const max = version === 4 ? 32 : 128;
  const prefix = bits === undefined ? max : Number(bits);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > max || (bits !== undefined && !/^\d+$/.test(bits))) return null;
  return { address: addr!, prefix, family: version === 4 ? 'ipv4' : 'ipv6' };
}

export const isValidCidr = (value: string) => parseCidr(value) !== null;

/** True when `ip` falls inside any of the given addresses / CIDR ranges. */
export function ipMatches(ip: string | null | undefined, cidrs: readonly string[]): boolean {
  if (!ip || cidrs.length === 0) return false;
  const addr = normalizeIp(ip);
  const family = isIP(addr);
  if (!family) return false;
  const list = new BlockList();
  for (const c of cidrs) {
    const parsed = parseCidr(c);
    if (parsed) list.addSubnet(parsed.address, parsed.prefix, parsed.family);
  }
  return list.check(addr, family === 4 ? 'ipv4' : 'ipv6');
}
