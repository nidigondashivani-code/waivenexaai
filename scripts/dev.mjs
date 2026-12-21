import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const vite = join(dirname(require.resolve("vite/package.json")), "bin", "vite.js");
// The API connects to the Supabase database set in backend/.env (DATABASE_URL).
const api = spawn(process.execPath, ["dist/server.js"], {
  cwd: fileURLToPath(new URL("../backend/", import.meta.url)),
  stdio: "inherit",
  // Plain http on localhost: the browser would drop a Secure session cookie.
  env: { NODE_ENV: "development", COOKIE_SECURE: "false", ...process.env },
});
const web = spawn(process.execPath, [vite], {
  cwd: fileURLToPath(new URL("../frontend/", import.meta.url)),
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_AUTH_PROVIDER: "api",
    VITE_DATA_SOURCE: "api",
    VITE_API_URL: "/api/v1",
    API_PROXY_TARGET: "http://localhost:" + (process.env.PORT || 4000),
  },
});
for (const child of [api, web]) {
  child.on("exit", (code) => {
    if (code) process.exitCode = code;
    for (const other of [api, web]) if (other !== child && !other.killed) other.kill();
  });
}
