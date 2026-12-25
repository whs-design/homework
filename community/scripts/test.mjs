import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const [source, auth, html, workspace, accounts, observations] = await Promise.all(
  ['worker/index.js','worker/auth.js','worker/index.html','drizzle/0000_workspace.sql','drizzle/0001_invite_auth.sql',
    'drizzle/0002_book_observations.sql'].map(read)
);
const preview = { path:'/covers/B01.jpg', isbn:'9787548078685', year:'2021',
  source:'https://example.com/b01', provider:'Example Press', kind:'正封' };
const fixture = 'const assets = ' + JSON.stringify({
  '/':{type:'text/html',body:html},
  [preview.path]:{type:'image/jpeg',binary:true,body:'/9j/'}
}) + ';\nconst bookCovers = ' + JSON.stringify({ B01:preview }) + ';\nconst dimensionIds = new Set(["layout"]);\n' + auth + '\n' + source;
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(fixture).toString('base64'));

function databaseFixture() {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys=ON;');
  database.exec(workspace);
  database.exec(accounts);
  database.exec(observations);
  const DB = {
    prepare(query) {
      return { bind(...args) {
        const statement = database.prepare(query);
        return {
          run: () => ({ meta: statement.run(...args) }),
          first: () => statement.get(...args),
          all: () => ({ results: statement.all(...args) })
        };
      }};
    },
    batch(commands) {
      database.exec('BEGIN');
      try {
        const results = commands.map(command => command.run());
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }
  };
  return { DB, database };
}

const origin = 'https://test.invalid';
const setupCode = '01'.repeat(24);
const setupHash = createHash('sha256').update(setupCode).digest('hex');
const config = { ADMIN_USERNAME:'王火山', AUTH_PEPPER:'a'.repeat(64), ADMIN_SETUP_HASH:setupHash };
const password = 'test password fixture only';
const cookie = response => response.headers.get('Set-Cookie')?.split(';')[0] || '';
const api = env => (path, { session, method='GET', data, from=origin, injected } = {}) => worker.fetch(new Request(origin+path, {
  method,
  headers: {
    ...(session ? { Cookie:session } : {}),
    ...(injected ? { 'oai-authenticated-user-id':injected } : {}),
    ...(data ? { 'Content-Type':'application/json', Origin:from } : {})
  },
  ...(data ? { body:JSON.stringify(data) } : {})
}), env);
const post = (call,path,data,session) => call(path,{method:'POST',data,session});

test('first-use admin, one-use invitations, sessions, private projects and usage dashboard', async () => {
  const { DB, database } = databaseFixture();
  const call = api({ ...config, DB });
  try {
    assert.match(await (await call('/')).text(), /样本书架/);
    assert.equal((await call('/api/admin',{injected:'old-admin'})).status,401);
    assert.equal((await post(call,'/api/auth/setup',{code:'ff'.repeat(24),password})).status,403);
    const admin = await post(call,'/api/auth/setup',{code:setupCode,password});
    assert.equal(admin.status,201);
    assert.match(admin.headers.get('Set-Cookie'), /Secure; HttpOnly; SameSite=Lax/);
    const adminSession = cookie(admin);
    assert.equal((await post(call,'/api/auth/setup',{code:setupCode,password})).status,409);
    assert.deepEqual((await (await call('/api/me',{session:adminSession})).json()).user,
      {username:'王火山',admin:true,purpose:null});

    const first = await (await post(call,'/api/admin/invites',{label:'first'},adminSession)).json();
    const second = await (await post(call,'/api/admin/invites',{label:'second'},adminSession)).json();
    const one = await post(call,'/api/auth/register',{username:'读者甲',password,code:first.code});
    assert.equal(one.status,201);
    const oneSession = cookie(one);
    assert.equal((await post(call,'/api/auth/register',{username:'误用',password,code:first.code})).status,403);
    assert.equal((await post(call,'/api/auth/register',{username:'王火山',password,code:second.code})).status,409);
    const two = await post(call,'/api/auth/register',{username:'读者乙',password,code:second.code});
    assert.equal(two.status,201);
    const twoSession = cookie(two);
    assert.equal((await call('/api/admin',{session:oneSession})).status,403);
    assert.equal((await post(call,'/api/admin/invites',{label:'blocked'},oneSession)).status,403);
    const inviteList = await (await call('/api/admin/invites',{session:adminSession})).json();
    assert.doesNotMatch(JSON.stringify(inviteList),new RegExp(first.code+'|'+second.code));
    assert.equal(inviteList.invites.find(i=>i.label==='first').usedBy,'读者甲');
    const third = await (await post(call,'/api/admin/invites',{label:'revoked'},adminSession)).json();
    const pending = await (await call('/api/admin/invites',{session:adminSession})).json();
    await post(call,'/api/admin/invites/revoke',{ id:pending.invites.find(i=>i.label==='revoked').id },adminSession);
    assert.equal((await post(call,'/api/auth/register',{username:'误用',password,code:third.code})).status,403);

    assert.equal((await call('/api/projects',{session:oneSession})).status,409);
    assert.equal((await call('/api/profile',{session:oneSession,method:'POST',data:{purpose:'compare'},from:'https://other.invalid'})).status,403);
    assert.equal((await post(call,'/api/profile',{purpose:'compare'},oneSession)).status,200);
    assert.equal((await post(call,'/api/profile',{purpose:'research'},twoSession)).status,200);
    const project = await (await post(call,'/api/projects',{title:'only-one'},oneSession)).json();
    assert.ok(project.id);
    const projectPath = '/api/projects/'+project.id;
    assert.equal((await call(projectPath,{session:twoSession})).status,404);
    const book = await (await post(call,projectPath+'/books',{title:'sample',year:'2025',color:'朱红',note:'personal text'},oneSession)).json();
    assert.ok(book.id);
    assert.equal((await post(call,projectPath+'/books',{title:'intruder'},twoSession)).status,404);
    const write = session => call(projectPath+'/books/'+book.id,{session,method:'PUT',data:{title:'edited'}});
    assert.equal((await write(twoSession)).status,404);
    assert.equal((await write(oneSession)).status,200);
    await post(call,'/api/usage',{feature:'compare'},oneSession);
    await post(call,'/api/usage',{feature:'analysis'},oneSession);
    const stats = await (await call('/api/admin',{session:adminSession})).json();
    assert.deepEqual(stats.overview,{people:3,uses:5});
    assert.deepEqual(stats.users.find(u=>u.username==='读者甲').features.find(f=>f.feature==='book'),{feature:'book',count:2});
    assert.doesNotMatch(JSON.stringify(stats), /only-one|edited|personal text/);
    const observationPath = projectPath+'/books/'+book.id+'/observations/layout';
    const writeObservation = session => call(observationPath,{session,method:'PUT',data:{observation:'p. 12 · 双栏'}});
    assert.equal((await writeObservation(twoSession)).status,404);
    assert.equal((await writeObservation(adminSession)).status,409);
    assert.equal((await writeObservation(oneSession)).status,200);
    assert.equal((await call(projectPath,{session:twoSession})).status,404);
    const loggedOut = await post(call,'/api/auth/logout',{},oneSession);
    assert.match(loggedOut.headers.get('Set-Cookie'),/Max-Age=0/);
    assert.equal((await call('/api/projects',{session:oneSession})).status,401);
    assert.equal((await post(call,'/api/auth/login',{username:'读者甲',password:'a different password'})).status,401);
    const loggedIn = await post(call,'/api/auth/login',{username:'读者甲',password});
    assert.equal(loggedIn.status,200);
    const saved = (await (await call(projectPath,{session:cookie(loggedIn)})).json()).books[0];
    assert.equal(saved.title,'edited');
    assert.deepEqual(saved.observations,{layout:'p. 12 · 双栏'});
    assert.doesNotMatch(JSON.stringify(database.prepare('SELECT password_hash FROM auth_accounts').all()),new RegExp(password));
  } finally {
    database.close();
  }
});

test('the exhibition remains public and excludes source images and unpublished metadata', async () => {
  const call = api({
    EXHIBITION_BOOKS: JSON.stringify([{ code:'B01', title:'Sample', category:'Research', year:2020,
      publisher:'Press', isbn:'NOT_PUBLISHED', note:'PRIVATE_DESCRIPTION', file:'PRIVATE_FILE' }]),
    EXHIBITION_COVERS: JSON.stringify([
      { title:'First cover', category:'Comparison', red:50, pixels:100, url:'PRIVATE_IMAGE', note:'PRIVATE_NOTE' },
      { title:'Invalid cover', red:101, pixels:100 }
    ])
  });
  assert.deepEqual(await (await call('/api/exhibition')).json(), {
    books: [{code:'B01',title:'Sample',category:'Research',year:2020,publisher:'Press'}],
    covers: [{title:'First cover',category:'Comparison',red:50,pixels:100}]
  });
  assert.deepEqual(await (await call('/api/me')).json(),{user:null});
  assert.equal((await call('/api/admin')).status,401);
});

test('only the matching edition receives its published cover and source', async () => {
  const call = api({
    EXHIBITION_BOOKS: JSON.stringify([
      { code:'B01', title:'Sample', category:'Research', year:2021 },
      { code:'B02', title:'Other', category:'Research', year:2021 }
    ])
  });
  const { books } = await (await call('/api/exhibition')).json();
  assert.deepEqual(books[0].cover, preview);
  assert.equal(books[1].cover, undefined);
  const image = await call(preview.path);
  assert.equal(image.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), new Uint8Array([255,216,255]));
});
