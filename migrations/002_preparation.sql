-- Delivery rows and historical order bodies are unchanged.
CREATE TABLE preparation_sources (
  id text PRIMARY KEY,
  archive text NOT NULL CHECK (archive IN ('protocol','fop','tov')),
  meta jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  aliases text[] NOT NULL DEFAULT '{}',
  customer_id uuid REFERENCES customers(id)
);
CREATE INDEX preparation_active ON preparation_sources(archive) WHERE active;
