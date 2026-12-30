-- These rows are exposed only on a development server with VOICE_DEV_MODELS=true.
INSERT INTO "voice_models" ("id", "name") VALUES
  ('llama3.2:3b', 'Llama 3.2 3B'),
  ('qwen2.5:3b', 'Qwen 2.5 3B'),
  ('deepseek-r1:1.5b', 'DeepSeek R1 1.5B')
ON CONFLICT ("id") DO NOTHING;
