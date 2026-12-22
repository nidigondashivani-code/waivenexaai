-- Make active voice-call credit metering idempotent: one usage row per call.
CREATE UNIQUE INDEX IF NOT EXISTS "voice_call_usages_callId_key"
  ON "voice_call_usages" ("callId");
