CREATE TABLE sessions (token text PRIMARY KEY, actor text NOT NULL CHECK(actor IN ('requester','executor')), credential text NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE login_attempts (actor text PRIMARY KEY, attempts integer NOT NULL, since timestamptz NOT NULL);
CREATE TABLE customers (id uuid PRIMARY KEY, name text NOT NULL);
CREATE TABLE source_entries (id text PRIMARY KEY, meta jsonb NOT NULL, active boolean NOT NULL DEFAULT true, customer_id uuid REFERENCES customers(id), aliases text[] NOT NULL DEFAULT '{}');
CREATE TABLE orders (id uuid PRIMARY KEY, number bigint GENERATED ALWAYS AS IDENTITY UNIQUE, body jsonb NOT NULL, status text NOT NULL DEFAULT 'NEW', completed uuid[] NOT NULL DEFAULT '{}', internal_note text NOT NULL DEFAULT '', version integer NOT NULL DEFAULT 1, created timestamptz NOT NULL DEFAULT now());
CREATE TABLE revisions (order_id uuid REFERENCES orders(id), version integer NOT NULL, body jsonb NOT NULL, changed timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(order_id,version));
