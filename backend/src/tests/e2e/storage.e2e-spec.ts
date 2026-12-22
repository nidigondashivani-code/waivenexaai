import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FoundationApp } from '../support/foundation-app.js';

// Files go to a throw-away directory with a 1 MB upload limit; env must be set before the app loads.
const STORAGE_DIR = mkdtempSync(join(tmpdir(), 'wn-storage-'));
process.env.STORAGE_DIR = STORAGE_DIR;
process.env.STORAGE_MAX_UPLOAD_MB = '1';
const { createFoundationApp } = await import('../support/foundation-app.js');

const GB = 1024 ** 3;
const binary = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

/**
 * Storage end to end: multipart upload to the local driver (category, checksum, sanitized names,
 * size limit, blocked types, plan quota), list / filter / sort, download and inline preview,
 * delete, usage summary, quota notifications, RBAC, audit and activity.
 */
describe('Storage (e2e, in-memory Prisma, local driver)', () => {
  let f: FoundationApp;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let member: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let pdfId = '';
  let pngId = '';
  const pdf = Buffer.from('%PDF-1.7\nquarterly report\n%%EOF');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

  beforeAll(async () => {
    f = await createFoundationApp();
    manager = await f.member('manager@example.com', 'ADMIN');
    member = await f.member('member@example.com', 'MEMBER');
    viewer = await f.member('viewer@example.com', 'MEMBER');
    // Employees hold no storage permissions by default: these two are granted browsing and uploading.
    for (const user of [member, viewer]) {
      for (const permission of ['storage:read', 'storage:create']) {
        await f.http.put(`${f.base}/permissions/users/${user.userId}/overrides`).set(f.as(f.owner.token)).send({ permission, effect: 'ALLOW' }).expect(200);
      }
    }
  });

  afterAll(async () => {
    await f?.close();
    rmSync(STORAGE_DIR, { recursive: true, force: true });
  });

  it('uploads a file: category from MIME, SHA-256 checksum, sanitized UTF-8 name, bytes on disk', async () => {
    const res = await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .attach('file', pdf, { filename: '../Q1 réport?.pdf', contentType: 'application/pdf' })
      .expect(201);
    pdfId = res.body.id;
    expect(res.body).toMatchObject({
      name: 'Q1 réport.pdf',
      mimeType: 'application/pdf',
      size: pdf.length,
      category: 'DOCUMENT',
      checksum: createHash('sha256').update(pdf).digest('hex'),
      uploadedBy: { id: member.userId, email: 'member@example.com' },
      previewable: false,
      workspaceId: null,
    });
    expect(res.body.storageKey).toBeUndefined();
    const row = f.db.tables.storedFile.find((r) => r.id === pdfId)!;
    expect(row.storageKey.startsWith(`${f.orgId}/`)).toBe(true);
    expect(existsSync(join(STORAGE_DIR, row.storageKey))).toBe(true);
    // The multer temp file is removed after the upload.
    expect(readdirSync(join(STORAGE_DIR, '.uploads'))).toEqual([]);

    const img = await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .attach('file', png, { filename: 'logo.png', contentType: 'image/png' })
      .expect(201);
    pngId = img.body.id;
    expect(img.body).toMatchObject({ category: 'IMAGE', previewable: true });

    const voice = await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .field('category', 'KNOWLEDGE')
      .attach('file', Buffer.from('ID3 audio'), { filename: 'call.mp3', contentType: 'audio/mpeg' })
      .expect(201);
    expect(voice.body.category).toBe('KNOWLEDGE');
  });

  it('rejects missing, oversized, executable and empty uploads', async () => {
    await f.http.post(`${f.base}/storage/files`).set(f.as(member.token)).field('category', 'IMAGE').expect(400)
      .expect(({ body }) => expect(body.code).toBe('FILE_REQUIRED'));
    await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .attach('file', Buffer.alloc(1024 * 1024 + 1, 1), { filename: 'big.bin', contentType: 'application/octet-stream' })
      .expect(413)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'FILE_TOO_LARGE', details: { maxBytes: 1024 * 1024 } }));
    await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .attach('file', Buffer.from('MZ'), { filename: 'setup.exe', contentType: 'application/octet-stream' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('FILE_TYPE_NOT_ALLOWED'));
    await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .field('category', 'NOPE')
      .attach('file', pdf, { filename: 'a.pdf', contentType: 'application/pdf' })
      .expect(400);
    expect(f.db.tables.storedFile).toHaveLength(3);
    expect(readdirSync(join(STORAGE_DIR, '.uploads'))).toEqual([]);
  });

  it('lists with search, category filter, sort and pagination', async () => {
    const all = await f.http.get(`${f.base}/storage/files?pageSize=2`).set(f.as(viewer.token)).expect(200);
    expect(all.body).toMatchObject({ total: 3, pageCount: 2 });
    expect(all.body.items.map((x: { name: string }) => x.name)).toEqual(['call.mp3', 'logo.png']);
    const images = await f.http.get(`${f.base}/storage/files?category=IMAGE`).set(f.as(viewer.token)).expect(200);
    expect(images.body.items.map((x: { name: string }) => x.name)).toEqual(['logo.png']);
    const search = await f.http.get(`${f.base}/storage/files?search=RÉPORT`).set(f.as(viewer.token)).expect(200);
    expect(search.body.items.map((x: { id: string }) => x.id)).toEqual([pdfId]);
    const bySize = await f.http.get(`${f.base}/storage/files?sort=size&order=asc`).set(f.as(viewer.token)).expect(200);
    expect(bySize.body.items.map((x: { size: number }) => x.size)).toEqual([9, 12, pdf.length]);
  });

  it('downloads as an attachment and previews safe images inline', async () => {
    const res = await f.http
      .get(`${f.base}/storage/files/${pdfId}/download`)
      .set(f.as(viewer.token))
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(Buffer.compare(res.body, pdf)).toBe(0);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toBe(`attachment; filename*=UTF-8''Q1%20r%C3%A9port.pdf; filename="Q1 r_port.pdf"`);

    const inline = await f.http.get(`${f.base}/storage/files/${pngId}/download?inline=true`).set(f.as(viewer.token)).buffer(true).parse(binary).expect(200);
    expect(inline.headers['content-disposition']).toMatch(/^inline;/);
    // Non-previewable files are always attachments.
    const forced = await f.http.get(`${f.base}/storage/files/${pdfId}/download?inline=true`).set(f.as(viewer.token)).buffer(true).parse(binary).expect(200);
    expect(forced.headers['content-disposition']).toMatch(/^attachment;/);
  });

  it('isolates organizations', async () => {
    const other = await f.signUp('other@example.com');
    const org = await f.http.post('/api/v1/organizations').set(f.as(other.token)).send({ name: 'Other Org' }).expect(201);
    await f.http.get(`/api/v1/organizations/${org.body.id}/storage/files/${pdfId}`).set(f.as(other.token)).expect(404);
    await f.http.get(`/api/v1/organizations/${org.body.id}/storage/files/${pdfId}/download`).set(f.as(other.token)).expect(404);
    await f.http.get(`${f.base}/storage/files/${pdfId}/download`).set(f.as(other.token)).expect(403);
  });

  it('summarizes usage by category against the plan quota', async () => {
    const res = await f.http.get(`${f.base}/storage/usage`).set(f.as(viewer.token)).expect(200);
    expect(res.body).toMatchObject({
      usedBytes: pdf.length + png.length + 9,
      fileCount: 3,
      planKey: 'free',
      quotaBytes: 1 * GB,
      maxUploadBytes: 1024 * 1024,
    });
    expect(res.body.categories).toHaveLength(7);
    expect(res.body.categories.find((c: { category: string }) => c.category === 'IMAGE')).toEqual({ category: 'IMAGE', bytes: png.length, count: 1 });
    expect(res.body.categories.find((c: { category: string }) => c.category === 'VIDEO')).toEqual({ category: 'VIDEO', bytes: 0, count: 0 });
  });

  it('enforces the quota and notifies billing managers when usage crosses 80 %', async () => {
    const used = pdf.length + png.length + 9;
    const filler = await f.db.storedFile.create({
      data: {
        organizationId: f.orgId, name: 'archive.zip', mimeType: 'application/zip', size: Math.floor(0.8 * GB) - used - 10,
        category: 'EXPORT', storageKey: `${f.orgId}/filler`, checksum: 'x',
      },
    });
    await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .attach('file', Buffer.from('twenty bytes of text'), { filename: 'notes.txt', contentType: 'text/plain' })
      .expect(201);
    await f.flush();
    const note = f.db.tables.notification.find((n) => n.type === 'billing.usage_threshold');
    expect(note).toMatchObject({ userId: f.owner.userId, link: '/dashboard/storage', severity: 'WARNING' });

    f.db.tables.storedFile.find((r) => r.id === filler.id)!.size = GB - 100;
    await f.http
      .post(`${f.base}/storage/files`)
      .set(f.as(member.token))
      .attach('file', pdf, { filename: 'more.pdf', contentType: 'application/pdf' })
      .expect(413)
      .expect(({ body }) => expect(body.code).toBe('STORAGE_QUOTA_EXCEEDED'));
    f.db.tables.storedFile = f.db.tables.storedFile.filter((r) => r.id !== filler.id);
  });

  it('enforces permissions: employees read and upload only when granted, only admins and owners delete', async () => {
    const plain = await f.member('plain@example.com', 'MEMBER');
    await f.http.get(`${f.base}/storage/files`).set(f.as(plain.token)).expect(403);
    await f.http.get(`${f.base}/storage/files/${pdfId}/download`).set(f.as(plain.token)).expect(403);
    await f.http.get(`${f.base}/storage/usage`).set(f.as(plain.token)).expect(403);
    await f.http.post(`${f.base}/storage/files`).set(f.as(plain.token)).attach('file', pdf, 'x.pdf').expect(403);
    await f.http.delete(`${f.base}/storage/files/${pdfId}`).set(f.as(member.token)).expect(403);
    await f.http.delete(`${f.base}/storage/files/${pdfId}`).set(f.as(viewer.token)).expect(403);
    // A DENY override takes the granted storage:create away again; storage:read is untouched.
    await f.http.put(`${f.base}/permissions/users/${viewer.userId}/overrides`).set(f.as(f.owner.token)).send({ permission: 'storage:create', effect: 'DENY' }).expect(200);
    await f.http.post(`${f.base}/storage/files`).set(f.as(viewer.token)).attach('file', pdf, 'x.pdf').expect(403);
    await f.http.get(`${f.base}/storage/files`).set(f.as(viewer.token)).expect(200);
  });

  it('deletes a file: hidden from lists, bytes removed, audited and logged', async () => {
    const key = f.db.tables.storedFile.find((r) => r.id === pdfId)!.storageKey;
    await f.http.delete(`${f.base}/storage/files/${pdfId}`).set(f.as(manager.token)).expect(200, { success: true });
    await f.http.get(`${f.base}/storage/files/${pdfId}`).set(f.as(manager.token)).expect(404)
      .expect(({ body }) => expect(body.code).toBe('FILE_NOT_FOUND'));
    expect(existsSync(join(STORAGE_DIR, key))).toBe(false);
    expect(f.db.tables.storedFile.find((r) => r.id === pdfId)!.deletedAt).toBeTruthy();

    await f.flush();
    expect(f.db.tables.auditLog.filter((a) => a.entityId === pdfId).map((a) => a.action)).toEqual(['CREATE', 'DELETE']);
    const activity = f.db.tables.activityLog.filter((a) => a.targetId === pdfId).map((a) => a.description);
    expect(activity).toEqual(['uploaded "Q1 réport.pdf"', 'deleted "Q1 réport.pdf"']);
  });
});
