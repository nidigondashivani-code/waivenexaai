import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export function loadMailEnv() {
  const keys = ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"];
  for (const file of [".env.local", ".env"]) {
    try {
      const values = parseEnv(readFileSync(new URL("../backend/" + file, import.meta.url), "utf8"));
      for (const key of keys) {
        if (values[key] !== undefined) process.env[key] ??= values[key];
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}
