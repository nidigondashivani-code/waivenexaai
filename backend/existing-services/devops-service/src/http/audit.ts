import { log } from '../log.ts';

export interface AuditRecord {
  time: string;
  actor: string;
  role: string | null;
  action: string;
  target: string;
  result: 'success' | 'failure' | 'denied';
  requestId: string;
  status: number;
  code?: string;
}

/**
 * Audit trail for every state-changing request. Each record is one JSON line on stdout (`msg: "audit"`),
 * which the log pipeline ships to Loki: that is the durable store. The in-memory ring buffer only serves
 * GET /audit for this replica's recent activity.
 */
export class AuditLog {
  private readonly capacity: number;
  private readonly records: AuditRecord[] = [];

  constructor(capacity = 500) {
    this.capacity = capacity;
  }

  write(record: Omit<AuditRecord, 'time'>): AuditRecord {
    const full: AuditRecord = { time: new Date().toISOString(), ...record };
    this.records.push(full);
    if (this.records.length > this.capacity) this.records.shift();
    log(record.result === 'success' ? 'info' : 'warn', 'audit', { ...full });
    return full;
  }

  recent(limit = 100, filter: { actor?: string; action?: string; result?: string } = {}): AuditRecord[] {
    return this.records
      .filter((r) => (!filter.actor || r.actor === filter.actor) && (!filter.action || r.action === filter.action) && (!filter.result || r.result === filter.result))
      .slice(-limit)
      .reverse();
  }
}
