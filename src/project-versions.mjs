import fs from 'node:fs';
import path from 'node:path';
// Run at startup before accepting writes. The snapshot includes the WAL contents.
export function migrateProjectVersions(store){
 if(store.get("SELECT 1 FROM sqlite_schema WHERE name='project_versions'"))return;
 const backup=path.join(store.root,'before-project-versions.sqlite');
 if(fs.existsSync(backup))throw Error('PROJECT_VERSION_BACKUP_EXISTS');
 store.db.prepare('VACUUM INTO ?').run(backup);
 store.tx(()=>{
 store.db.exec("CREATE TABLE project_profiles(project_code TEXT PRIMARY KEY REFERENCES projects,subtitle TEXT NOT NULL) STRICT; CREATE TABLE project_versions(project_code TEXT NOT NULL REFERENCES projects,version TEXT NOT NULL,title TEXT NOT NULL,summary TEXT NOT NULL,PRIMARY KEY(project_code,version)) STRICT;");
 for(const [code,name,subtitle,version,title,summary] of [
 ['EXAMPLE_A','Example release','An example release summary.','V1.0.0','Example release','An example release summary.'],
 ['EXAMPLE_B','Example release','An example release summary.','V1.1.0','Example release','An example release summary.'],
 ['EXAMPLE_C','Example release','An example release summary.','V1.2.0','Example release','An example release summary.']]){
 store.run('INSERT INTO projects(project_code,name) VALUES(?,?) ON CONFLICT(project_code) DO UPDATE SET name=excluded.name',code,name);
 store.run('INSERT INTO project_profiles VALUES(?,?)',code,subtitle);
 store.run('INSERT INTO project_versions VALUES(?,?,?,?)',code,version,title,summary);
 }
 });
}
