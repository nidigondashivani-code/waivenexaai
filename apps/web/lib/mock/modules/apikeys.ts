import type { ApiKey } from "@/foundation/apikeys/types";
import { table, type MockDb } from "../core/tables";
import type { MockModule } from "../router";

export type ApiKeyRow = ApiKey & { organizationId: string };

/** Stored API keys. Empty until this module's routes and seed are built. */
export const keys = (db: MockDb) => table<ApiKeyRow>(db, "apiKeys");

/** Active but unused for `days` (or never used and older than that). Same rule as the API's security score. */
export const isStaleKey = (k: ApiKeyRow, days: number) =>
  k.status === "ACTIVE" && Date.parse(k.lastUsedAt ?? k.createdAt) < Date.now() - days * 86_400_000;

export const mockModule: MockModule = {
  name: "apikeys",
  routes: () => {},
};
