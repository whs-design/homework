import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../worker/index.html', import.meta.url), 'utf8');
const fixture = 'const assets = ' + JSON.stringify({ html }) + ';\n' + source;
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(fixture).toString('base64'));

test('guest demo, profile access, sample isolation and administrator usage', async () => {
  const database = new DatabaseSync(':memory:');
  database.exec(await readFile(new URL('../drizzle/0000_workspace.sql', import.meta.url), 'utf8'));
  const DB = {
    prepare(query) {
      return { bind(...args) {
        const statement = database.prepare(query);
        return {
          run: async () => ({ meta: statement.run(...args) }),
          first: async () => statement.get(...args),
          all: async () => ({ results: statement.all(...args) })
        };
      }};
    },
    batch: (commands) => Promise.all(commands.map(command => command.run()))
  };
  const origin = 'https://test.invalid';
  const call = (path, id, method = 'GET', data, from = origin) => worker.fetch(new Request(origin + path, {
    method,
    headers: {
      ...(id ? { 'oai-authenticated-user-id': id, 'oai-authenticated-user-email': id+'@example.test' } : {}),
      ...(data ? { 'Content-Type': 'application/json', Origin: from } : {})
    },
    ...(data ? { body: JSON.stringify(data) } : {})
  }), { DB, ADMIN_USER_ID: 'admin' });

  assert.match(await (await call('/')).text(), /免登录体验/);
  assert.equal((await call('/api/projects')).status, 401);
  assert.equal((await call('/api/projects','one')).status, 409);
  assert.equal((await call('/api/profile','one','POST',{ purpose: 'compare' },'https://other.invalid')).status,403);
  assert.equal((await call('/api/profile','one','POST',{ purpose: 'compare' })).status,200);
  assert.equal((await call('/api/profile','two','POST',{ purpose: 'research' })).status,200);
  const project = await (await call('/api/projects','one','POST',{title:'only-one'})).json();
  assert.ok(project.id);
  assert.equal((await call('/api/projects/'+project.id,'two')).status,404);
  const books = '/api/projects/'+project.id+'/books';
  const book = await (await call(books,'one','POST',{title:'sample',year:'2025',color:'朱红',note:'personal text'})).json();
  assert.ok(book.id);
  assert.equal((await call(books,'two','POST',{title:'intruder'})).status,404);
  assert.equal((await call(books+'/'+book.id,'two','PUT',{title:'intruder'})).status,404);
  assert.equal((await call(books+'/'+book.id,'one','PUT',{title:'edited'})).status,200);
  const saved = await (await call('/api/projects/'+project.id,'one')).json();
  assert.equal(saved.books[0].title,'edited');
  assert.equal((await call('/api/usage','one','POST',{feature:'compare'})).status,200);
  assert.equal((await call('/api/usage','one','POST',{feature:'analysis'})).status,200);
  assert.equal((await call('/api/admin','one')).status,403);
  const stats = await (await call('/api/admin','admin')).json();
  assert.deepEqual(stats.overview,{people:2,uses:5});
  assert.deepEqual(stats.users.find(u=>u.email==='one@example.test').features.find(f=>f.feature==='book'),{feature:'book',count:2});
  assert.doesNotMatch(JSON.stringify(stats), /only-one|edited|personal text/);
  database.close();
});

test('exhibition exposes only published metadata and pending login closes authenticated routes', async () => {
  const env = {
    WECHAT_LOGIN_PENDING: '1',
    ADMIN_USER_ID: 'admin',
    EXHIBITION_BOOKS: JSON.stringify([{ code:'B01', title:'Sample', category:'Research', year:2020,
      publisher:'Press', isbn:'NOT_PUBLISHED', note:'PRIVATE_DESCRIPTION', file:'PRIVATE_FILE' }]),
    EXHIBITION_COVERS: JSON.stringify([
      { title:'First cover', category:'Comparison', red:50, pixels:100, url:'PRIVATE_IMAGE', note:'PRIVATE_NOTE' },
      { title:'Invalid cover', red:101, pixels:100 }
    ])
  };
  const call = path => worker.fetch(new Request('https://test.invalid'+path, {
    headers: { 'oai-authenticated-user-id':'admin' }
  }), env);
  const data = await (await call('/api/exhibition')).json();
  assert.deepEqual(data, {
    books: [{code:'B01',title:'Sample',category:'Research',year:2020,publisher:'Press'}],
    covers: [{title:'First cover',category:'Comparison',red:50,pixels:100}]
  });
  assert.deepEqual(await (await call('/api/me')).json(),{wechatPending:true,user:null});
  assert.equal((await call('/api/admin')).status,401);
  assert.equal((await call('/api/projects')).status,401);
});
