import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { randomBytes, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import worker from '../dist/server/index.js';

const storage = new URL('../../data/community/', import.meta.url);
const migrations = new URL('../drizzle/', import.meta.url);
await mkdir(storage, {recursive:true, mode:0o700});
const db = new DatabaseSync(new URL('accounts.sqlite', storage));
db.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');

function transaction(run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

for (const name of (await readdir(migrations)).filter(name => /^\d+_.+\.sql$/.test(name)).sort()) {
  const sql = await readFile(new URL(name, migrations), 'utf8');
  transaction(() => {
    const applied = db.prepare('INSERT OR IGNORE INTO local_migrations VALUES(?)').run(name);
    if (applied.changes) db.exec(sql);
  });
}

async function localText(name, fallback) {
  const file = new URL(name, storage);
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (fallback !== undefined) return fallback;
    const value = randomBytes(24).toString('hex');
    try {
      await writeFile(file, value + '\n', { flag:'wx', mode:0o600 });
      return value;
    } catch (writeError) {
      if (writeError.code !== 'EEXIST') throw writeError;
      return readFile(file, 'utf8');
    }
  }
}

const configured = db.prepare("SELECT 1 FROM auth_accounts WHERE role='admin'").get();
const setup = configured ? '' : (await localText('admin-setup.txt')).trim();
const exhibition = JSON.parse(await localText('public-exhibition.json', '{}'));
const env = {
  AUTH_PEPPER: (await localText('account-secret.txt')).trim(),
  ADMIN_USERNAME:'王火山',
  ADMIN_SETUP_HASH: setup ? createHash('sha256').update(setup).digest('hex') : '',
  EXHIBITION_BOOKS: JSON.stringify(exhibition.books || []),
  EXHIBITION_COVERS: JSON.stringify(exhibition.covers || []),
  DB: {
    prepare(query) {
      return { bind(...args) {
        const statement = db.prepare(query);
        return {
          run: () => ({ meta: statement.run(...args) }),
          first: () => statement.get(...args),
          all: () => ({results:statement.all(...args)})
        };
      }};
    },
    batch(commands) { return transaction(() => commands.map(command => command.run())); }
  }
};

const port = Number(process.env.SCHOLARSPACE_ACCOUNT_PORT || 4174);
const origin = 'http://localhost:' + port;
createServer(async (incoming, outgoing) => {
  if (incoming.headers.host !== 'localhost:' + port) {
    outgoing.writeHead(421).end();
    return;
  }
  try {
    const method = incoming.method;
    const request = new Request(origin + incoming.url, {
      method, headers:incoming.headers,
      ...(['GET','HEAD'].includes(method) ? {} : {body:Readable.toWeb(incoming), duplex:'half'})
    });
    const response = await worker.fetch(request, env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error.message);
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log('ScholarSpace 账号工作区 · ' + origin);
  if (!configured) console.log('首次设置管理员 · ' + origin + '/#setup\n设置代码文件 · ' + new URL('admin-setup.txt', storage).pathname);
});
