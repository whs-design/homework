import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';

export const now = () => new Date().toISOString();
export const sha = value => createHash('sha256').update(value).digest('hex');
export const uid = () => randomUUID();
export const kinds = new Set(['book','asset','resource','manual','coding','review','literature','finding','comparison','chapter','analysis','measurement','job','output','atlasNode','comparisonPlan','comparisonRun']);
export const types = ['封面','封底','书脊','环衬','扉页','版权页','目录','章首页','跨页','内页','插图','地图','文献','信息图','材料','装订','待分类'];
export const coverage = ['封面','封底','书脊','扉页','版权页','目录','章首页','跨页'];
export const ruleVersion = 'visual-1.0';
export const fields = {
  project: ['title','name','background','questions','object','scope','method','theory','outline','advisor','plan','target','pilotTarget'],
  book: ['title','code','author','publisher','year','edition','isbn','classCode','category','position','readers','designer','format','pages','binding','role','reason','source','progress','verification','level','pilotEnabled','fieldLog','pilotLog','study','caseTags'],
  asset: ['category','page','note','order','annotations','unit'],
  resource: ['title','url','provider','status','access','match','edition','completeness','note'],
  manual: ['name','variableType','valueType','unit','definition','criteria','rules','options','example','counterexample'],
  coding: ['value','basis','phase','unitLabel','analyst','origin'],
  finding: ['title','question','claim','counter','sufficiency','limits','status','evidence','chapter','counterEvidence','variables','books','interpretation','alternative','strategy','common','difference','partyEvidence','paragraph','caseTags'],
  atlasNode: ['title','layer','description','status','subject','conditions','links','evidence','mergedInto','mechanismKey'],
  comparisonPlan: ['title','books','part','phase','dimension','feature','filters','axis','panel'],
  comparison: ['title','books','assets','category','common','differences','context','counter','conclusion','pending','observations'],
  chapter: ['title','body','status','evidence','order'],
  literature: ['title','author','year','publication','reference','tags','note','doi'],
  output: ['title','body','format','evidence']
};

export function openStore(dir = resolve(process.env.SCHOLARSPACE_DATA_DIR || 'data'), seed = process.env.SCHOLARSPACE_NO_SEED !== '1') {
  mkdirSync(dir, {recursive:true, mode:0o700});
  const files = resolve(dir,'files');
  mkdirSync(files,{recursive:true,mode:0o700});
  const db = new DatabaseSync(resolve(dir,'research.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, data TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS records (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), kind TEXT NOT NULL,
      data TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS record_scope ON records(project,kind);
    CREATE TABLE IF NOT EXISTS revisions (
      id INTEGER PRIMARY KEY, record TEXT NOT NULL REFERENCES records(id), data TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), label TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    PRAGMA user_version = 1;
  `);
  const row = raw => raw && ({...JSON.parse(raw.data),id:raw.id,kind:raw.kind,project:raw.project,created:raw.created,updated:raw.updated});
  const transaction = work => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = work(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const activity = (project,label) => db.prepare('INSERT INTO events(project,label,created) VALUES(?,?,?)').run(project,label,now());
  const project = id => row(db.prepare('SELECT * FROM projects WHERE id=?').get(id));
  const projects = () => db.prepare('SELECT * FROM projects ORDER BY created').all().map(row);
  const list = (id,kind) => db.prepare('SELECT * FROM records WHERE project=?'+(kind?' AND kind=?':'')+' ORDER BY created,id').all(...(kind?[id,kind]:[id])).map(row);
  const find = (id,key,kind) => {
    const result = row(db.prepare('SELECT * FROM records WHERE project=? AND id=?').get(id,key));
    return result && (!kind || result.kind===kind) ? result : undefined;
  };
  const saveProject = (data,id=uid()) => {
    const previous = project(id);
    const when=now();
    db.prepare('INSERT INTO projects VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated').run(id,JSON.stringify(data),previous?.created||when,when);
    activity(id,previous?'更新论文项目':'创建论文项目');
    return project(id);
  };
  const put = (projectId,kind,data,id=uid(), options={}) => {
    const previous = find(projectId,id);
    const when = now();
    if(previous && ['manual','coding','review','chapter','finding','comparison','comparisonPlan','output','atlasNode'].includes(kind)){
      const {id: oldId,project: oldProject,kind: oldKind,created,updated,...snapshot}=previous;
      db.prepare('INSERT INTO revisions(record,data,created) VALUES(?,?,?)').run(oldId,JSON.stringify(snapshot),updated);
    }
    db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated').run(id,projectId,kind,JSON.stringify(data),previous?.created||when,when);
    if(options.label) activity(projectId,options.label);
    return find(projectId,id);
  };
  const revisions = id => db.prepare('SELECT id,data,created FROM revisions WHERE record=? ORDER BY id DESC').all(id).map(r=>({...r,data:JSON.parse(r.data)}));
  const file = key => resolve(files,key);
  const write = (buffer,ext) => {
    if(!/^[a-z0-9]{1,10}$/.test(ext)) throw new Error('不支持的文件格式');
    const key = sha(buffer)+'.'+ext;
    if(!existsSync(file(key))){
      const temp=file('.'+uid());
      writeFileSync(temp,buffer,{mode:0o600});
      renameSync(temp,file(key));
    }
    return key;
  };
  transaction(()=>{
    if(seed&&!db.prepare('SELECT 1 FROM projects LIMIT 1').get()){
      saveProject({name:'示例研究项目',title:'出版视觉设计研究',target:0,pilotTarget:0},'scholarspace');
    }
  });
  // An interrupted process has no live request to resume.
  for(const record of db.prepare("SELECT * FROM records WHERE kind='job' AND json_extract(data,'$.status')='运行中'").all().map(row)){
    const {id,project,kind,created,updated,...data}=record;
    put(project,'job',{...data,status:'中断',finished:now()},id);
  }
  return {db,dir,file,write,projects,project,list,find,put,saveProject,activity,revisions,transaction,
    events:id=>db.prepare('SELECT label,created FROM events WHERE project=? ORDER BY id DESC LIMIT 20').all(id)};
}
