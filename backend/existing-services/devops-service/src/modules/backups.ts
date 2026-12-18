import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Services } from '../app.ts';
import { badRequest, HttpError, notFound } from '../http/errors.ts';
import type { Router } from '../http/router.ts';
import { body, requiredString } from '../http/validate.ts';
import { log } from '../log.ts';

/**
 * Backup manifest written by infrastructure/backup scripts next to each archive:
 * { id, target, startedAt, finishedAt, status, sizeBytes, location, checksum }
 */
export interface BackupManifest {
  id: string;
  target: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  sizeBytes: number | null;
  location: string;
  checksum: string | null;
}

const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

export function parseManifest(raw: unknown): BackupManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'string' || !ID.test(m.id) || typeof m.target !== 'string' || typeof m.startedAt !== 'string' || typeof m.status !== 'string') return null;
  return {
    id: m.id,
    target: m.target,
    startedAt: m.startedAt,
    finishedAt: typeof m.finishedAt === 'string' ? m.finishedAt : null,
    status: m.status,
    sizeBytes: typeof m.sizeBytes === 'number' ? m.sizeBytes : null,
    location: typeof m.location === 'string' ? m.location : '',
    checksum: typeof m.checksum === 'string' ? m.checksum : null,
  };
}

/** Reads `*.json` manifests up to three directory levels deep, newest first. */
export async function readManifests(dir: string): Promise<BackupManifest[]> {
  if (!dir) return [];
  const found: BackupManifest[] = [];
  async function walk(path: string, depth: number): Promise<void> {
    let entries;
    try {
      entries = await readdir(path, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(path, entry.name);
      if (entry.isDirectory() && depth < 3) await walk(full, depth + 1);
      else if (entry.isFile() && entry.name.endsWith('.json')) {
        try {
          const manifest = parseManifest(JSON.parse(await readFile(full, 'utf8')));
          if (manifest) found.push(manifest);
        } catch {
          log('warn', 'backup_manifest_unreadable', { file: entry.name });
        }
      }
    }
  }
  await walk(dir, 0);
  return found.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function register(router: Router, { orchestrator, config }: Services): void {
  const cfg = config.backups;
  const targetPattern = /^[a-z][a-z0-9-]{0,62}$/;

  const validTarget = (value: string): string => {
    if (value !== 'all' && !cfg.targets.includes(value)) throw badRequest('UNKNOWN_BACKUP_TARGET', `target must be one of: all, ${cfg.targets.join(', ')}`);
    return value;
  };

  router.get('/backups', { role: 'viewer' }, async () => {
    const [manifests, schedules, runs] = await Promise.all([
      readManifests(cfg.manifestDir),
      orchestrator.kind === 'kubernetes' ? orchestrator.listCronJobs().then((list) => list.filter((c) => c.name.startsWith(cfg.cronJobPrefix) || c.name === cfg.restoreCronJob)) : Promise.resolve([]),
      orchestrator.kind === 'kubernetes'
        ? orchestrator.listJobs().then((list) => list.filter((j) => j.cronJob && (j.cronJob.startsWith(cfg.cronJobPrefix) || j.cronJob === cfg.restoreCronJob)))
        : Promise.resolve([]),
    ]);
    return {
      targets: cfg.targets,
      schedules: schedules.map((s) => ({ ...s, target: s.labels['wavenexa.ai/backup-target'] ?? (s.name === cfg.restoreCronJob ? 'restore' : s.name.slice(cfg.cronJobPrefix.length)) })),
      runs: runs.slice(0, 100),
      backups: manifests.slice(0, 500),
    };
  });

  router.post('/backups', { role: 'operator', audit: 'backup.create' }, async (ctx) => {
    const target = validTarget(requiredString(body(ctx.body), 'target', targetPattern, 63));
    ctx.status = 202;
    if (orchestrator.kind === 'docker') return orchestrator.execInService(cfg.service, [...cfg.backupCommand.split(/\s+/).filter(Boolean), target]);
    const cronJob = `${cfg.cronJobPrefix}${target}`;
    return orchestrator.runJobFromCronJob(cronJob, { BACKUP_TARGET: target, BACKUP_TRIGGER: 'manual' }, { 'wavenexa.ai/backup-target': target });
  });

  /** Destructive: the body must repeat the backup id as `confirm`. */
  router.post('/backups/:id/restore', { role: 'operator', audit: 'backup.restore' }, async (ctx) => {
    const id = ctx.params.id as string;
    const b = body(ctx.body);
    const target = validTarget(requiredString(b, 'target', targetPattern, 63));
    if (b.confirm !== id) throw badRequest('CONFIRMATION_REQUIRED', 'Restoring overwrites live data: send "confirm" equal to the backup id');

    if (cfg.manifestDir) {
      const manifest = (await readManifests(cfg.manifestDir)).find((m) => m.id === id);
      if (!manifest) throw notFound('BACKUP_NOT_FOUND', 'No backup with this id');
      if (target !== 'all' && manifest.target !== target && manifest.target !== 'all') {
        throw new HttpError(409, 'BACKUP_TARGET_MISMATCH', `Backup ${id} holds ${manifest.target}, not ${target}`);
      }
      if (manifest.status !== 'succeeded' && manifest.status !== 'success') throw new HttpError(409, 'BACKUP_INCOMPLETE', 'Only successful backups can be restored');
    }

    ctx.status = 202;
    if (orchestrator.kind === 'docker') return orchestrator.execInService(cfg.service, [...cfg.restoreCommand.split(/\s+/).filter(Boolean), target, id]);
    return orchestrator.runJobFromCronJob(cfg.restoreCronJob, { RESTORE_TARGET: target, RESTORE_BACKUP_ID: id }, { 'wavenexa.ai/restore-target': target });
  });
}
