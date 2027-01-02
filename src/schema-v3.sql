-- change reference: install tables before importing historical rows; protections are installed last.
CREATE TABLE prds(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 project_code TEXT NOT NULL REFERENCES projects,
 doc_type TEXT NOT NULL CHECK(doc_type IN ('baseline','iteration')),
 version TEXT NOT NULL CHECK(substr(version,1,1)='V' AND length(version)-length(replace(version,'.',''))=2
  AND substr(version,2) NOT GLOB '*[^0-9.]*' AND substr(version,2,1) GLOB '[0-9]'
  AND substr(version,-1) GLOB '[0-9]' AND instr(version,'..')=0),
 seq TEXT, status TEXT NOT NULL, code_sha TEXT,
 title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', launched_at TEXT, created_at TEXT NOT NULL,
 CHECK((doc_type='baseline' AND seq IS NULL AND status IN ('online','superseded')) OR
  (doc_type='iteration' AND seq IS NOT NULL AND length(seq)=3 AND seq NOT GLOB '*[^0-9]*'
   AND seq BETWEEN '001' AND '998' AND status IN ('in_progress','launched'))),
 CHECK(doc_type<>'baseline' OR
  (code_sha IS NOT NULL AND length(code_sha) BETWEEN 7 AND 40 AND code_sha NOT GLOB '*[^0-9a-fA-F]*') OR
  (project_code='EXAMPLE_C' AND version='V1.2.0' AND code_sha IS NULL)),
 UNIQUE(project_code,version,seq)
) STRICT;
CREATE UNIQUE INDEX baseline_version ON prds(project_code,version) WHERE doc_type='baseline';
CREATE UNIQUE INDEX one_online_baseline ON prds(project_code) WHERE doc_type='baseline' AND status='online';
CREATE UNIQUE INDEX baseline_head_key ON prds(project_code,id,status);
-- Deferred reference prevents committing an independently superseded baseline.
CREATE TABLE baseline_heads(
 project_code TEXT PRIMARY KEY REFERENCES projects, prd_id INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'online' CHECK(status='online'),
 FOREIGN KEY(project_code,prd_id,status) REFERENCES prds(project_code,id,status) DEFERRABLE INITIALLY DEFERRED
) STRICT;
CREATE TABLE prd_revisions(
 id INTEGER PRIMARY KEY AUTOINCREMENT, prd_id INTEGER NOT NULL REFERENCES prds,
 rev INTEGER NOT NULL CHECK(rev BETWEEN 1 AND 9007199254740991),
 is_frozen INTEGER NOT NULL DEFAULT 0 CHECK(is_frozen IN (0,1)),
 doc_path TEXT NOT NULL UNIQUE, source_sha256 TEXT NOT NULL, schema_version TEXT NOT NULL,
 next_num INTEGER NOT NULL DEFAULT 1 CHECK(next_num>0), imported_at TEXT NOT NULL,
 UNIQUE(prd_id,rev)
) STRICT;
CREATE TABLE annotations(
 id INTEGER PRIMARY KEY AUTOINCREMENT, revision_id INTEGER NOT NULL REFERENCES prd_revisions,
 num INTEGER NOT NULL, chapter TEXT NOT NULL, quote TEXT NOT NULL, comment TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('text','image')),
 anchor_json TEXT NOT NULL CHECK(json_valid(anchor_json)), owner_sub TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','archived')),
 resolution_note TEXT, created_at TEXT NOT NULL, resolved_at TEXT,
 UNIQUE(revision_id,num), CHECK((resolved_at IS NULL)=(resolution_note IS NULL)),
 CHECK(status='archived' OR (status='open')=(resolved_at IS NULL))
) STRICT;
CREATE INDEX ann_lookup ON annotations(revision_id,status,num);
CREATE TABLE archive_exports(
 id INTEGER PRIMARY KEY, revision_id INTEGER NOT NULL UNIQUE REFERENCES prd_revisions,
 json_path TEXT NOT NULL UNIQUE, md_path TEXT NOT NULL UNIQUE, json_sha256 TEXT NOT NULL,
 md_sha256 TEXT NOT NULL, sync_path TEXT NOT NULL, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE source_links(
 annotation_id INTEGER NOT NULL REFERENCES annotations,
 target_revision_id INTEGER NOT NULL REFERENCES prd_revisions,
 PRIMARY KEY(annotation_id,target_revision_id)
) STRICT;
CREATE INDEX source_target ON source_links(target_revision_id);
CREATE TABLE source_closures(
 annotation_id INTEGER PRIMARY KEY REFERENCES annotations,
 target_revision_id INTEGER NOT NULL REFERENCES prd_revisions,
 closed_at TEXT NOT NULL, actor TEXT NOT NULL CHECK(length(trim(actor))>0),
 FOREIGN KEY(annotation_id,target_revision_id) REFERENCES source_links(annotation_id,target_revision_id)
) STRICT;
CREATE TABLE launch_waivers(
 prd_id INTEGER PRIMARY KEY REFERENCES prds, revision_id INTEGER NOT NULL REFERENCES prd_revisions,
 actor TEXT NOT NULL CHECK(length(trim(actor))>0), at TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0),
 note_ids_json TEXT NOT NULL CHECK(json_valid(note_ids_json) AND json_type(note_ids_json)='array')
) STRICT;
CREATE TABLE legacy_sha_pending(
 prd_id INTEGER PRIMARY KEY REFERENCES prds, old_revision_id INTEGER NOT NULL REFERENCES prd_revisions,
 recorded_at TEXT NOT NULL, filled_at TEXT, proof_ref TEXT, filled_sha TEXT,
 CHECK((filled_at IS NULL)=(proof_ref IS NULL) AND (filled_at IS NULL)=(filled_sha IS NULL))
) STRICT;
CREATE TABLE migration_v3_rows(
 old_id INTEGER PRIMARY KEY REFERENCES prd_revisions, mapping_json TEXT NOT NULL CHECK(json_valid(mapping_json))
) STRICT;
