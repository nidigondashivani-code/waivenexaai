/**
 * Twelve-factor configuration: every setting comes from the environment, validated once at start-up.
 * Secrets (tokens, JWT secret, CI tokens) are read here and never logged or returned by any endpoint.
 */

export type OrchestratorKind = 'kubernetes' | 'docker' | 'none';
export type CiProviderKind = 'github' | 'gitlab' | 'azure' | 'jenkins' | 'none';
export type Role = 'viewer' | 'operator' | 'admin';

export interface Config {
  port: number;
  host: string;
  appEnv: string;
  serviceName: string;
  version: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  maxBodyBytes: number;
  upstreamTimeoutMs: number;
  corsOrigins: string[];
  auth: {
    /** `role:sha256hex` or `role:label:sha256hex` entries. */
    apiTokens: string;
    jwtSecret: string;
    jwtIssuer: string;
    jwtAudience: string;
    adminEmails: string[];
    operatorEmails: string[];
    viewerEmails: string[];
    mutationRateLimit: number;
    mutationRateWindowMs: number;
  };
  orchestrator: OrchestratorKind;
  kubernetes: {
    apiUrl: string;
    namespace: string;
    tokenPath: string;
    caPath: string;
    namespacePath: string;
  };
  docker: {
    host: string;
    project: string;
  };
  prometheusUrl: string;
  lokiUrl: string;
  lokiTenant: string;
  alertmanagerUrl: string;
  ci: {
    provider: CiProviderKind;
    apiUrl: string;
    repository: string;
    username: string;
    token: string;
    workflow: string;
  };
  backups: {
    manifestDir: string;
    cronJobPrefix: string;
    restoreCronJob: string;
    service: string;
    backupCommand: string;
    restoreCommand: string;
    targets: string[];
  };
  healthTargets: string;
  healthTimeoutMs: number;
  metricQueryOverrides: Record<string, string>;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

const list = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

function int(env: NodeJS.ProcessEnv, key: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new ConfigError(`${key} must be an integer between ${min} and ${max}`);
  return n;
}

function oneOf<T extends string>(env: NodeJS.ProcessEnv, key: string, allowed: readonly T[], fallback: T): T {
  const raw = (env[key] ?? '').trim().toLowerCase();
  if (!raw) return fallback;
  if (!(allowed as readonly string[]).includes(raw)) throw new ConfigError(`${key} must be one of: ${allowed.join(', ')}`);
  return raw as T;
}

const trimSlash = (url: string): string => url.replace(/\/+$/, '');

export function loadConfig(env: NodeJS.ProcessEnv = process.env, options: { requireAuth?: boolean } = {}): Config {
  const kubeHost = env.KUBERNETES_SERVICE_HOST;
  const kubePort = env.KUBERNETES_SERVICE_PORT ?? '443';
  const defaultKubeApi = kubeHost ? `https://${kubeHost.includes(':') ? `[${kubeHost}]` : kubeHost}:${kubePort}` : 'https://kubernetes.default.svc';

  const metricQueryOverrides: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith('METRIC_QUERY_') && value) metricQueryOverrides[key.slice('METRIC_QUERY_'.length).toLowerCase()] = value;
  }

  const config: Config = {
    port: int(env, 'PORT', 4300, 1, 65535),
    host: env.HOST ?? '0.0.0.0',
    appEnv: env.APP_ENV ?? 'development',
    serviceName: env.SERVICE_NAME ?? 'devops-service',
    version: env.APP_VERSION ?? 'dev',
    logLevel: oneOf(env, 'LOG_LEVEL', ['debug', 'info', 'warn', 'error'] as const, 'info'),
    maxBodyBytes: int(env, 'DEVOPS_MAX_BODY_BYTES', 16_384, 256, 1_048_576),
    upstreamTimeoutMs: int(env, 'DEVOPS_UPSTREAM_TIMEOUT_MS', 10_000, 100, 120_000),
    corsOrigins: list(env.DEVOPS_CORS_ORIGINS),
    auth: {
      apiTokens: env.DEVOPS_API_TOKENS ?? '',
      jwtSecret: env.DEVOPS_JWT_SECRET ?? '',
      jwtIssuer: env.JWT_ISSUER ?? 'wavenexa-auth',
      jwtAudience: env.JWT_AUDIENCE ?? 'wavenexa-api',
      adminEmails: list(env.DEVOPS_ADMIN_EMAILS).map((e) => e.toLowerCase()),
      operatorEmails: list(env.DEVOPS_OPERATOR_EMAILS).map((e) => e.toLowerCase()),
      viewerEmails: list(env.DEVOPS_VIEWER_EMAILS).map((e) => e.toLowerCase()),
      mutationRateLimit: int(env, 'DEVOPS_MUTATION_RATE_LIMIT', 30, 1, 10_000),
      mutationRateWindowMs: int(env, 'DEVOPS_MUTATION_RATE_WINDOW_MS', 60_000, 1_000, 3_600_000),
    },
    orchestrator: oneOf(env, 'ORCHESTRATOR', ['kubernetes', 'docker', 'none'] as const, kubeHost ? 'kubernetes' : 'none'),
    kubernetes: {
      apiUrl: trimSlash(env.KUBERNETES_API_URL ?? defaultKubeApi),
      namespace: env.DEVOPS_NAMESPACE ?? '',
      tokenPath: env.KUBERNETES_TOKEN_PATH ?? '/var/run/secrets/kubernetes.io/serviceaccount/token',
      caPath: env.KUBERNETES_CA_PATH ?? '/var/run/secrets/kubernetes.io/serviceaccount/ca.crt',
      namespacePath: env.KUBERNETES_NAMESPACE_PATH ?? '/var/run/secrets/kubernetes.io/serviceaccount/namespace',
    },
    docker: {
      host: env.DOCKER_HOST ?? 'tcp://docker-socket-proxy:2375',
      project: env.DOCKER_PROJECT ?? env.COMPOSE_PROJECT_NAME ?? '',
    },
    prometheusUrl: trimSlash(env.PROMETHEUS_URL ?? ''),
    lokiUrl: trimSlash(env.LOKI_URL ?? ''),
    lokiTenant: env.LOKI_TENANT ?? '',
    alertmanagerUrl: trimSlash(env.ALERTMANAGER_URL ?? ''),
    ci: {
      provider: oneOf(env, 'CI_PROVIDER', ['github', 'gitlab', 'azure', 'jenkins', 'none'] as const, 'none'),
      apiUrl: trimSlash(env.CI_API_URL ?? ''),
      repository: env.CI_REPOSITORY ?? '',
      username: env.CI_USERNAME ?? '',
      token: env.CI_TOKEN ?? '',
      workflow: env.CI_WORKFLOW ?? '',
    },
    backups: {
      manifestDir: env.BACKUP_MANIFEST_DIR ?? '',
      cronJobPrefix: env.BACKUP_CRONJOB_PREFIX ?? 'backup-',
      restoreCronJob: env.RESTORE_CRONJOB ?? 'restore-template',
      service: env.BACKUP_SERVICE ?? 'backup',
      backupCommand: env.BACKUP_COMMAND ?? '/usr/local/bin/secrets-env /opt/wavenexa/backup/entrypoint.sh run',
      restoreCommand: env.RESTORE_COMMAND ?? '/usr/local/bin/secrets-env /opt/wavenexa/backup/entrypoint.sh restore',
      targets: list(env.BACKUP_TARGETS ?? 'postgres,knowledge,redis,files,config,logs,models'),
    },
    healthTargets: env.HEALTH_TARGETS ?? '',
    healthTimeoutMs: int(env, 'HEALTH_TIMEOUT_MS', 3_000, 100, 60_000),
    metricQueryOverrides,
  };

  for (const [name, url] of [
    ['PROMETHEUS_URL', config.prometheusUrl],
    ['LOKI_URL', config.lokiUrl],
    ['ALERTMANAGER_URL', config.alertmanagerUrl],
    ['CI_API_URL', config.ci.apiUrl],
  ] as const) {
    if (url && !/^https?:\/\//.test(url)) throw new ConfigError(`${name} must be an http(s) URL`);
  }
  if (config.ci.provider === 'jenkins' && !config.ci.apiUrl) throw new ConfigError('CI_PROVIDER=jenkins needs CI_API_URL');
  if (config.ci.provider !== 'none' && !config.ci.repository) throw new ConfigError(`CI_PROVIDER=${config.ci.provider} needs CI_REPOSITORY`);
  if ((options.requireAuth ?? true) && config.appEnv === 'production' && !config.auth.apiTokens && !config.auth.jwtSecret) {
    throw new ConfigError('Set DEVOPS_API_TOKENS or DEVOPS_JWT_SECRET: the control plane refuses to start in production without authentication');
  }
  return config;
}
