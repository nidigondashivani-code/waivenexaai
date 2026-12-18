import { connect } from 'node:net';
import { ConfigError } from '../config.ts';
import { request } from '../providers/http-client.ts';

export interface HealthTarget {
  name: string;
  protocol: 'http' | 'https' | 'tcp';
  url: string;
  host: string;
  port: number;
}

export interface ProbeResult {
  name: string;
  target: string;
  status: 'up' | 'down';
  latencyMs: number;
  statusCode?: number;
  error?: string;
  checkedAt: string;
}

const NAME = /^[a-z0-9][a-z0-9_.-]{0,62}$/i;

/**
 * Parses HEALTH_TARGETS: `name=http://host:port/path,name2=tcp://host:port`. Credentials in URLs are rejected
 * (probes are unauthenticated) so a target list can never leak a secret through /status.
 */
export function parseHealthTargets(spec: string): HealthTarget[] {
  const targets: HealthTarget[] = [];
  const seen = new Set<string>();
  for (const raw of spec.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)) {
    const eq = raw.indexOf('=');
    if (eq <= 0) throw new ConfigError(`HEALTH_TARGETS entry "${raw}" must look like name=http://host:port/path`);
    const name = raw.slice(0, eq).trim();
    const value = raw.slice(eq + 1).trim();
    if (!NAME.test(name)) throw new ConfigError(`HEALTH_TARGETS name "${name}" is invalid`);
    if (seen.has(name)) throw new ConfigError(`HEALTH_TARGETS name "${name}" is duplicated`);
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new ConfigError(`HEALTH_TARGETS url for "${name}" is invalid`);
    }
    const protocol = url.protocol.replace(':', '');
    if (protocol !== 'http' && protocol !== 'https' && protocol !== 'tcp') throw new ConfigError(`HEALTH_TARGETS "${name}" must use http, https or tcp`);
    if (url.username || url.password) throw new ConfigError(`HEALTH_TARGETS "${name}" must not contain credentials`);
    const port = Number(url.port || (protocol === 'https' ? 443 : protocol === 'http' ? 80 : 0));
    if (!port) throw new ConfigError(`HEALTH_TARGETS "${name}" needs a port`);
    seen.add(name);
    targets.push({ name, protocol, url: value, host: url.hostname.replace(/^\[|\]$/g, ''), port });
  }
  return targets;
}

function tcpProbe(host: string, port: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port });
    const done = (err?: Error) => {
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };
    socket.setTimeout(timeoutMs, () => done(new Error('timeout')));
    socket.once('connect', () => done());
    socket.once('error', (err) => done(err));
  });
}

export async function probe(target: HealthTarget, timeoutMs: number): Promise<ProbeResult> {
  const started = performance.now();
  const base = { name: target.name, target: target.url, checkedAt: new Date().toISOString() };
  try {
    if (target.protocol === 'tcp') {
      await tcpProbe(target.host, target.port, timeoutMs);
      return { ...base, status: 'up', latencyMs: Math.round(performance.now() - started) };
    }
    const res = await request({ upstream: target.name, url: target.url, timeoutMs, maxBytes: 256 * 1024, headers: { accept: '*/*', 'user-agent': 'wavenexa-health-monitor' } });
    const ok = res.status >= 200 && res.status < 400;
    return { ...base, status: ok ? 'up' : 'down', latencyMs: Math.round(performance.now() - started), statusCode: res.status, ...(ok ? {} : { error: `HTTP ${res.status}` }) };
  } catch (err) {
    return { ...base, status: 'down', latencyMs: Math.round(performance.now() - started), error: err instanceof Error && 'code' in err ? String((err as { code: unknown }).code) : 'unreachable' };
  }
}

export function probeAll(targets: HealthTarget[], timeoutMs: number): Promise<ProbeResult[]> {
  return Promise.all(targets.map((t) => probe(t, timeoutMs)));
}
