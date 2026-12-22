BEGIN;
SELECT pg_advisory_xact_lock(731092);
CREATE TABLE IF NOT EXISTS services (
 id int PRIMARY KEY, name text UNIQUE NOT NULL, last_pick int
);
CREATE TABLE IF NOT EXISTS providers (
 id int PRIMARY KEY, name text UNIQUE NOT NULL, active boolean NOT NULL DEFAULT true,
 quota int NOT NULL DEFAULT 10 CHECK(quota=10),
 used int NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND quota),
 period date NOT NULL DEFAULT date_trunc('month',now() AT TIME ZONE 'UTC')::date
);
CREATE TABLE IF NOT EXISTS offers (
 service int REFERENCES services, provider int REFERENCES providers,
 mandatory boolean NOT NULL, PRIMARY KEY(service,provider)
);
INSERT INTO services(id,name) SELECT i,'Service '||i FROM generate_series(1,3) i ON CONFLICT DO NOTHING;
INSERT INTO providers(id,name) SELECT i,'Provider '||i FROM generate_series(1,8) i ON CONFLICT DO NOTHING;
INSERT INTO offers SELECT s.id,p.id,
 (s.id=1 AND p.id=1) OR (s.id=2 AND p.id=5) OR (s.id=3 AND p.id IN (1,4))
 FROM services s CROSS JOIN providers p WHERE s.id=3 OR (s.id=1 AND p.id<=4) OR (s.id=2 AND p.id>=5)
 ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS leads (
 id serial PRIMARY KEY, customer text NOT NULL, mobile varchar(10) NOT NULL CHECK(mobile ~ '^[0-9]{10}$'),
 city text NOT NULL, service int NOT NULL REFERENCES services, description text NOT NULL,
 created timestamptz NOT NULL DEFAULT now(), reason text,
 UNIQUE(mobile,service)
);
CREATE TABLE IF NOT EXISTS assignments (
 lead int REFERENCES leads, provider int REFERENCES providers,
 received timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(lead,provider)
);
CREATE INDEX IF NOT EXISTS inbox ON assignments(provider,received DESC);
CREATE TABLE IF NOT EXISTS notifications (
 lead int, provider int, attempts int NOT NULL DEFAULT 0, error text, sent timestamptz,
 PRIMARY KEY(lead,provider), FOREIGN KEY(lead,provider) REFERENCES assignments
);
CREATE TABLE IF NOT EXISTS payments (
 id uuid PRIMARY KEY, provider int NOT NULL REFERENCES providers,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','failed')),
 created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payment_events (
 id uuid PRIMARY KEY, payment uuid NOT NULL REFERENCES payments, outcome text NOT NULL,
 applied boolean NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Preserve earlier installations and reconstruct usage hidden by legacy renewals.
DO $migration$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='providers'::regclass AND attname='credits' AND NOT attisdropped) THEN
   ALTER TABLE providers ADD COLUMN credits int NOT NULL DEFAULT 10 CHECK (credits BETWEEN 0 AND quota);
   UPDATE providers p SET
     credits=CASE WHEN period=date_trunc('month',now() AT TIME ZONE 'UTC')::date THEN quota-used ELSE quota END,
     used=least(quota,(SELECT count(*) FROM assignments a WHERE a.provider=p.id AND a.received >= (date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'))),
     period=date_trunc('month',now() AT TIME ZONE 'UTC')::date;
 END IF;
END $migration$;
CREATE INDEX IF NOT EXISTS pending_payments ON payments(provider,created DESC,id) WHERE status='pending';
COMMIT;
