import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { STRONG_PASSWORD } from '../support/auth-harness.js';

type Person = { token: string; userId: string };
const KNOWLEDGE = { faqs: true, documents: true, policies: false, websiteUrl: null };
const BUILDER_PERMISSIONS = ['voice:create', 'voice:delete', 'voice:publish'];
const SETTINGS = { pitch: 0, speed: 1, stability: 0.4, similarity: 0.8, style: 0.1, volume: 0.9, pauseMs: 0, emotion: 'neutral', speakerBoost: true };

/**
 * The owner invites people into departments; each person then builds, tests and publishes agents for
 * their department on their own, and cannot reach another department's agents, voices or knowledge.
 */
describe('Sector workspace (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  const people: Record<string, Person> = {};
  const dept: Record<string, string> = {};
  const v = (path: string) => `${f.base}/voice${path}`;
  const code = (expected: string) => ({ body }: { body: { code: string } }) => expect(body.code).toBe(expected);
  let agentId = '';
  let profileId = '';
  let sourceId = '';

  /** Invite by email, then accept with a new account: the whole path an employee takes. */
  const hire = async (email: string, role: string | undefined, department: string) => {
    await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email, role, departmentId: dept[department], firstName: 'New', lastName: 'Hire' }).expect(201);
    const token = new URL(f.mail.last(email, 'invitation').actionUrl!).searchParams.get('token')!;
    const preview = await f.http.get(`/api/v1/invitations/preview?token=${token}`).expect(200);
    expect(preview.body).toMatchObject({ email, departmentName: department });
    const accepted = await f.http.post('/api/v1/invitations/accept-new').send({ token, name: 'New Hire', password: STRONG_PASSWORD }).expect((r) => expect(r.status).toBeLessThan(300));
    return { token: accepted.body.accessToken as string, userId: accepted.body.user.id as string };
  };

  beforeAll(async () => {
    delete process.env.ELEVENLABS_API_KEY;
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => { throw new TypeError('offline'); });
    f = await createFoundationApp();
    await f.usePlan('business');
    for (const name of ['Sales', 'Support']) {
      dept[name] = (await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name }).expect(201)).body.id;
    }
    people.sales = await hire('sales@example.com', undefined, 'Sales');
    people.colleague = await hire('colleague@example.com', 'MEMBER', 'Sales');
    people.support = await hire('support@example.com', 'MEMBER', 'Support');
    const provider = (await f.http.get(v('/providers')).set(f.as(f.owner.token)).expect(200)).body.items[0];
    await f.db.voice.create({ data: { organizationId: f.orgId, providerId: provider.id, providerVoiceId: 'el_rachel', name: 'Rachel', languages: ['en-US'] } });
    people.unassigned = await f.member('unassigned@example.com', 'MEMBER');
    // The Employee base role only reads voice and knowledge. The owner lets these employees build,
    // delete and publish voice resources (knowledge sources of the voice module ride on voice:create).
    // Which agents, voices and knowledge they may then touch is still decided by their department,
    // and that is what the tests below assert.
    for (const person of Object.values(people)) {
      for (const permission of BUILDER_PERMISSIONS) {
        await f.http.put(`${f.base}/permissions/users/${person.userId}/overrides`).set(f.as(f.owner.token)).send({ permission, effect: 'ALLOW' }).expect(200);
      }
    }
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await f?.close();
  });

  it('invites employees straight into a department, as Employee whether or not the owner names the role', async () => {
    const list = await f.http.get(`${f.base}/users?departmentId=${dept.Sales}`).set(f.as(f.owner.token)).expect(200);
    expect(list.body.items.map((u: { email: string; role: string }) => [u.email, u.role]).sort()).toEqual([['colleague@example.com', 'MEMBER'], ['sales@example.com', 'MEMBER']]);
    await f.http.post(`${f.base}/users/invite`).set(f.as(people.colleague!.token)).send({ email: 'x@example.com', role: 'MEMBER' }).expect(403);
  });

  it('opens on the departments the person works in', async () => {
    const mine = await f.http.get(v('/sectors')).set(f.as(people.sales!.token)).expect(200);
    expect(mine.body).toMatchObject({ everySector: false, defaultSectorId: dept.Sales, items: [{ id: dept.Sales, name: 'Sales', agents: 0, memberCount: 2 }] });
    expect(mine.body.items).toHaveLength(1);
    const all = await f.http.get(v('/sectors')).set(f.as(f.owner.token)).expect(200);
    expect(all.body.everySector).toBe(true);
    expect(all.body.items.map((d: { name: string }) => d.name)).toEqual(['Sales', 'Support']);
  });

  it('creates an agent, voice and knowledge source in the own department only', async () => {
    const sales = f.as(people.sales!.token);
    const agent = await f.http.post(v('/agents')).set(sales).send({ name: 'Sales Assistant', template: 'sales', personality: { preset: 'sales', instructions: 'Help people choose a plan.', greeting: 'Hello from sales!', traits: [] } }).expect(201);
    agentId = agent.body.id;
    expect(agent.body).toMatchObject({ departmentId: dept.Sales, canEdit: true, enabled: true, createdBy: { id: people.sales!.userId } });
    await f.http.post(v('/agents')).set(sales).send({ name: 'Elsewhere', departmentId: dept.Support }).expect(403).expect(code('SECTOR_FORBIDDEN'));
    await f.http.patch(v(`/agents/${agentId}`)).set(sales).send({ departmentId: dept.Support }).expect(403);
    await f.http.post(v('/agents')).set(f.as(people.unassigned!.token)).send({ name: 'Nowhere' }).expect(403).expect(code('SECTOR_REQUIRED'));

    const profile = await f.http.post(v('/profiles')).set(sales).send({ name: 'Sales voice', voiceId: 'el_rachel', language: 'en-US', settings: SETTINGS }).expect(201);
    profileId = profile.body.id;
    expect(profile.body).toMatchObject({ departmentId: dept.Sales, department: { name: 'Sales' }, canEdit: true });

    const base = await f.db.knowledgeBase.create({ data: { organizationId: f.orgId, name: 'Sales docs', departmentId: dept.Sales, ownerId: people.sales!.userId, visibility: 'PRIVATE' } });
    expect(base.id).toBeTruthy();
    const source = await f.http.post(v('/knowledge')).set(sales).send({ name: 'Product catalog', type: 'document', agentIds: [agentId] }).expect(201);
    sourceId = source.body.id;
    expect(source.body).toMatchObject({ departmentId: dept.Sales, agentIds: [agentId], canEdit: true });
  });

  it('hides them from other departments, in every list and by id', async () => {
    const support = f.as(people.support!.token);
    for (const path of ['/agents', '/profiles', '/knowledge']) {
      expect((await f.http.get(v(path)).set(support).expect(200)).body.total).toBe(0);
    }
    expect((await f.http.get(v('/agents/options')).set(support).expect(200)).body.items).toEqual([]);
    expect((await f.http.get(v('/agents/summary')).set(support).expect(200)).body.total).toBe(0);
    await f.http.get(v(`/agents/${agentId}`)).set(support).expect(404);
    await f.http.patch(v(`/agents/${agentId}`)).set(support).send({ name: 'Mine now' }).expect(404);
    await f.http.delete(v(`/agents/${agentId}`)).set(support).expect(404);
    await f.http.post(v(`/agents/${agentId}/respond`)).set(support).send({ message: 'Hi' }).expect(404);
    await f.http.post(v(`/agents/${agentId}/live`)).set(support).send({}).expect(404);
    await f.http.post(v(`/agents/${agentId}/live/${agentId}`)).set(support).send({ message: 'Hi' }).expect(404);
    await f.http.delete(v(`/agents/${agentId}/live/${agentId}`)).set(support).expect(404);
    await f.http.delete(v(`/profiles/${profileId}`)).set(support).expect(404);
    await f.http.patch(v(`/knowledge/${sourceId}`)).set(support).send({ name: 'Mine now' }).expect(404);
    // Nor can they be attached to an agent of the other department.
    await f.http.post(v('/agents')).set(support).send({ name: 'Helper', voiceProfileId: profileId }).expect(400);
    await f.http.post(v('/agents')).set(support).send({ name: 'Helper', knowledge: { ...KNOWLEDGE, sourceIds: [sourceId] } }).expect(400);
    await f.http.post(v('/knowledge')).set(support).send({ name: 'Guide', type: 'document', agentIds: [agentId] }).expect(400);
  });

  it('lets the department configure, test and publish without anyone approving', async () => {
    const colleague = f.as(people.colleague!.token);
    const edited = await f.http.patch(v(`/agents/${agentId}`)).set(colleague)
      .send({ voiceProfileId: profileId, knowledge: { ...KNOWLEDGE, sourceIds: [sourceId] } }).expect(200);
    expect(edited.body).toMatchObject({ voiceProfileId: profileId, knowledge: { sourceIds: [sourceId] } });
    const sales = f.as(people.sales!.token);
    await f.http.post(v(`/agents/${agentId}/test`)).set(sales).send({ kind: 'conversation' }).expect((r) => expect(r.status).toBeLessThan(300));
    // Publishing needs no approval, only a complete configuration.
    await f.http.post(v(`/agents/${agentId}/publish`)).set(sales).send({}).expect((r) => expect([400, 409, 422]).toContain(r.status));
    await f.http.patch(v(`/agents/${agentId}`)).set(sales).send({ deployment: { channels: ['website'], phoneNumber: null, websiteDomain: 'example.com' } }).expect(200);
    const ready = await f.http.get(v(`/agents/${agentId}/readiness`)).set(sales).expect(200);
    expect(ready.body.ready).toBe(true);
    const live = await f.http.post(v(`/agents/${agentId}/publish`)).set(sales).send({}).expect((r) => expect(r.status).toBeLessThan(300));
    expect(live.body.status).toBe('PUBLISHED');
  });

  it('shared agents can be used and copied, but changed only by their creator or an owner', async () => {
    const shared = await f.http.post(v('/agents')).set(f.as(f.owner.token)).send({ name: 'Front desk' }).expect(201);
    expect(shared.body.departmentId).toBeNull();
    const support = f.as(people.support!.token);
    expect((await f.http.get(v(`/agents/${shared.body.id}`)).set(support).expect(200)).body.canEdit).toBe(false);
    await f.http.patch(v(`/agents/${shared.body.id}`)).set(support).send({ name: 'Changed' }).expect(403).expect(code('SECTOR_FORBIDDEN'));
    const copy = await f.http.post(v(`/agents/${shared.body.id}/duplicate`)).set(support).expect(201);
    expect(copy.body).toMatchObject({ departmentId: dept.Support, canEdit: true });
  });

  it('keeps the owner in control: switch off, edit and delete anything', async () => {
    const owner = f.as(f.owner.token);
    await f.http.patch(v(`/agents/${agentId}/enabled`)).set(f.as(people.sales!.token)).send({ enabled: false }).expect(403);
    await f.http.patch(v(`/agents/${agentId}/enabled`)).set(owner).send({ enabled: false }).expect(200);
    const off = await f.http.get(v(`/agents/${agentId}`)).set(f.as(people.sales!.token)).expect(200);
    expect(off.body).toMatchObject({ enabled: false, status: 'PAUSED' });
    await f.http.post(v(`/agents/${agentId}/publish`)).set(f.as(people.sales!.token)).send({}).expect(403).expect(code('AGENT_DISABLED'));

    await f.http.patch(v(`/profiles/${profileId}/enabled`)).set(owner).send({ enabled: false }).expect(200);
    await f.http.post(v('/speech')).set(f.as(people.sales!.token)).send({ text: 'Hi', profileId }).expect(409).expect(code('VOICE_PROFILE_DISABLED'));
    await f.http.patch(v(`/agents/${agentId}`)).set(owner).send({ name: 'Sales Assistant 2' }).expect(200);
    await f.http.delete(v(`/knowledge/${sourceId}`)).set(owner).expect(200);
    await f.http.delete(v(`/agents/${agentId}`)).set(owner).expect(200);
  });

  it('records every step in the organization audit log', async () => {
    await f.flush();
    const log = f.db.tables.auditLog.filter((a) => a.organizationId === f.orgId);
    const of = (id: string) => log.filter((a) => a.entityId === id).map((a) => a.action);
    expect(of(agentId)).toEqual(expect.arrayContaining(['CREATE', 'UPDATE', 'DELETE']));
    expect(of(profileId)).toEqual(expect.arrayContaining(['CREATE', 'UPDATE']));
    expect(of(sourceId)).toEqual(expect.arrayContaining(['CREATE', 'DELETE']));
    const actors = new Set(log.filter((a) => a.entityId === agentId).map((a) => a.actorUserId));
    expect(actors).toEqual(new Set([people.sales!.userId, people.colleague!.userId, f.owner.userId]));
    expect(log.some((a) => a.entityId === agentId && a.newValue?.enabled === false)).toBe(true);
  });
});
