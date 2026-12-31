import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// These tests cover the real HTTP transport (DATA_SOURCE=api), not the mock API.
vi.mock("@/config/runtime", () => ({ AUTH_PROVIDER: "api", DATA_SOURCE: "api", isMockAuth: false, isMockData: false, API_URL: "http://localhost:4000/api/v1" }));

const authBody = (token: string) => ({
  accessToken: token,
  tokenType: "Bearer",
  expiresIn: 900,
  user: { id: "u1", email: "a@b.co", name: "A", avatarUrl: null, emailVerified: true, hasPassword: true, createdAt: "" },
  session: { id: "s1", expiresAt: "", rememberMe: true },
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("api client", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.resetModules();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("drops late responses from a previous session", async () => {
    const { request, tokenStore } = await import("@/services/api/client");
    tokenStore.set("first");
    fetchMock.mockResolvedValueOnce(json(200, { private: true }));
    const pending = request("/dashboard");
    tokenStore.set("second");
    await expect(pending).rejects.toMatchObject({name:"AbortError"});
  });

  it("reports only safe diagnostic metadata once", async () => {
    const { ApiError } = await import("@/services/api/client");
    const { reportFailure } = await import("@/services/api/recovery");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const error = new ApiError(503, { message: "private content", requestId: "req-42", code: "LIVE_CONNECTION" });
      reportFailure(error, "query");
      reportFailure(error, "render");
      expect(log).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith("[GAVOX]", {status:503,source:"query",code:"LIVE_CONNECTION",requestId:"req-42"});
    } finally { log.mockRestore(); }
  });

  it("retries only transient reads with bounded exponential backoff", async () => {
    const { request } = await import("@/services/api/client");
    const { retryRead, retryDelay } = await import("@/services/api/recovery");
    fetchMock.mockResolvedValueOnce(new Response("unavailable", { status: 503, headers: { "x-request-id": "req-123" } }));
    const failure = await request("/dashboard").catch(e => e);
    expect(failure).toMatchObject({requestId:"req-123"});
    expect([0,1,2,3].map(i => retryRead(i, failure))).toEqual([true,true,true,false]);
    expect([0,1,2].map(retryDelay)).toEqual([1000,2000,4000]);
    for (const status of [402,403,404,429]) {
      fetchMock.mockResolvedValueOnce(json(status, {}));
      expect(retryRead(0, await request("/dashboard").catch(e => e))).toBe(false);
    }
    fetchMock.mockResolvedValueOnce(json(503, { code: "LLM_PROVIDER_BILLING" }));
    expect(retryRead(0, await request("/agent").catch(e => e))).toBe(false);
  });

  it("retains the existing session during a temporary renewal outage", async () => {
    const { request, tokenStore } = await import("@/services/api/client");
    const change = vi.fn();
    tokenStore.subscribe(change);
    tokenStore.set("old");
    fetchMock.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(503, {}));
    await expect(request("/dashboard")).rejects.toMatchObject({status:503});
    expect(change).not.toHaveBeenCalled();
    expect(tokenStore.get()).toBe("old");
  });

  it("renews once without replaying a rejected write", async () => {
    const { request, tokenStore } = await import("@/services/api/client");
    const { retryRead } = await import("@/services/api/recovery");
    tokenStore.set("expired");
    fetchMock.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(200, authBody("renewed")));
    const failure = await request("/agents", { method: "POST" }).catch(e => e);
    expect(retryRead(0, failure)).toBe(false);
    expect(tokenStore.get()).toBe("renewed");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("normalises error bodies into ApiError", async () => {
    const { request, ApiError } = await import("@/services/api/client");
    fetchMock.mockResolvedValueOnce(json(409, { statusCode: 409, error: "Conflict", message: "Email taken", requestId: "r1", code: "EMAIL_TAKEN" }));
    const err = await request<never>("/auth/register", { method: "POST", body: {}, auth: false }).catch((e: unknown) => e as InstanceType<typeof import("@/services/api/client").ApiError>);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: "EMAIL_TAKEN", message: "Email taken", requestId: "r1" });
  });

  it("joins validation message arrays", async () => {
    const { request } = await import("@/services/api/client");
    fetchMock.mockResolvedValueOnce(json(400, { statusCode: 400, error: "Bad Request", message: ["a is bad", "b is bad"], requestId: null }));
    const err = await request<never>("/x", { auth: false }).catch((e: unknown) => e as InstanceType<typeof import("@/services/api/client").ApiError>);
    expect(err.messages).toEqual(["a is bad", "b is bad"]);
  });

  it("maps network failures to status 0", async () => {
    const { request } = await import("@/services/api/client");
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = await request<never>("/x", { auth: false }).catch((e: unknown) => e as InstanceType<typeof import("@/services/api/client").ApiError>);
    expect(err.status).toBe(0);
    expect(err.message).toMatch(/reach the server/);
  });

  it("sends the bearer token and credentials", async () => {
    const { request, tokenStore } = await import("@/services/api/client");
    tokenStore.set("tok-1");
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));
    await request("/auth/me");
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.headers.Authorization).toBe("Bearer tok-1");
    expect(init.credentials).toBe("include");
  });

  it("refreshes once on 401 and retries with the new token", async () => {
    const { request, tokenStore } = await import("@/services/api/client");
    tokenStore.set("expired");
    fetchMock
      .mockResolvedValueOnce(json(401, { statusCode: 401, message: "expired" }))
      .mockResolvedValueOnce(json(200, authBody("fresh")))
      .mockResolvedValueOnce(json(200, { user: "ok" }));
    await expect(request("/auth/me")).resolves.toEqual({ user: "ok" });
    expect(fetchMock.mock.calls[1]![0]).toMatch(/\/auth\/refresh$/);
    expect(fetchMock.mock.calls[2]![1].headers.Authorization).toBe("Bearer fresh");
  });

  it("retries delayed 401 responses with the token already refreshed", async () => {
    const { request, tokenStore, refreshSession } = await import("@/services/api/client");
    tokenStore.set("old");
    let respond!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>(resolve => { respond = resolve; }))
      .mockResolvedValueOnce(json(200, authBody("new")))
      .mockResolvedValueOnce(json(200, { ok: true }));
    const pending = request("/auth/me");
    await refreshSession();
    respond(json(401, {}));
    await expect(pending).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2]![1].headers.Authorization).toBe("Bearer new");
  });

  it("does not restore a stale session after sign-out", async () => {
    const { refreshSession, tokenStore } = await import("@/services/api/client");
    let respond!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>(resolve => { respond = resolve; }));
    const pending = refreshSession();
    tokenStore.set(null);
    respond(json(200, authBody("old")));
    await expect(pending).resolves.toBeNull();
    expect(tokenStore.get()).toBeNull();
  });

  it("shares one refresh between concurrent callers (rotation-safe)", async () => {
    const { refreshSession } = await import("@/services/api/client");
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    const a = refreshSession();
    const b = refreshSession();
    resolve(json(200, authBody("shared")));
    const [ra, rb] = await Promise.all([a, b]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(ra?.accessToken).toBe("shared");
    expect(rb).toBe(ra);
  });

  it("clears the token and notifies subscribers when refresh fails", async () => {
    const { refreshSession, tokenStore } = await import("@/services/api/client");
    tokenStore.set("old");
    const seen: unknown[] = [];
    tokenStore.subscribe((a) => seen.push(a));
    fetchMock.mockResolvedValueOnce(json(401, { statusCode: 401, code: "REFRESH_TOKEN_REUSED" }));
    await expect(refreshSession()).resolves.toBeNull();
    expect(tokenStore.get()).toBeNull();
    expect(seen).toEqual([null]);
  });
});
