/**
 * Container HEALTHCHECK for both modes of the image: succeeds when the API (PORT, default 4300) or the
 * health monitor (HEALTH_MONITOR_PORT, default 4310) answers /livez. HEALTHCHECK_PORT pins one port.
 */
const ports = process.env.HEALTHCHECK_PORT
  ? [process.env.HEALTHCHECK_PORT]
  : [process.env.PORT ?? '4300', process.env.HEALTH_MONITOR_PORT ?? '4310'];

const check = async (port: string): Promise<boolean> => {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/livez`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
};

const results = await Promise.all(ports.map(check));
process.exit(results.some(Boolean) ? 0 : 1);
