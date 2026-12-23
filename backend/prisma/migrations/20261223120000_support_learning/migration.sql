CREATE TABLE support_articles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 question text NOT NULL, answer text NOT NULL, embedding vector(384) NOT NULL,
 author text NOT NULL, reviewer text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE support_events (
 id uuid PRIMARY KEY, topic text NOT NULL, question text NOT NULL,
 source text NOT NULL, unresolved boolean NOT NULL, elapsed_ms integer NOT NULL,
 helpful boolean, comment text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_events_created_idx ON support_events(created_at);
ALTER TABLE support_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_articles ENABLE ROW LEVEL SECURITY;
