/**
 * Minimal in-memory stand-in for PrismaClient covering exactly the query shapes this service uses
 * (where with equality / operators / compound uniques, include, orderBy, take, atomic updateMany,
 * unique-constraint errors, interactive + batch $transaction). Lets unit and e2e tests exercise real
 * service logic without a database.
 */
import { randomUUID } from 'node:crypto';

type Row = Record<string, any>;
type Where = Record<string, any> | undefined;

interface Relation {
  model: ModelName;
  local: string;
  foreign: string;
  many?: boolean;
}

export const MODEL_NAMES = [
  'user',
  'oAuthAccount',
  'session',
  'refreshToken',
  'emailVerificationToken',
  'passwordResetToken',
  'organization',
  'workspace',
  'membership',
  'organizationBranding',
  'organizationBusinessHour',
  'holiday',
  'organizationSettings',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

const DEFAULTS: Record<ModelName, Row> = {
  user: { passwordHash: null, emailVerifiedAt: null, avatarUrl: null, passwordChangedAt: null },
  oAuthAccount: { email: null },
  session: { userAgent: null, ip: null, rememberMe: false, revokedAt: null, revokedReason: null },
  refreshToken: { rotatedAt: null, replacedById: null, revokedAt: null },
  emailVerificationToken: { attempts: 0, consumedAt: null },
  passwordResetToken: { usedAt: null },
  organization: {
    size: null, industry: null, createdById: null, legalName: null, website: null, description: null,
    country: null, timezone: 'UTC', currency: 'USD', defaultLanguage: 'en', languages: ['en'],
  },
  workspace: { createdById: null },
  membership: { role: 'MEMBER' },
  organizationBranding: {},
  organizationBusinessHour: { isWorkingDay: true, opensAt: null, closesAt: null },
  holiday: { recurring: false, description: null },
  organizationSettings: {},
};
const HAS_UPDATED_AT = new Set<ModelName>([
  'user', 'oAuthAccount', 'organization', 'workspace', 'membership',
  'organizationBranding', 'organizationBusinessHour', 'holiday', 'organizationSettings',
]);

const UNIQUES: Partial<Record<ModelName, string[][]>> = {
  user: [['email']],
  oAuthAccount: [['provider', 'providerAccountId'], ['userId', 'provider']],
  refreshToken: [['tokenHash']],
  passwordResetToken: [['tokenHash']],
  organization: [['slug']],
  workspace: [['organizationId', 'slug']],
  membership: [['userId', 'organizationId']],
  organizationBranding: [['organizationId']],
  organizationBusinessHour: [['organizationId', 'dayOfWeek']],
  holiday: [['organizationId', 'date', 'name']],
  organizationSettings: [['organizationId']],
};

const RELATIONS: Partial<Record<ModelName, Record<string, Relation>>> = {
  user: {
    memberships: { model: 'membership', local: 'id', foreign: 'userId', many: true },
    sessions: { model: 'session', local: 'id', foreign: 'userId', many: true },
    oauthAccounts: { model: 'oAuthAccount', local: 'id', foreign: 'userId', many: true },
  },
  session: {
    user: { model: 'user', local: 'userId', foreign: 'id' },
    refreshTokens: { model: 'refreshToken', local: 'id', foreign: 'sessionId', many: true },
  },
  refreshToken: { session: { model: 'session', local: 'sessionId', foreign: 'id' } },
  oAuthAccount: { user: { model: 'user', local: 'userId', foreign: 'id' } },
  membership: {
    user: { model: 'user', local: 'userId', foreign: 'id' },
    organization: { model: 'organization', local: 'organizationId', foreign: 'id' },
  },
  organization: {
    memberships: { model: 'membership', local: 'id', foreign: 'organizationId', many: true },
    workspaces: { model: 'workspace', local: 'id', foreign: 'organizationId', many: true },
  },
  workspace: { organization: { model: 'organization', local: 'organizationId', foreign: 'id' } },
};

// Cascade deletes (parent -> children foreign keys)
const CASCADE: Partial<Record<ModelName, [ModelName, string][]>> = {
  user: [
    ['oAuthAccount', 'userId'],
    ['session', 'userId'],
    ['emailVerificationToken', 'userId'],
    ['passwordResetToken', 'userId'],
    ['membership', 'userId'],
  ],
  session: [['refreshToken', 'sessionId']],
  organization: [
    ['membership', 'organizationId'],
    ['workspace', 'organizationId'],
    ['organizationBranding', 'organizationId'],
    ['organizationBusinessHour', 'organizationId'],
    ['holiday', 'organizationId'],
    ['organizationSettings', 'organizationId'],
  ],
};

const OPS = new Set(['equals', 'not', 'in', 'notIn', 'lt', 'lte', 'gt', 'gte']);
function clone<T>(v: T): T {
  if (v instanceof Date) return new Date(v.getTime()) as T;
  if (Array.isArray(v)) return v.map(clone) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Row).map(([k, x]) => [k, clone(x)])) as T;
  }
  return v;
}

const isPlain = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !(v instanceof Date) && !Array.isArray(v);
const norm = (v: unknown) => (v instanceof Date ? v.getTime() : v ?? null);
const eq = (a: unknown, b: unknown) => norm(a) === norm(b);

function matchOps(value: unknown, ops: Row): boolean {
  for (const [op, arg] of Object.entries(ops)) {
    if (arg === undefined) continue;
    const v = norm(value) as any;
    const a = norm(arg) as any;
    switch (op) {
      case 'equals': if (v !== a) return false; break;
      case 'not': if (isPlain(arg) ? matchOps(value, arg) : v === a) return false; break;
      case 'in': if (!(arg as unknown[]).map(norm).includes(v)) return false; break;
      case 'notIn': if ((arg as unknown[]).map(norm).includes(v)) return false; break;
      case 'lt': if (!(v !== null && v < a)) return false; break;
      case 'lte': if (!(v !== null && v <= a)) return false; break;
      case 'gt': if (!(v !== null && v > a)) return false; break;
      case 'gte': if (!(v !== null && v >= a)) return false; break;
      default: throw new Error(`FakePrisma: unsupported operator ${op}`);
    }
  }
  return true;
}

export function matchesWhere(row: Row, where: Where): boolean {
  for (const [key, cond] of Object.entries(where ?? {})) {
    if (cond === undefined) continue;
    if (key === 'AND') { if (!(cond as Where[]).every((w) => matchesWhere(row, w))) return false; continue; }
    if (key === 'OR') { if (!(cond as Where[]).some((w) => matchesWhere(row, w))) return false; continue; }
    if (key === 'NOT') { if (matchesWhere(row, cond)) return false; continue; }
    if (isPlain(cond)) {
      const keys = Object.keys(cond);
      if (keys.length > 0 && keys.every((k) => OPS.has(k))) {
        if (!matchOps(row[key], cond)) return false;
      } else if (!matchesWhere(row, cond)) {
        return false; // compound unique e.g. userId_organizationId: { userId, organizationId }
      }
    } else if (!eq(row[key], cond)) {
      return false;
    }
  }
  return true;
}

function applyData(row: Row, data: Row): void {
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (isPlain(v) && ('increment' in v || 'decrement' in v || 'set' in v)) {
      if ('set' in v) row[k] = v.set;
      if ('increment' in v) row[k] = (row[k] ?? 0) + v.increment;
      if ('decrement' in v) row[k] = (row[k] ?? 0) - v.decrement;
    } else {
      row[k] = v;
    }
  }
}

function sortRows(rows: Row[], orderBy: Row | Row[] | undefined): Row[] {
  if (!orderBy) return rows;
  const specs = (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((o) => Object.entries(o));
  return [...rows].sort((a, b) => {
    for (const [field, dir] of specs) {
      const x = norm(a[field]) as any;
      const y = norm(b[field]) as any;
      if (x === y) continue;
      return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1);
    }
    return 0;
  });
}

export class UniqueViolation extends Error {
  readonly code = 'P2002';
  constructor(readonly model: string, readonly fields: string[]) {
    super(`Unique constraint failed on ${model}(${fields.join(', ')})`);
  }
}
export class RecordNotFound extends Error {
  readonly code = 'P2025';
}

export class FakePrisma {
  readonly tables: Record<ModelName, Row[]> = Object.fromEntries(MODEL_NAMES.map((m) => [m, []])) as any;
  private seq = 0;

  constructor() {
    for (const m of MODEL_NAMES) (this as any)[m] = this.delegate(m);
  }

  // typed accessors used by tests
  declare user: any; declare oAuthAccount: any; declare session: any; declare refreshToken: any;
  declare emailVerificationToken: any; declare passwordResetToken: any; declare organization: any;
  declare workspace: any; declare membership: any;
  declare organizationBranding: any; declare organizationBusinessHour: any; declare holiday: any;
  declare organizationSettings: any;

  async $connect() {}
  async $disconnect() {}

  async $transaction(arg: unknown): Promise<unknown> {
    if (typeof arg === 'function') return (arg as (tx: this) => unknown)(this);
    const results = [];
    for (const p of arg as Promise<unknown>[]) results.push(await p);
    return results;
  }

  reset(): void {
    for (const m of MODEL_NAMES) this.tables[m].length = 0;
  }

  private withIncludes(model: ModelName, row: Row, include?: Row): Row {
    const out = clone(row);
    for (const [name, spec] of Object.entries(include ?? {})) {
      if (!spec) continue;
      const rel = RELATIONS[model]?.[name];
      if (!rel) throw new Error(`FakePrisma: unknown relation ${model}.${name}`);
      const nested = isPlain(spec) ? spec : {};
      const related = this.tables[rel.model].filter((r) => eq(r[rel.foreign], row[rel.local]));
      if (rel.many) {
        const filtered = sortRows(related.filter((r) => matchesWhere(r, nested.where)), nested.orderBy);
        out[name] = filtered.map((r) => this.withIncludes(rel.model, r, nested.include));
      } else {
        out[name] = related[0] ? this.withIncludes(rel.model, related[0], nested.include) : null;
      }
    }
    return out;
  }

  private checkUnique(model: ModelName, candidate: Row, selfId?: string): void {
    for (const fields of UNIQUES[model] ?? []) {
      const clash = this.tables[model].find(
        (r) => r.id !== selfId && fields.every((f) => candidate[f] != null && eq(r[f], candidate[f])),
      );
      if (clash) throw new UniqueViolation(model, fields);
    }
  }

  private delegate(model: ModelName) {
    const table = () => this.tables[model];
    const find = (where: Where) => table().filter((r) => matchesWhere(r, where));

    const delegate: Record<string, (args: Row) => Promise<any>> = {
      findUnique: async ({ where, include }: Row) => {
        const row = find(where)[0];
        return row ? this.withIncludes(model, row, include) : null;
      },
      findFirst: async ({ where, orderBy, include }: Row = {}) => {
        const row = sortRows(find(where), orderBy)[0];
        return row ? this.withIncludes(model, row, include) : null;
      },
      findMany: async ({ where, orderBy, include, take }: Row = {}) => {
        let rows = sortRows(find(where), orderBy);
        if (take !== undefined) rows = rows.slice(0, take);
        return rows.map((r) => this.withIncludes(model, r, include));
      },
      count: async ({ where }: Row = {}) => find(where).length,
      upsert: async ({ where, create, update, include }: Row) => {
        const existing = find(where)[0];
        if (existing) return delegate.update({ where: { id: existing.id }, data: update, include });
        return delegate.create({ data: create, include });
      },
      createMany: async ({ data }: Row) => {
        for (const d of data as Row[]) await delegate.create({ data: d });
        return { count: (data as Row[]).length };
      },
      create: async ({ data, include }: Row) => {
        const now = new Date(Date.now() + this.seq++); // strictly increasing timestamps
        const row: Row = {
          ...clone(DEFAULTS[model]),
          id: randomUUID(),
          createdAt: now,
          ...(model === 'session' ? { lastUsedAt: now } : {}),
          ...(HAS_UPDATED_AT.has(model) ? { updatedAt: now } : {}),
        };
        applyData(row, data);
        this.checkUnique(model, row);
        table().push(row);
        return this.withIncludes(model, row, include);
      },
      update: async ({ where, data, include }: Row) => {
        const row = find(where)[0];
        if (!row) throw new RecordNotFound(`${model} not found`);
        const next = { ...row };
        applyData(next, data);
        if (HAS_UPDATED_AT.has(model)) next.updatedAt = new Date();
        this.checkUnique(model, next, row.id);
        Object.assign(row, next);
        return this.withIncludes(model, row, include);
      },
      updateMany: async ({ where, data }: Row) => {
        const rows = find(where);
        for (const row of rows) {
          applyData(row, data);
          if (HAS_UPDATED_AT.has(model)) row.updatedAt = new Date();
        }
        return { count: rows.length };
      },
      delete: async ({ where }: Row) => {
        const row = find(where)[0];
        if (!row) throw new RecordNotFound(`${model} not found`);
        this.remove(model, [row]);
        return clone(row);
      },
      deleteMany: async ({ where }: Row = {}) => {
        const rows = find(where);
        this.remove(model, rows);
        return { count: rows.length };
      },
    };
    return delegate;
  }

  private remove(model: ModelName, rows: Row[]): void {
    const ids = new Set(rows.map((r) => r.id));
    this.tables[model] = this.tables[model].filter((r) => !ids.has(r.id));
    for (const [child, fk] of CASCADE[model] ?? []) {
      this.remove(child, this.tables[child].filter((r) => ids.has(r[fk])));
    }
  }
}

export function createFakePrisma(): FakePrisma {
  return new FakePrisma();
}
