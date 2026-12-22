/** The read models' tables (lib/views/store.ts), made by lib/db/migrate.ts. */
export const readModelTables = (): string[] => [
  `CREATE TABLE IF NOT EXISTS read_models (
     member_id text NOT NULL, kind text NOT NULL, schema text NOT NULL,
     line bigint NOT NULL, n bigint NOT NULL, own text NOT NULL, for_ms bigint NOT NULL,
     build_ms int NOT NULL, built_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz,
     doc json NOT NULL,
     PRIMARY KEY (member_id, kind, schema))`,
  `CREATE INDEX IF NOT EXISTS read_models_schema ON read_models (schema, kind)`,
  `CREATE TABLE IF NOT EXISTS read_model_queue (
     member_id text NOT NULL, kind text NOT NULL, schema text NOT NULL,
     priority int NOT NULL DEFAULT 0, line bigint NOT NULL, n bigint NOT NULL,
     asks int NOT NULL DEFAULT 1, seen text, args json, asked_at timestamptz NOT NULL DEFAULT now(),
     not_before timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL DEFAULT 0,
     lease_by text, lease_until timestamptz,
     PRIMARY KEY (member_id, kind, schema))`,
  `CREATE INDEX IF NOT EXISTS read_model_queue_due ON read_model_queue (schema, priority DESC, asked_at)`,
];
