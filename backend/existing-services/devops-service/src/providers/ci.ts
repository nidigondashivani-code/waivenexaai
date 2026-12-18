import type { Config } from '../config.ts';
import { unavailable } from '../http/errors.ts';
import { requestJson } from './http-client.ts';

export type PipelineStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'skipped' | 'unknown';

export interface PipelineRun {
  id: string;
  provider: string;
  name: string;
  status: PipelineStatus;
  branch: string | null;
  commit: string | null;
  event: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationSeconds: number | null;
  url: string | null;
}

export interface PipelineSource {
  readonly provider: string;
  list(limit: number): Promise<PipelineRun[]>;
  get(id: string): Promise<PipelineRun>;
}

const duration = (start: string | null, end: string | null): number | null =>
  start && end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000)) : null;

/* ── GitHub Actions ─────────────────────────────────────────────────────────── */
interface GhRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  head_branch: string | null;
  head_sha: string;
  event: string;
  run_started_at?: string;
  created_at: string;
  updated_at: string;
  html_url: string;
}
function githubStatus(run: GhRun): PipelineStatus {
  if (run.status !== 'completed') return run.status === 'in_progress' ? 'running' : 'queued';
  switch (run.conclusion) {
    case 'success':
      return 'succeeded';
    case 'failure':
    case 'timed_out':
    case 'startup_failure':
      return 'failed';
    case 'cancelled':
      return 'cancelled';
    case 'skipped':
    case 'neutral':
      return 'skipped';
    default:
      return 'unknown';
  }
}
export function normalizeGithub(run: GhRun): PipelineRun {
  const startedAt = run.run_started_at ?? run.created_at;
  const finishedAt = run.status === 'completed' ? run.updated_at : null;
  return {
    id: String(run.id),
    provider: 'github',
    name: run.name,
    status: githubStatus(run),
    branch: run.head_branch,
    commit: run.head_sha,
    event: run.event,
    startedAt,
    finishedAt,
    durationSeconds: duration(startedAt, finishedAt),
    url: run.html_url,
  };
}

/* ── GitLab CI ──────────────────────────────────────────────────────────────── */
interface GlPipeline {
  id: number;
  status: string;
  ref: string;
  sha: string;
  source?: string;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
  duration?: number | null;
  web_url: string;
  name?: string | null;
}
export function normalizeGitlab(p: GlPipeline): PipelineRun {
  const map: Record<string, PipelineStatus> = {
    created: 'queued',
    waiting_for_resource: 'queued',
    preparing: 'queued',
    pending: 'queued',
    scheduled: 'queued',
    running: 'running',
    success: 'succeeded',
    failed: 'failed',
    canceled: 'cancelled',
    skipped: 'skipped',
    manual: 'queued',
  };
  const startedAt = p.started_at ?? p.created_at;
  return {
    id: String(p.id),
    provider: 'gitlab',
    name: p.name ?? `pipeline #${p.id}`,
    status: map[p.status] ?? 'unknown',
    branch: p.ref,
    commit: p.sha,
    event: p.source ?? null,
    startedAt,
    finishedAt: p.finished_at ?? null,
    durationSeconds: p.duration ?? duration(startedAt, p.finished_at ?? null),
    url: p.web_url,
  };
}

/* ── Azure DevOps ───────────────────────────────────────────────────────────── */
interface AzBuild {
  id: number;
  buildNumber: string;
  status: string;
  result?: string;
  sourceBranch?: string;
  sourceVersion?: string;
  reason?: string;
  startTime?: string;
  queueTime?: string;
  finishTime?: string;
  definition?: { name: string };
  _links?: { web?: { href: string } };
}
export function normalizeAzure(b: AzBuild): PipelineRun {
  let status: PipelineStatus;
  if (b.status === 'completed') {
    status = b.result === 'succeeded' ? 'succeeded' : b.result === 'canceled' ? 'cancelled' : b.result === 'failed' || b.result === 'partiallySucceeded' ? 'failed' : 'unknown';
  } else {
    status = b.status === 'inProgress' || b.status === 'cancelling' ? 'running' : b.status === 'notStarted' || b.status === 'postponed' ? 'queued' : 'unknown';
  }
  const startedAt = b.startTime ?? b.queueTime ?? null;
  return {
    id: String(b.id),
    provider: 'azure',
    name: `${b.definition?.name ?? 'build'} ${b.buildNumber}`,
    status,
    branch: b.sourceBranch?.replace(/^refs\/heads\//, '') ?? null,
    commit: b.sourceVersion ?? null,
    event: b.reason ?? null,
    startedAt,
    finishedAt: b.finishTime ?? null,
    durationSeconds: duration(startedAt, b.finishTime ?? null),
    url: b._links?.web?.href ?? null,
  };
}

/* ── Jenkins ────────────────────────────────────────────────────────────────── */
interface JkBuild {
  number: number;
  result: string | null;
  building: boolean;
  timestamp: number;
  duration: number;
  url: string;
  fullDisplayName?: string;
}
export function normalizeJenkins(b: JkBuild): PipelineRun {
  const map: Record<string, PipelineStatus> = { SUCCESS: 'succeeded', FAILURE: 'failed', UNSTABLE: 'failed', ABORTED: 'cancelled', NOT_BUILT: 'skipped' };
  const startedAt = new Date(b.timestamp).toISOString();
  const finishedAt = b.building ? null : new Date(b.timestamp + b.duration).toISOString();
  return {
    id: String(b.number),
    provider: 'jenkins',
    name: b.fullDisplayName ?? `build #${b.number}`,
    status: b.building ? 'running' : (map[b.result ?? ''] ?? 'unknown'),
    branch: null,
    commit: null,
    event: null,
    startedAt,
    finishedAt,
    durationSeconds: b.building ? null : Math.round(b.duration / 1000),
    url: b.url,
  };
}

/* ── Factory ────────────────────────────────────────────────────────────────── */
export function createPipelineSource(config: Config['ci'], timeoutMs: number): PipelineSource {
  const get = <T>(url: string, headers: Record<string, string>) => requestJson<T>({ upstream: 'ci', url, headers, timeoutMs });

  switch (config.provider) {
    case 'github': {
      // CI_REPOSITORY = owner/repo; CI_API_URL for GitHub Enterprise Server; CI_WORKFLOW = optional workflow file name.
      const api = config.apiUrl || 'https://api.github.com';
      const headers = {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'wavenexa-devops-service',
        ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
      };
      const repo = config.repository.split('/').map(encodeURIComponent).join('/');
      const base = config.workflow ? `${api}/repos/${repo}/actions/workflows/${encodeURIComponent(config.workflow)}/runs` : `${api}/repos/${repo}/actions/runs`;
      return {
        provider: 'github',
        list: async (limit) => (await get<{ workflow_runs: GhRun[] }>(`${base}?per_page=${limit}`, headers)).workflow_runs.map(normalizeGithub),
        get: async (id) => normalizeGithub(await get<GhRun>(`${api}/repos/${repo}/actions/runs/${encodeURIComponent(id)}`, headers)),
      };
    }
    case 'gitlab': {
      // CI_REPOSITORY = group/project (or numeric id); CI_API_URL for self-managed GitLab.
      const api = config.apiUrl || 'https://gitlab.com/api/v4';
      const project = encodeURIComponent(config.repository);
      const headers: Record<string, string> = config.token ? { 'private-token': config.token } : {};
      return {
        provider: 'gitlab',
        list: async (limit) => (await get<GlPipeline[]>(`${api}/projects/${project}/pipelines?per_page=${limit}`, headers)).map(normalizeGitlab),
        get: async (id) => normalizeGitlab(await get<GlPipeline>(`${api}/projects/${project}/pipelines/${encodeURIComponent(id)}`, headers)),
      };
    }
    case 'azure': {
      // CI_REPOSITORY = organization/project; CI_TOKEN = personal access token (Build: read); CI_API_URL for Azure DevOps Server.
      const api = config.apiUrl || 'https://dev.azure.com';
      const [org = '', project = ''] = config.repository.split('/');
      const headers: Record<string, string> = config.token ? { authorization: `Basic ${Buffer.from(`:${config.token}`).toString('base64')}` } : {};
      const base = `${api}/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/build/builds`;
      return {
        provider: 'azure',
        list: async (limit) => (await get<{ value: AzBuild[] }>(`${base}?$top=${limit}&api-version=7.1`, headers)).value.map(normalizeAzure),
        get: async (id) => normalizeAzure(await get<AzBuild>(`${base}/${encodeURIComponent(id)}?api-version=7.1`, headers)),
      };
    }
    case 'jenkins': {
      // CI_API_URL = Jenkins base URL; CI_REPOSITORY = job path (folder/job); CI_USERNAME + CI_TOKEN = API token.
      const job = config.repository.split('/').filter(Boolean).map((p) => `job/${encodeURIComponent(p)}`).join('/');
      const headers: Record<string, string> = config.token ? { authorization: `Basic ${Buffer.from(`${config.username}:${config.token}`).toString('base64')}` } : {};
      const tree = 'number,result,building,timestamp,duration,url,fullDisplayName';
      return {
        provider: 'jenkins',
        list: async (limit) =>
          (await get<{ builds: JkBuild[] }>(`${config.apiUrl}/${job}/api/json?tree=${encodeURIComponent(`builds[${tree}]{0,${limit}}`)}`, headers)).builds.map(normalizeJenkins),
        get: async (id) => normalizeJenkins(await get<JkBuild>(`${config.apiUrl}/${job}/${encodeURIComponent(id)}/api/json?tree=${encodeURIComponent(tree)}`, headers)),
      };
    }
    default: {
      const off = () => unavailable('CI_NOT_CONFIGURED', 'Set CI_PROVIDER (github, gitlab, azure or jenkins)');
      return {
        provider: 'none',
        list: async () => {
          throw off();
        },
        get: async () => {
          throw off();
        },
      };
    }
  }
}
