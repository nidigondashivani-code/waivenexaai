import assert from "node:assert/strict";

// Runs only through local-api --check, against a disposable, freshly migrated database.
export async function checkLocal(app) {
  const { prisma, services } = app.container;
  const samples = {};
  for (let round = 0; round < 4; round++) {
    const org = await prisma.organization.create({ data: { name: "Benchmark", slug: "bench-" + round } });
    const department = await prisma.department.create({ data: { organizationId: org.id, name: "Sales" } });
    const user = await prisma.user.create({ data: { name: "Benchmark", email: "bench"+round+"@example.invalid", emailVerifiedAt: new Date() } });
    await prisma.membership.create({ data: { organizationId: org.id, departmentId: department.id, userId: user.id, role: "MEMBER" } });
    const owner = await prisma.user.create({ data: { name: "Owner", email: "owner"+round+"@example.invalid", emailVerifiedAt: new Date() } });
    await prisma.membership.create({ data: { organizationId: org.id, userId: owner.id, role: "OWNER" } });
    const auth = await services.authService.startSession(owner, {}, false);
    const permission = await fetch(app.url + "/api/v1/organizations/" + org.id + "/permissions/users/" + user.id + "/overrides", {
      method: "PUT",
      headers: { Authorization: "Bearer " + auth.body.accessToken, "Content-Type": "application/json" },
      body: JSON.stringify({ permission: "voice:create", effect: "ALLOW" }),
    });
    assert.equal(permission.status, 200);
    const session = await services.authService.startSession(user, {}, false);
    const base = app.url + "/api/v1/organizations/" + org.id + "/voice";
    async function measure(label, operation) {
      const start = performance.now();
      const result = await operation();
      if (round) (samples[label] ??= []).push(performance.now() - start);
      return result;
    }
    async function request(path, body) {
      const res = await fetch(base + path, {
        headers: { Authorization: "Bearer " + session.body.accessToken, "Content-Type": "application/json" },
        method: body ? "POST" : "GET", body: JSON.stringify(body),
      });
      const data = await res.json();
      assert.ok(res.ok, path + " " + res.status + " " + data.code + " " + data.message);
      return data;
    }
    await measure("dashboard", () => request("/dashboard"));
    await measure("sectors", () => request("/sectors"));
    for (let i = 0; i < 3; i++) {
      const agent = await measure("create", () => request("/agents", { name: "Benchmark "+i, departmentId: department.id, wizardStep: 2 }));
      assert.ok(agent.id);
      assert.equal(agent.departmentId, department.id);
      const detail = await measure("detail", () => request("/agents/"+agent.id));
      assert.deepEqual(agent, detail);
    }
    const page = await measure("list", () => request("/agents?page=1&pageSize=100&sort=status&order=asc"));
    assert.equal(page.total, 3);
    if (round === 3 && process.env.BENCH_BROWSER) {
      const { testBrowser } = await import("./perf-browser-local.mjs");
      const editId = page.items[1].id;
      if (process.env.CHECK_MODELS) {
        // Prepare a separate saved step-three draft for the model editor regression.
        const saved = await fetch(base + "/agents/" + editId, {
          method: "PATCH", headers: { Authorization: "Bearer " + session.body.accessToken, "Content-Type": "application/json" },
          body: JSON.stringify({ wizardStep: 3 }),
        });
        assert.equal(saved.status, 200);
      }
      await testBrowser(app, session, editId);
    }
    if (round === 3 && process.env.CHECK_MODELS) {
      const { checkModels } = await import("./check-voice-models.mjs");
      await checkModels({ prisma, services, org, owner, agent: page.items[0], request, base, session });
    }
    const options = await request("/agents/options?page=1&pageSize=2");
    assert.equal(options.items.length, 2);
    assert.ok(!("personality" in options.items[0]));
    assert.equal((await request("/agents/summary")).total, process.env.BENCH_BROWSER && round === 3 ? 4 : 3);
  }
  for (const [name, times] of Object.entries(samples)) {
    times.sort((a,b) => a-b);
    console.log(name, times.length, "median ms", times[Math.floor(times.length/2)].toFixed(1), "max", times.at(-1).toFixed(1));
  }
}
