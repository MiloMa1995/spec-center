CREATE TRIGGER prd_insert BEFORE INSERT ON prds BEGIN
 SELECT CASE WHEN NEW.doc_type='baseline' AND (NEW.code_sha IS NULL OR NEW.status<>'online')
  THEN RAISE(ABORT,'BASELINE_SHA_REQUIRED') END;
 SELECT CASE WHEN NEW.doc_type='iteration' AND NEW.status<>'in_progress' THEN RAISE(ABORT,'INVALID_STATUS') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM prds WHERE id=NEW.id) THEN RAISE(ABORT,'IMMUTABLE_PRD') END;
 UPDATE prds SET status='superseded' WHERE project_code=NEW.project_code AND doc_type='baseline' AND status='online' AND NEW.doc_type='baseline';
END;
CREATE TRIGGER baseline_head AFTER INSERT ON prds WHEN NEW.doc_type='baseline' BEGIN
 INSERT INTO baseline_heads(project_code,prd_id) VALUES(NEW.project_code,NEW.id)
 ON CONFLICT(project_code) DO UPDATE SET prd_id=excluded.prd_id;
END;
CREATE TRIGGER head_delete BEFORE DELETE ON baseline_heads BEGIN SELECT RAISE(ABORT,'IMMUTABLE_BASELINE_HEAD'); END;
CREATE TRIGGER head_update BEFORE UPDATE ON baseline_heads BEGIN
 SELECT CASE WHEN NEW.project_code<>OLD.project_code OR NOT EXISTS(SELECT 1 FROM prds WHERE id=NEW.prd_id AND project_code=NEW.project_code AND doc_type='baseline' AND status='online') THEN RAISE(ABORT,'INVALID_BASELINE_HEAD') END;
END;
CREATE TRIGGER prd_identity BEFORE UPDATE OF id,project_code,doc_type,version,seq,created_at ON prds BEGIN SELECT RAISE(ABORT,'IMMUTABLE_PRD'); END;
CREATE TRIGGER prd_delete BEFORE DELETE ON prds BEGIN SELECT RAISE(ABORT,'IMMUTABLE_PRD'); END;
CREATE TRIGGER prd_sha BEFORE UPDATE OF code_sha ON prds BEGIN
 SELECT CASE WHEN OLD.code_sha IS NOT NULL OR NEW.code_sha IS NULL OR NOT EXISTS(
  SELECT 1 FROM legacy_sha_pending WHERE prd_id=OLD.id AND filled_at IS NOT NULL AND length(trim(proof_ref))>0 AND filled_sha=NEW.code_sha)
 THEN RAISE(ABORT,'IMMUTABLE_SHA') END;
END;
CREATE TRIGGER prd_transition BEFORE UPDATE OF status ON prds BEGIN
 SELECT CASE WHEN NOT ((OLD.doc_type='iteration' AND OLD.status='in_progress' AND NEW.status='launched')
  OR (OLD.doc_type='baseline' AND OLD.status='online' AND NEW.status='superseded')) THEN RAISE(ABORT,'INVALID_STATUS') END;
 SELECT CASE WHEN OLD.doc_type='iteration' AND NOT EXISTS(SELECT 1 FROM prd_revisions WHERE prd_id=OLD.id)
  THEN RAISE(ABORT,'NO_REVISION') END;
 SELECT CASE WHEN OLD.doc_type='iteration' AND EXISTS(SELECT 1 FROM annotations WHERE revision_id=
  (SELECT id FROM prd_revisions WHERE prd_id=OLD.id ORDER BY rev DESC LIMIT 1) AND status='open')
  AND NOT EXISTS(SELECT 1 FROM launch_waivers w WHERE w.prd_id=OLD.id AND w.revision_id=
   (SELECT id FROM prd_revisions WHERE prd_id=OLD.id ORDER BY rev DESC LIMIT 1) AND w.note_ids_json=
   (SELECT json_group_array(id) FROM (SELECT id FROM annotations WHERE revision_id=w.revision_id AND status='open' ORDER BY id)))
  THEN RAISE(ABORT,'OPEN_NOTES_ON_LAUNCH') END;
END;
CREATE TRIGGER prd_launched AFTER UPDATE OF status ON prds WHEN NEW.status='launched' BEGIN
 UPDATE prds SET launched_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id;
 UPDATE prd_revisions SET is_frozen=1 WHERE prd_id=NEW.id AND is_frozen=0;
END;
CREATE TRIGGER prd_superseded AFTER UPDATE OF status ON prds WHEN NEW.status='superseded' BEGIN
 UPDATE prd_revisions SET is_frozen=1 WHERE prd_id=NEW.id AND is_frozen=0;
END;
CREATE TRIGGER revision_insert BEFORE INSERT ON prd_revisions BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM prd_revisions WHERE id=NEW.id) THEN RAISE(ABORT,'IMMUTABLE_REVISION') END;
 SELECT CASE WHEN NEW.is_frozen<>0 OR NOT EXISTS(SELECT 1 FROM prds WHERE id=NEW.prd_id AND status IN ('online','in_progress'))
  THEN RAISE(ABORT,'FROZEN_REVISION') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM legacy_sha_pending WHERE prd_id=NEW.prd_id AND filled_at IS NULL)
  THEN RAISE(ABORT,'LEGACY_SHA_PENDING') END;
 SELECT CASE WHEN NEW.rev<>COALESCE((SELECT MAX(rev)+1 FROM prd_revisions WHERE prd_id=NEW.prd_id),1)
  THEN RAISE(ABORT,'REV_CONFLICT') END;
END;
CREATE TRIGGER revision_freeze AFTER INSERT ON prd_revisions BEGIN
 UPDATE prd_revisions SET is_frozen=1 WHERE prd_id=NEW.prd_id AND rev<NEW.rev AND is_frozen=0;
END;
CREATE TRIGGER revision_identity BEFORE UPDATE OF id,prd_id,rev,doc_path,source_sha256,schema_version,imported_at ON prd_revisions BEGIN SELECT RAISE(ABORT,'IMMUTABLE_REVISION'); END;
CREATE TRIGGER revision_delete BEFORE DELETE ON prd_revisions BEGIN SELECT RAISE(ABORT,'IMMUTABLE_REVISION'); END;
CREATE TRIGGER revision_counter BEFORE UPDATE OF next_num,is_frozen ON prd_revisions BEGIN
 SELECT CASE WHEN NEW.next_num<OLD.next_num OR NEW.is_frozen<OLD.is_frozen THEN RAISE(ABORT,'IMMUTABLE_REVISION') END;
END;
CREATE TRIGGER annotation_insert BEFORE INSERT ON annotations BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM annotations WHERE id=NEW.id) THEN RAISE(ABORT,'IMMUTABLE_ANNOTATION') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM prd_revisions r JOIN prds p ON p.id=r.prd_id WHERE r.id=NEW.revision_id AND r.is_frozen=0 AND p.status IN ('online','in_progress'))
  OR EXISTS(SELECT 1 FROM archive_exports WHERE revision_id=NEW.revision_id) THEN RAISE(ABORT,'FROZEN_REVISION') END;
END;
CREATE TRIGGER annotation_update BEFORE UPDATE ON annotations BEGIN
 SELECT CASE WHEN OLD.revision_id<>NEW.revision_id OR OLD.id<>NEW.id OR OLD.num<>NEW.num THEN RAISE(ABORT,'IMMUTABLE_ANNOTATION') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM prd_revisions r JOIN prds p ON p.id=r.prd_id WHERE r.id=OLD.revision_id AND r.is_frozen=0 AND p.status IN ('online','in_progress'))
  OR EXISTS(SELECT 1 FROM archive_exports WHERE revision_id=OLD.revision_id) THEN RAISE(ABORT,'FROZEN_REVISION') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM source_links WHERE annotation_id=OLD.id) AND NEW.status<>OLD.status THEN RAISE(ABORT,'SOURCE_NOT_LAUNCHED') END;
END;
CREATE TRIGGER annotation_delete BEFORE DELETE ON annotations BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM prd_revisions r JOIN prds p ON p.id=r.prd_id WHERE r.id=OLD.revision_id AND r.is_frozen=0 AND p.status IN ('online','in_progress'))
  OR EXISTS(SELECT 1 FROM archive_exports WHERE revision_id=OLD.revision_id) THEN RAISE(ABORT,'FROZEN_REVISION') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM source_links WHERE annotation_id=OLD.id) THEN RAISE(ABORT,'SOURCE_NOT_LAUNCHED') END;
END;
CREATE TRIGGER waiver_insert BEFORE INSERT ON launch_waivers BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM launch_waivers WHERE prd_id=NEW.prd_id) OR NOT EXISTS(
  SELECT 1 FROM prds p JOIN prd_revisions r ON r.prd_id=p.id WHERE p.id=NEW.prd_id AND p.doc_type='iteration'
  AND p.status='in_progress' AND r.id=NEW.revision_id AND r.rev=(SELECT MAX(rev) FROM prd_revisions WHERE prd_id=p.id))
  OR NEW.note_ids_json='[]' OR EXISTS(SELECT 1 FROM json_each(NEW.note_ids_json) WHERE type<>'integer')
  OR NEW.note_ids_json<>(SELECT json_group_array(id) FROM (SELECT id FROM annotations WHERE revision_id=NEW.revision_id AND status='open' ORDER BY id))
  THEN RAISE(ABORT,'INVALID_WAIVER') END;
END;
CREATE TRIGGER waiver_launch AFTER INSERT ON launch_waivers BEGIN UPDATE prds SET status='launched' WHERE id=NEW.prd_id; END;
CREATE TRIGGER waiver_update BEFORE UPDATE ON launch_waivers BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER waiver_delete BEFORE DELETE ON launch_waivers BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER source_insert BEFORE INSERT ON source_links BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM source_links WHERE annotation_id=NEW.annotation_id AND target_revision_id=NEW.target_revision_id)
  OR NOT EXISTS(SELECT 1 FROM annotations a JOIN prd_revisions s ON s.id=a.revision_id JOIN prds p ON p.id=s.prd_id
   JOIN prd_revisions t ON t.id=NEW.target_revision_id JOIN prds q ON q.id=t.prd_id
   WHERE a.id=NEW.annotation_id AND p.doc_type='baseline' AND p.project_code=q.project_code AND p.id<>q.id
   AND q.status IN ('online','in_progress') AND t.is_frozen=0
   AND (p.status='online' OR (p.status='superseded' AND q.doc_type='baseline' AND q.status='online')))
 THEN RAISE(ABORT,'INVALID_SOURCE') END;
END;
CREATE TRIGGER source_update BEFORE UPDATE ON source_links BEGIN SELECT RAISE(ABORT,'IMMUTABLE_SOURCE'); END;
CREATE TRIGGER source_delete BEFORE DELETE ON source_links BEGIN SELECT RAISE(ABORT,'IMMUTABLE_SOURCE'); END;
CREATE TRIGGER closure_insert BEFORE INSERT ON source_closures BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM source_closures WHERE annotation_id=NEW.annotation_id) OR NOT EXISTS(
  SELECT 1 FROM source_links l JOIN prd_revisions r ON r.id=l.target_revision_id JOIN prds p ON p.id=r.prd_id
  WHERE l.annotation_id=NEW.annotation_id AND r.id=NEW.target_revision_id AND p.doc_type='baseline' AND p.status='online'
  AND r.rev=(SELECT MAX(rev) FROM prd_revisions WHERE prd_id=p.id)) OR NOT EXISTS(
  SELECT 1 FROM source_links l JOIN prd_revisions r ON r.id=l.target_revision_id JOIN prds p ON p.id=r.prd_id
  WHERE l.annotation_id=NEW.annotation_id AND p.doc_type='iteration' AND p.status='launched') THEN RAISE(ABORT,'SOURCE_NOT_LAUNCHED') END;
END;
CREATE TRIGGER closure_update BEFORE UPDATE ON source_closures BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER closure_delete BEFORE DELETE ON source_closures BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER archive_insert BEFORE INSERT ON archive_exports BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM archive_exports WHERE id=NEW.id OR revision_id=NEW.revision_id)
 OR NOT EXISTS(SELECT 1 FROM prd_revisions WHERE id=NEW.revision_id AND is_frozen=0) THEN RAISE(ABORT,'FROZEN_REVISION') END;
END;
CREATE TRIGGER archive_freeze AFTER INSERT ON archive_exports BEGIN UPDATE prd_revisions SET is_frozen=1 WHERE id=NEW.revision_id; END;
CREATE TRIGGER archive_update BEFORE UPDATE ON archive_exports BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER archive_delete BEFORE DELETE ON archive_exports BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER legacy_insert BEFORE INSERT ON legacy_sha_pending BEGIN SELECT RAISE(ABORT,'MIGRATION_ONLY'); END;
CREATE TRIGGER legacy_delete BEFORE DELETE ON legacy_sha_pending BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER legacy_update BEFORE UPDATE ON legacy_sha_pending BEGIN
 SELECT CASE WHEN OLD.filled_at IS NOT NULL OR NEW.prd_id<>OLD.prd_id OR NEW.old_revision_id<>OLD.old_revision_id OR NEW.recorded_at<>OLD.recorded_at
 OR NEW.filled_at IS NULL OR NEW.proof_ref IS NULL OR length(trim(NEW.proof_ref))=0 OR NEW.filled_sha IS NULL
 OR length(NEW.filled_sha) NOT BETWEEN 7 AND 40 OR NEW.filled_sha GLOB '*[^0-9a-fA-F]*' THEN RAISE(ABORT,'IMMUTABLE_AUDIT') END;
END;
CREATE TRIGGER legacy_fill AFTER UPDATE ON legacy_sha_pending BEGIN UPDATE prds SET code_sha=NEW.filled_sha WHERE id=NEW.prd_id; END;
CREATE TRIGGER mapping_insert BEFORE INSERT ON migration_v3_rows BEGIN SELECT RAISE(ABORT,'MIGRATION_ONLY'); END;
CREATE TRIGGER mapping_update BEFORE UPDATE ON migration_v3_rows BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
CREATE TRIGGER mapping_delete BEFORE DELETE ON migration_v3_rows BEGIN SELECT RAISE(ABORT,'IMMUTABLE_AUDIT'); END;
