CREATE TABLE IF NOT EXISTS fleetsync.dhsm_imports (
 id text PRIMARY KEY,
 file_hash text NOT NULL UNIQUE,
 filename text NOT NULL,
 report_date date NOT NULL,
 period_start date NOT NULL,
 period_end date NOT NULL,
 ticket_count integer NOT NULL CHECK(ticket_count > 0),
 metadata jsonb NOT NULL DEFAULT '{}',
 created_by bigint REFERENCES fleetsync.users(id) ON DELETE SET NULL,
 imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS fleetsync.dhsm_tickets (
 import_id text NOT NULL REFERENCES fleetsync.dhsm_imports(id) ON DELETE CASCADE,
 ticket_id text NOT NULL,
 data jsonb NOT NULL,
 PRIMARY KEY(import_id,ticket_id)
);
CREATE INDEX IF NOT EXISTS dhsm_tickets_identity ON fleetsync.dhsm_tickets(ticket_id,import_id);
CREATE INDEX IF NOT EXISTS dhsm_imports_latest ON fleetsync.dhsm_imports(report_date DESC,imported_at DESC);
REVOKE ALL ON fleetsync.dhsm_imports, fleetsync.dhsm_tickets FROM PUBLIC;
