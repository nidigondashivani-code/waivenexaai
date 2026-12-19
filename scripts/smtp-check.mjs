// Run with Node 24 from the repository root. Only --send-self submits mail.
import { smtpClient, smtpReason, smtpSettings } from "../backend/src/services/mail/smtp.ts";
import { loadMailEnv } from "./mail-env.mjs";
try {
  loadMailEnv();
  if (process.env.NODE_ENV === "production" || process.argv.slice(2).some(arg => arg !== "--send-self")) {
    throw Object.assign(new Error(), { code: "ECONFIG" });
  }
  const settings = smtpSettings(key => process.env[key]);
  const client = smtpClient(settings);
  await client.verify();
  console.log("SMTP connection and authentication verified.");
  if (process.argv.includes("--send-self")) {
    await client.submit(settings.from, "GAVOX AI SMTP diagnostic", "This is a requested mail configuration test.");
    console.log("SMTP accepted one message. Inbox delivery is unconfirmed.");
  }
} catch (error) {
  console.error("SMTP diagnostic failed:", smtpReason(error));
  process.exitCode = 1;
}
