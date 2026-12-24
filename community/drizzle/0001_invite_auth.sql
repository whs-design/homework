CREATE TABLE auth_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','member')),
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX auth_one_admin ON auth_accounts(role) WHERE role='admin';
--> statement-breakpoint
CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES auth_accounts(id),
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX auth_sessions_expires ON auth_sessions(expires);
--> statement-breakpoint
CREATE TABLE auth_invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used_by TEXT REFERENCES auth_accounts(id),
  revoked INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE auth_limits (
  bucket TEXT NOT NULL,
  period INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY(bucket,period)
);
--> statement-breakpoint
CREATE INDEX auth_limits_period ON auth_limits(period);
