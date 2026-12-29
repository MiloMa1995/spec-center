CREATE TABLE projects(project_code TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE prd_docs(
id INTEGER PRIMARY KEY AUTOINCREMENT, project_code TEXT NOT NULL REFERENCES projects,
version TEXT NOT NULL, title TEXT NOT NULL, imported_at TEXT NOT NULL,
status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','launched')),
is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0,1)),
doc_path TEXT NOT NULL UNIQUE, source_sha256 TEXT NOT NULL,
next_num INTEGER NOT NULL DEFAULT 1,
spec_key TEXT NOT NULL, rev INTEGER NOT NULL CHECK(rev BETWEEN 1 AND 9007199254740991),
full_code TEXT NOT NULL, schema_version TEXT NOT NULL DEFAULT 'v1.0',
CHECK(full_code=spec_key||'@R'||rev),
CHECK(spec_key=project_code||'-'||version||'-'||substr(spec_key,-3)
 AND substr(spec_key,-3) GLOB '[0-9][0-9][0-9]' AND substr(spec_key,-3)<>'000')) STRICT;
CREATE UNIQUE INDEX ux_full_code ON prd_docs(full_code);
CREATE UNIQUE INDEX ux_key_rev ON prd_docs(spec_key,rev);
CREATE TRIGGER immutable_doc BEFORE UPDATE OF id,project_code,version,title,imported_at,doc_path,source_sha256,spec_key,rev,full_code,schema_version ON prd_docs BEGIN SELECT RAISE(ABORT,'IMMUTABLE_REVISION'); END;
CREATE TRIGGER immutable_delete BEFORE DELETE ON prd_docs BEGIN SELECT RAISE(ABORT,'IMMUTABLE_REVISION'); END;
CREATE TABLE annotations(
id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL REFERENCES prd_docs,
num INTEGER NOT NULL, chapter TEXT NOT NULL, quote TEXT NOT NULL, comment TEXT NOT NULL,
kind TEXT NOT NULL CHECK(kind IN ('text','image')),
anchor_json TEXT NOT NULL CHECK(json_valid(anchor_json)), owner_sub TEXT NOT NULL,
status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','archived')),
resolution_note TEXT, created_at TEXT NOT NULL, resolved_at TEXT,
UNIQUE(doc_id,num), CHECK((resolved_at IS NULL)=(resolution_note IS NULL)),
CHECK(status='archived' OR (status='open')=(resolved_at IS NULL))) STRICT;
CREATE INDEX ann_lookup ON annotations(doc_id,status,num);
CREATE TABLE archive_exports(
id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL UNIQUE REFERENCES prd_docs,
json_path TEXT NOT NULL UNIQUE, md_path TEXT NOT NULL UNIQUE,
json_sha256 TEXT NOT NULL, md_sha256 TEXT NOT NULL,
sync_path TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;
CREATE TABLE preferences(owner_sub TEXT PRIMARY KEY, collapsed INTEGER NOT NULL CHECK(collapsed IN (0,1))) STRICT;
PRAGMA user_version=2;