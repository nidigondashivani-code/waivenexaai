/**
 * Entry point of the mock API. src/services/api/client.ts calls `mockRequest` / `mockDownload` instead of
 * `fetch` when DATA_SOURCE=mock, so every screen, hook and React Query key works unchanged.
 */
import { ApiError } from "@/services/api/client";
import { getDb, persist } from "./db";
import { MockHttpError, type MockFile } from "./http";
import { Router, type Method } from "./router";
import { mockModules } from "./modules";

const router = new Router();
for (const m of mockModules) m.routes(router);

/** A little latency so loading states and optimistic UI behave like production, without slowing every screen. */
const latency = () => (import.meta.env.MODE === "test" ? Promise.resolve() : new Promise((r) => setTimeout(r, 30 + Math.random() * 60)));

const isFile = (v: unknown): v is MockFile => !!v && typeof v === "object" && (v as MockFile).__file === true;

async function run(method: Method, path: string, body: unknown): Promise<unknown> {
  await latency();
  const db = getDb();
  try {
    const result = await router.handle(db, method, path, body);
    if (method !== "GET") persist();
    // Hand out copies: callers (React Query caches) must never share objects with the database.
    return result === undefined ? undefined : isFile(result) ? result : structuredClone(result);
  } catch (err) {
    if (err instanceof MockHttpError) {
      throw new ApiError(err.status, {
        statusCode: err.status,
        error: err.code,
        code: err.code,
        message: err.message,
        requestId: null,
        details: err.details,
      });
    }
    console.error("[mock api]", method, path, err);
    throw new ApiError(500, { statusCode: 500, error: "INTERNAL", message: "Something went wrong in the mock API.", requestId: null });
  }
}

export async function mockRequest<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const result = await run(method, path, body);
  if (isFile(result)) throw new ApiError(500, null);
  return result as T;
}

/** A route's response as a Blob (inline file previews). */
export async function mockBlob(path: string): Promise<Blob> {
  const result = await run("GET", path, undefined);
  const f: MockFile = isFile(result) ? result : { __file: true, name: "file", type: "application/json", content: JSON.stringify(result) };
  return new Blob([f.content], { type: f.type });
}

export async function mockDownload(path: string, fallbackName: string): Promise<void> {
  const result = await run("GET", path, undefined);
  const f: MockFile = isFile(result) ? result : { __file: true, name: fallbackName, type: "application/json", content: JSON.stringify(result, null, 2) };
  const url = URL.createObjectURL(new Blob([f.content], { type: f.type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: f.name || fallbackName });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { resetMockDb } from "./db";
