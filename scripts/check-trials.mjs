import assert from "node:assert/strict";

// Run only from local-api.mjs --check, with an ephemeral database and no external delivery.
export async function checkTrials({ container, url }) {
  const { prisma: db, services: s } = container;
  const makeUser = (name, platformRole = "USER") => db.user.create({ data: {
    name, email: name + "@example.test", emailVerifiedAt: new Date(), platformRole,
  } });
  const session = async user => (await s.authService.startSession(user, {}, false)).body.accessToken;
  await s.trialWorker.stop();
  const codes = new Map();
  const sent = [];
  container.mail.sendVerificationOtp = async ({ to, code }) => { codes.set(to, code); };
  container.mail.send = async msg => { sent.push(msg); };
  for (const provider of ["email", "google", "microsoft"]) {
    const email = provider + "@example.test";
    const input = { name: "Trial signup", email, password: "Sample-Account-45!" };
    let signed;
    if (provider === "email") await s.authService.register(input);
    else signed = await s.oAuthService.login({
      name: "Trial signup", email, provider, providerAccountId: provider + "-test", emailVerified: provider === "google",
    }, {});
    if (provider !== "google") signed = await s.authService.verifyEmail(email, codes.get(email), {});
    const userId = signed.body.user.id;
    const fresh = await s.organizationsService.create(userId, { name: "Trial " + provider });
    const where = { organizationId: fresh.id };
    const initial = await db.subscription.findUniqueOrThrow({ where });
    await s.authService.logout(signed.body.session.id);
    if (provider === "email") await s.authService.login(input, {});
    else await session(await db.user.findUniqueOrThrow({ where: { id: userId } }));
    assert.equal((await db.subscription.findUniqueOrThrow({ where })).trialEndsAt.getTime(), initial.trialEndsAt.getTime());
    assert.equal(await db.subscription.count({ where }), 1);
  }
  const owner = await makeUser("TrialOwner");
  const org = await s.organizationsService.create(owner.id, { name: "Trial smoke" });
  const organizationId = org.id;
  const where = { organizationId };
  const read = () => db.subscription.findUniqueOrThrow({ where });
  const sub = await read();
  assert.equal(sub.trialEndsAt - sub.trialStartedAt, 48 * 3600000);
  assert.equal(sub.status, "TRIAL_ACTIVE");
  assert.equal(sub.trialUsed, true);
  const path = "/organizations/" + organizationId;
  const call = async (token, endpoint, body, expected = 200) => {
    const res = await fetch(url + "/api/v1" + endpoint, {
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      ...(body && { method: "POST", body: JSON.stringify(body) }),
    });
    const data = await res.json();
    assert.equal(res.status, expected, endpoint + " " + JSON.stringify(data).slice(0, 220));
    return data;
  };
  const token = await session(owner);
  const admin = await session(await makeUser("Operator", "SUPER_ADMIN"));
  const pricing = "/platform/trials/pricing";
  const initial = await call(token, "/public/pricing");
  assert.equal(initial.settings.base, "INR");
  const regional = {...initial.settings, version:initial.version, prices:{"JPY.growth.monthly":1234}};
  await call(token, pricing, regional, 403);
  await call(admin, pricing, {...regional, base:"XYZ"}, 400);
  await call(admin, pricing, regional);
  await call(admin, pricing, regional, 409);
  assert.deepEqual((await call(token, "/public/pricing")).settings.prices, regional.prices);
  assert.equal(await container.prisma.auditLog.count({where:{entityType:"displayPricing"}}), 1);
  const edit = "/platform/trials/" + sub.id;
  // Restart the actual application container over the same ephemeral PostgreSQL socket.
  const { createContainer } = await import("../backend/dist/container/index.js");
  await container.stop();
  await new Promise(resolve => setTimeout(resolve, 150));
  const restarted = createContainer({ config: container.config, mail: container.mail });
  await restarted.start();
  try {
    await restarted.services.trialWorker.stop();
    const saved = await restarted.services.billingService.ensureSubscription(organizationId);
    assert.equal(saved.trialStartedAt.getTime(), sub.trialStartedAt.getTime());
    assert.equal(saved.trialEndsAt.getTime(), sub.trialEndsAt.getTime());
  } finally {
    await restarted.stop();
    await container.start();
    await s.trialWorker.stop();
  }
  await s.trialWorker.run();
  await s.trialWorker.run();
  assert.equal(sent.filter(msg => msg.to === owner.email && msg.subject.includes("free trial is active")).length, 1);
  for (const hours of [23, 1]) {
    await db.subscription.update({ where, data: { trialEndsAt: new Date(Date.now() + hours * 3600000) } });
    await s.trialWorker.run();
  }
  assert.equal(sent.filter(msg => msg.to === owner.email && msg.subject.includes("hours or less")).length, 2);
  const caller = { organizationId, userId: owner.id };
  const agent = await s.agentDraftsService.save(caller, { name: "Trial agent" });
  for (let i = 2; i <= 5; i++) await s.agentDraftsService.save(caller, { name: "Agent " + i });
  await s.agentDraftsService.save(caller, { name: "Updated agent" }, agent.id);
  await assert.rejects(s.agentDraftsService.save(caller, { name: "Sixth" }), err => err.getStatus() === 403);
  await s.voiceCallsService.outbound(organizationId, { agentId: agent.id, customerName: "Test caller", to: "+12025550123" });
  for (let i = 0; i < 4; i++) await s.voiceCallsService.inbound(organizationId, {});
  await assert.rejects(s.voiceCallsService.inbound(organizationId, {}), err => err.getStatus() === 403);
  assert.equal((await read()).trialCalls, 5);
  assert.equal((await read()).trialAgents, 5);
  await assert.rejects(s.billingService.changePlan(organizationId, { planId: "growth", billingCycle: "MONTHLY" }, owner.email));
  assert.equal((await read()).status, "TRIAL_ACTIVE");
  await call(token, edit, { action: "extend", hours: 10 }, 403);
  const members = [token];
  for (const role of ["MEMBER", "MANAGER"]) {
    const user = await makeUser(role);
    await db.membership.create({ data: { organizationId, userId: user.id, role } });
    members.push(await session(user));
  }
  for (const key of members) {
    const info = await call(key, path + "/trial");
    assert.equal(info.subscription.end, (await read()).trialEndsAt.toISOString());
  }
  await call(token, path + "/trial/request", { plan: "growth" });
  assert.equal((await read()).status, "TRIAL_ACTIVE");
  await call(admin, edit, { action: "limit", operations: 2 });
  await call(members[1], path + "/voice/clones", {}, 403);
  assert.equal((await read()).trialUsage, 0);
  const attempts = await Promise.allSettled(Array.from({ length: 8 }, () => s.subscriptionGuard.operation(organizationId, true)));
  assert.equal(attempts.filter(x => x.status === "fulfilled").length, 2);
  assert.equal((await read()).trialUsage, 2);
  await db.subscription.update({ where, data: { trialEndsAt: new Date(Date.now() - 1) } });
  for (const key of members) {
    await call(key, path + "/dashboard/overview", null, 403);
    assert.equal((await call(key, path + "/trial")).subscription.status, "TRIAL_EXPIRED");
  }
  await assert.rejects(s.subscriptionGuard.operation(organizationId, true));
  assert.equal((await s.billingService.ensureSubscription(organizationId)).status, "TRIAL_EXPIRED");
  await s.trialWorker.run();
  assert.equal((await read()).status, "TRIAL_EXPIRED");
  assert.equal(sent.filter(msg => msg.to === owner.email && msg.subject.includes("trial has ended")).length, 1);
  await call(admin, edit, { action: "extend", hours: 3 });
  assert.equal((await read()).trialUsage, 2);
  await call(admin, edit, { action: "activate", plan: "growth", confirmed: true });
  await s.subscriptionGuard.operation(organizationId, true);
  await s.trialWorker.run();
  assert.equal(sent.filter(msg => msg.to === owner.email && msg.subject.includes("subscription is active")).length, 1);
  await call(admin, edit, { action: "suspend" });
  await assert.rejects(s.subscriptionGuard.operation(organizationId));
  assert.equal(await db.subscription.count({ where }), 1);
  console.log("Trial lifecycle checks passed");
}
