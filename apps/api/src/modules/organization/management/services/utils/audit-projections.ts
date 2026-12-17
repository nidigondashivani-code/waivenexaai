import { createHash } from 'node:crypto';

/** Audit snapshots for organization-management changes (what goes into old/new values). */

export const omitTimestamps = <T extends { updatedAt?: unknown }>({ updatedAt: _u, ...rest }: T) => rest;

export const profileAudit = (o: { name: string; slug: string; size?: unknown; industry?: unknown; legalName?: unknown; website?: unknown; description?: unknown }) => ({
  name: o.name,
  slug: o.slug,
  size: o.size ?? null,
  industry: o.industry ?? null,
  legalName: o.legalName ?? null,
  website: o.website ?? null,
  description: o.description ?? null,
});

/** Inline images are summarised (size + type) instead of copying base64 into the audit log. */
export const brandingAudit = ({ updatedAt: _u, organizationId: _o, ...b }: { updatedAt: unknown; organizationId: string } & Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(b).map(([k, v]) =>
      typeof v === 'string' && v.startsWith('data:') ? [k, `${v.slice(5, v.indexOf(';'))} upload ${createHash('sha256').update(v).digest('hex').slice(0, 12)}`] : [k, v],
    ),
  );
