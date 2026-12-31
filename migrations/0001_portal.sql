-- Fresh, independent D1 database. No Firebase data or credentials are imported.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY CHECK(id IN ('u-desenvolvedor','u-gerente','u-lider','u-colaborador')),
  email TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  updated_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions(account_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE login_limits (
  key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX login_limits_expiry ON login_limits(reset_at);
CREATE TABLE portal_sections (
  section TEXT NOT NULL CHECK(section IN ('birthdays','vacations','menus','users','note')),
  owner_uid TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  PRIMARY KEY(section,owner_uid),
  CHECK((section='note' AND owner_uid<>'') OR (section<>'note' AND owner_uid='')),
  CHECK(section<>'note' OR length(content)<=30000),
  CHECK(length(content)<=700000)
);
INSERT INTO portal_sections(section,owner_uid,content,revision) VALUES
 ('birthdays','','[]',0),('vacations','','[]',0),('menus','','[]',0),('users','','[]',0);
