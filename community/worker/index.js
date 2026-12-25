const purposes = new Set(['shelf', 'compare', 'research']);
const colors = new Set(['朱红', '墨黑', '暖白', '金赭', '青蓝', '未编码']);
const tracked = new Set(['graph', 'research-shelf', 'research-analysis', 'demo-shelf', 'demo-compare', 'demo-analysis', 'compare', 'analysis', 'export']);
const responseHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
};
const json = (data, status = 200) => Response.json(data, {
  status, headers: { ...responseHeaders, 'Cache-Control': 'no-store' }
});
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const time = () => new Date().toISOString();
const sql = (db, query, ...args) => db.prepare(query).bind(...args);

async function readJSON(request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) fail('请求来源无效。', 403);
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) fail('需要 JSON 请求。', 415);
  const reader = request.body?.getReader();
  if (!reader) fail('缺少请求内容。');
  let body = '';
  let length = 0;
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 16_384) {
      await reader.cancel();
      fail('请求内容过长。', 413);
    }
    body += decoder.decode(value, { stream: true });
  }
  try {
    const value = JSON.parse(body + decoder.decode());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    fail('无法读取请求内容。');
  }
}

function event(db, owner, feature) {
  return sql(db, 'INSERT INTO usage_counts VALUES(?,?,1) ON CONFLICT(owner,feature) DO UPDATE SET count=count+1', owner, feature);
}

function seen(db, owner) {
  return sql(db, 'UPDATE profiles SET seen=? WHERE id=?', time(), owner);
}

function exhibition(env) {
  const books = JSON.parse(env.EXHIBITION_BOOKS || '[]').map(row => ({
    code: String(row.code), title: String(row.title), category: String(row.category),
    publisher: String(row.publisher ?? ''), year: row.year ?? '',
    ...(Object.hasOwn(bookCovers, row.code) && String(row.year) === bookCovers[row.code].year
      ? { cover: bookCovers[row.code] } : {})
  }));
  const covers = JSON.parse(env.EXHIBITION_COVERS || '[]')
    .filter(row => Number.isInteger(row.pixels) && Number.isInteger(row.red)
      && row.pixels > 0 && row.red >= 0 && row.red <= row.pixels)
    .map(row => ({ title: String(row.title), category: String(row.category), red: row.red, pixels: row.pixels }));
  return { books, covers };
}

async function api(request, env, path) {
  const method = request.method;
  const db = env.DB;
  if (path === '/api/exhibition' && method === 'GET') return json(exhibition(env));
  if (path.startsWith('/api/auth/')) return authEndpoint(request, env, path);
  const user = await passwordViewer(request, db);
  if (path === '/api/me' && method === 'GET') {
    const profile = user ? await sql(db, 'SELECT purpose FROM profiles WHERE id=?', user.id).first() : null;
    return json({ user: user && { username: user.username, admin: user.admin, purpose: profile?.purpose ?? null } });
  }
  if (!user) fail('请先登录。', 401);
  if (path.startsWith('/api/admin/invites')) return inviteEndpoint(request, db, path, user);
  if (path === '/api/admin' && method === 'GET') {
    if (!user.admin) fail('仅管理员可以查看统计。', 403);
    const { results: users } = await sql(db, `SELECT a.id, a.username, a.role,
      coalesce(p.seen,strftime('%Y-%m-%dT%H:%M:%SZ',a.created,'unixepoch')) AS seen, p.purpose,
      (SELECT count(*) FROM projects WHERE owner=a.id) AS projects
      FROM auth_accounts a LEFT JOIN profiles p ON a.id=p.id
      ORDER BY seen DESC, a.id LIMIT 100`).all();
    const { results: features } = users.length
      ? await sql(db, `SELECT owner,feature,count FROM usage_counts WHERE owner IN (${users.map(() => '?').join(',')})
        ORDER BY count DESC`, ...users.map(row => row.id)).all()
      : { results: [] };
    const overview = await sql(db, `SELECT count(*) AS people,
      (SELECT coalesce(sum(u.count),0) FROM usage_counts u JOIN auth_accounts a ON a.id=u.owner) AS uses
      FROM auth_accounts`).first();
    return json({ users: users.map(({id, ...account}) => ({
      ...account, features: features.filter(row => row.owner === id).map(({ feature, count }) => ({ feature, count }))
    })), overview });
  }
  if (path === '/api/profile' && method === 'POST') {
    const { purpose } = await readJSON(request);
    if (!purposes.has(purpose)) fail('请选择使用方向。');
    const now = time();
    await sql(db, `INSERT INTO profiles VALUES(?,?,?,?,?) ON CONFLICT(id)
      DO UPDATE SET purpose=excluded.purpose,email=excluded.email,seen=excluded.seen`,
    user.id, user.email, purpose, now, now).run();
    return json({ purpose });
  }
  const profile = await sql(db, 'SELECT purpose FROM profiles WHERE id=?', user.id).first();
  if (!profile) fail('请先选择使用方向，启用个人工作区。', 409);
  if (path === '/api/usage' && method === 'POST') {
    const { feature } = await readJSON(request);
    if (!tracked.has(feature)) fail('未知功能。');
    await db.batch([event(db, user.id, feature), seen(db, user.id)]);
    return json({ ok: true });
  }
  if (path === '/api/projects' && method === 'GET') {
    const { results } = await sql(db, 'SELECT id,title,created FROM projects WHERE owner=? ORDER BY created DESC', user.id).all();
    return json({ projects: results });
  }
  if (path === '/api/projects' && method === 'POST') {
    const title = clean((await readJSON(request)).title, 100);
    if (!title) fail('请填写项目名称。');
    const id = crypto.randomUUID();
    const [created] = await db.batch([
      sql(db, `INSERT INTO projects SELECT ?,?,?,? WHERE (SELECT count(*) FROM projects WHERE owner=?) < 20`,
        id, user.id, title, time(), user.id),
      seen(db, user.id)
    ]);
    if (!created.meta.changes) fail('每个账号最多可创建 20 个项目。', 409);
    await event(db, user.id, 'project').run();
    return json({ id, title }, 201);
  }
  const match = path.match(/^\/api\/projects\/([\da-f-]{36})(?:\/books(?:\/([\da-f-]{36})(?:\/observations\/([a-z-]+))?)?)?$/);
  if (!match) fail('找不到这个页面。', 404);
  const [, projectId, bookId, dimension] = match;
  const project = await sql(db, 'SELECT id,title FROM projects WHERE id=? AND owner=?', projectId, user.id).first();
  if (!project) fail('找不到这个项目。', 404);
  if (dimension && method === 'PUT') {
    if (!dimensionIds.has(dimension)) fail('未知比较维度。', 404);
    const book = await sql(db, 'SELECT id FROM books WHERE id=? AND project=?', bookId, projectId).first();
    if (!book) fail('找不到这个样本。', 404);
    const observation = clean((await readJSON(request)).observation, 2500);
    const write = observation
      ? sql(db, `INSERT INTO book_observations VALUES(?,?,?) ON CONFLICT(book,dimension)
          DO UPDATE SET observation=excluded.observation`, bookId, dimension, observation)
      : sql(db, 'DELETE FROM book_observations WHERE book=? AND dimension=?', bookId, dimension);
    await db.batch([write, seen(db, user.id), event(db, user.id, 'observation')]);
    return json({ ok:true });
  }
  if (dimension) fail('这个入口不支持所用操作。', 405);
  if (path.endsWith(projectId) && method === 'GET') {
    const [{ results:books }, { results:observations }] = await Promise.all([
      sql(db, 'SELECT id,title,author,year,category,color,note FROM books WHERE project=? ORDER BY created DESC', projectId).all(),
      sql(db, `SELECT o.book,o.dimension,o.observation FROM book_observations o
        JOIN books b ON b.id=o.book WHERE b.project=? ORDER BY o.dimension`, projectId).all()
    ]);
    const byBook = Map.groupBy(observations, row => row.book);
    for (const book of books) {
      book.observations = Object.fromEntries((byBook.get(book.id) || []).map(row => [row.dimension,row.observation]));
    }
    return json({ project, books });
  }
  if ((path.endsWith('/books') && method === 'POST') || (bookId && method === 'PUT')) {
    const input = await readJSON(request);
    const title = clean(input.title, 120);
    const year = clean(input.year, 4);
    const color = input.color || '未编码';
    if (!title || (year && !/^\d{4}$/.test(year)) || !colors.has(color)) fail('请检查书名、年份和色彩分类。');
    const fields = [title, clean(input.author, 90), year, clean(input.category, 50), color, clean(input.note, 2500)];
    const id = bookId || crypto.randomUUID();
    const write = bookId
      ? sql(db, 'UPDATE books SET title=?,author=?,year=?,category=?,color=?,note=? WHERE id=? AND project=?', ...fields, id, projectId)
      : sql(db, 'INSERT INTO books SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM books WHERE project=?) < 200',
        id, projectId, ...fields, time(), projectId);
    const [record] = await db.batch([write, seen(db, user.id)]);
    if (!record.meta.changes) fail(bookId ? '找不到这个样本。' : '每个项目最多可有 200 本样本。', bookId ? 404 : 409);
    await event(db, user.id, 'book').run();
    return json({ id }, bookId ? 200 : 201);
  }
  fail('这个入口不支持所用操作。', 405);
}

const worker = {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    try {
      if (path.startsWith('/api/')) return await api(request, env, path);
      const asset = Object.hasOwn(assets, path) ? assets[path] : null;
      if (request.method === 'GET' && asset) {
        const headers = { ...responseHeaders, 'Content-Type': asset.type + (asset.binary ? '' : '; charset=utf-8'), 'Cache-Control': 'no-cache' };
        if (path === '/') {
          headers['Content-Security-Policy'] = "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
        }
        if (path === '/graph/globe.html') {
          headers['Content-Security-Policy'] = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'";
        }
        const body = asset.binary ? Uint8Array.from(atob(asset.body), character => character.charCodeAt(0)) : asset.body;
        return new Response(body, { headers });
      }
      return json({ error: '找不到这个页面。' }, 404);
    } catch (error) {
      if (!error.status) console.error(error.message);
      return json({ error: error.status ? error.message : '工作区暂时无法读取，请稍后重试。' }, error.status || 500);
    }
  }
};
export default worker;
