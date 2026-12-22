-- Update Free Trial plan agent limit from 1 to 5.
UPDATE "subscription_plans"
SET
  "maxAgents" = 5,
  "multipleAgentsEnabled" = true,
  "features" = array_replace(array_replace("features", '1 voice agent', '5 voice agents'), '1 AI Agent', '5 AI Agents'),
  "limitations" = array_remove("limitations", 'Multiple AI Agents'),
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'free';
