// Single-user development only. No connection to the configured external database.
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

if (process.env.NODE_ENV === "production") throw Error("Embedded storage is for development only");
const check = process.argv.includes("--check");
const temporary = check || process.argv.includes("--temporary");
process.chdir(fileURLToPath(new URL("../backend/", import.meta.url)));
const dir = ".local-data";
// Sign-in, email and support settings only: a database URL or key in these files must never reach embedded mode.
if (!check) for (const file of [".env.local", ".env"]) {
  const values = parseEnv(await readFile(file, "utf8").catch(error => { if (error.code === "ENOENT") return ""; throw error; }));
  for (const [name, value] of Object.entries(values)) if (/^(GOOGLE|MICROSOFT|GITHUB|SMTP|OLLAMA|LLM)_/.test(name)) process.env[name] ??= value;
}
const secrets = () => Object.fromEntries(["JWT_ACCESS_SECRET", "TOKEN_HASH_SECRET", "DATA_ENCRYPTION_KEY"]
  .map(name => [name, randomBytes(32).toString("hex")]));
let keys = secrets();
if (!temporary) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    await writeFile(dir + "/keys.json", JSON.stringify(keys), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    keys = JSON.parse(await readFile(dir + "/keys.json", "utf8"));
  }
}

const db = await PGlite.create({ dataDir: temporary ? "memory://" : dir + "/postgres", extensions: { vector } });
const socket = new PGLiteSocketServer({ db, maxConnections: check ? 4 : 1, host: "127.0.0.1", port: 0 });
let app;
async function close() {
  await app?.close();
  await socket.stop();
  await db.close();
}
try {
  await db.exec("CREATE TABLE IF NOT EXISTS local_migrations (name text PRIMARY KEY, checksum text NOT NULL)");
  for (const name of (await readdir("./prisma/migrations")).sort()) {
    if (!/^\d+_/.test(name)) continue;
    const sql = (await readFile("./prisma/migrations/" + name + "/migration.sql", "utf8")).replaceAll("\r\n", "\n");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const { rows } = await db.query("SELECT checksum FROM local_migrations WHERE name=$1", [name]);
    if (rows.length) {
      if (rows[0].checksum !== checksum) throw Error("Changed migration: " + name);
      continue;
    }
    await db.transaction(async tx => {
      await tx.exec(sql);
      await tx.query("INSERT INTO local_migrations VALUES ($1,$2)", [name, checksum]);
    });
    console.log("Applied", name);
  }
  await socket.start();
  const url = "postgresql://postgres@" + socket.getServerConn() + "/postgres";
  Object.assign(process.env, keys, {
    NODE_ENV: "development", WAVENEXA_EMBEDDED: "1", DATABASE_URL: url, DIRECT_URL: url,
    DATABASE_SSL_CA: "", DATABASE_POOL_MAX: "1", ELEVENLABS_MOCK: "true", ELEVENLABS_API_KEY: "",
    REDIS_URL: "", COOKIE_SECURE: "false", FRONTEND_URL: "http://localhost:3000",
  });
  const { createContainer } = await import("../backend/dist/container/index.js");
  const { createApp } = await import("../backend/dist/app.js");
  const container = createContainer();
  await container.start();
  const server = createApp(container).listen(check ? 0 : Number(process.env.PORT || 4000), "localhost");
  app = {
    container,
    close: async () => {
      await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
      await container.stop();
    },
  };
  await once(server, "listening");
  app.url = "http://localhost:" + server.address().port;
  console.log("Embedded development API ready on", app.url);
  if (check) {
    const { checkLocal } = await import(process.argv.includes("--performance") ? "./check-dashboard-performance.mjs" : process.argv.includes("--support") ? "./check-support.mjs" : "./check-local.mjs");
    await checkLocal(app);
    await close();
  } else {
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => void close());
  }
} catch (error) {
  console.error(error.message);
  await close().catch(() => {});
  process.exitCode = 1;
}
