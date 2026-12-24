const authEncoding = new TextEncoder();
const authCookie = '__Host-scholarspace';
const sessionLifetime = 7 * 86400;
const inviteLifetime = 7 * 86400;
const clockSeconds = () => Math.floor(Date.now() / 1000);
const validToken = (token) => typeof token === 'string' && /^[a-f0-9]{48}$/.test(token);
const toHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const randomHex = length => toHex(crypto.getRandomValues(new Uint8Array(length)));
const passwordSize = value => typeof value === 'string' ? [...value].length : 0;

async function digest(value) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', authEncoding.encode(value))));
}

async function keyed(secret, value) {
  const key = await crypto.subtle.importKey('raw', authEncoding.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, authEncoding.encode(value));
}

function matching(left, right) {
  if (typeof right !== 'string' || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

async function derivePassword(password, salt, pepper) {
  const material = await crypto.subtle.importKey('raw', await keyed(pepper, 'password:' + password),
    'PBKDF2', false, ['deriveBits']);
  // The hosted runtime limits this primitive to 100,000 iterations. The HMAC
  // key is a separate, required secret and is never stored with password verifiers.
  const hash = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: authEncoding.encode(salt), iterations: 100_000
  }, material, 256);
  return 'pbkdf2-sha256:100000:' + toHex(new Uint8Array(hash));
}

function accountName(value) {
  if (typeof value !== 'string' || value.length > 128) fail('用户名须为 2 到 24 个字，可用中文、字母、数字、点、短横线或下划线。');
  const name = value.normalize('NFKC').trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{1,23}$/u.test(name)) fail('用户名须为 2 到 24 个字，可用中文、字母、数字、点、短横线或下划线。');
  return { name, key: name.toLowerCase() };
}

function sessionToken(request) {
  const prefix = authCookie + '=';
  const value = (request.headers.get('Cookie') || '').split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length);
  return validToken(value) ? value : null;
}

function withCookie(body, token, seconds, status = 200) {
  const response = json(body, status);
  response.headers.append('Set-Cookie', authCookie + '=' + token + '; Max-Age=' + seconds + '; Path=/; Secure; HttpOnly; SameSite=Lax');
  return response;
}

async function passwordViewer(request, db) {
  const token = sessionToken(request);
  if (!token) return null;
  const account = await sql(db, `SELECT a.id,a.username,a.role
    FROM auth_sessions s JOIN auth_accounts a ON s.account_id=a.id
    WHERE s.token_hash=? AND s.expires>?`, await digest(token), clockSeconds()).first();
  return account && { id: account.id, username: account.username, email: '', admin: account.role === 'admin' };
}

async function newSession(request, db, id, status = 200) {
  const token = randomHex(24);
  const tokens = [sql(db, 'DELETE FROM auth_sessions WHERE expires<=?', clockSeconds())];
  const prior = sessionToken(request);
  if (prior) tokens.push(sql(db, 'DELETE FROM auth_sessions WHERE token_hash=?', await digest(prior)));
  tokens.push(seen(db, id));
  tokens.push(sql(db, 'INSERT INTO auth_sessions VALUES(?,?,?)', await digest(token), id, clockSeconds() + sessionLifetime));
  await db.batch(tokens);
  return withCookie({ ok: true }, token, sessionLifetime, status);
}

async function rateLimit(request, env, action, accountKey) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const period = Math.floor(clockSeconds() / 900);
  const buckets = [[action + ':ip:' + ip, action === 'login' ? 35 : 12]];
  if (accountKey) buckets.push([action + ':account:' + accountKey, 10]);
  for (const [key, max] of buckets) {
    const bucket = toHex(new Uint8Array(await keyed(env.AUTH_PEPPER, 'rate:' + key)));
    const result = await sql(env.DB, `INSERT INTO auth_limits VALUES(?,?,1)
      ON CONFLICT(bucket,period) DO UPDATE SET attempts=attempts+1
      WHERE attempts<? RETURNING attempts`, bucket, period, max).first();
    if (!result) fail('尝试次数过多，请稍后再试。', 429);
  }
  await sql(env.DB, 'DELETE FROM auth_limits WHERE period<?', period - 2).run();
}

async function authEndpoint(request, env, path) {
  const { DB: db, AUTH_PEPPER: pepper, ADMIN_USERNAME: adminName, ADMIN_SETUP_HASH: setup } = env;
  if (request.method !== 'POST') fail('此入口仅支持提交操作。', 405);
  if (!pepper || pepper.length < 48 || !adminName) fail('账号服务配置未完成。', 503);
  const input = await readJSON(request);
  if (path === '/api/auth/logout') {
    const token = sessionToken(request);
    if (token) await sql(db, 'DELETE FROM auth_sessions WHERE token_hash=?', await digest(token)).run();
    return withCookie({ ok:true }, '', 0);
  }
  const signup = path === '/api/auth/register';
  const bootstrap = path === '/api/auth/setup';
  if (!signup && !bootstrap && path !== '/api/auth/login') fail('账号入口不存在。', 404);
  const admin = accountName(adminName);
  const name = bootstrap ? admin : accountName(input.username);
  await rateLimit(request, env, bootstrap ? 'setup' : signup ? 'register' : 'login', signup || bootstrap ? '' : name.key);
  const length = passwordSize(input.password);
  if (length < 15 || length > 128) fail('密码长度须为 15 到 128 个字符。');
  if (!signup && !bootstrap) {
    const account = await sql(db, 'SELECT id,salt,password_hash FROM auth_accounts WHERE name_key=?', name.key).first();
    const verifier = await derivePassword(input.password, account?.salt || 'no-account-password-salt', pepper);
    if (!account || !matching(verifier, account.password_hash)) fail('用户名或密码不正确。', 401);
    return newSession(request, db, account.id);
  }
  const code = typeof input.code === 'string' ? input.code.trim().toLowerCase() : '';
  if (!validToken(code)) fail(bootstrap ? '首次设置代码无效。' : '邀请码无效、已用或已过期。', 403);
  const codeHash = await digest(code);
  if (bootstrap) {
    if (!matching(codeHash, setup)) fail('首次设置代码无效。', 403);
    if (await sql(db, "SELECT id FROM auth_accounts WHERE role='admin'").first()) fail('管理员已经设置，可直接登录。', 409);
  } else {
    if (name.key === admin.key) fail('请选择其他用户名。', 409);
    if (!await sql(db, 'SELECT id FROM auth_invites WHERE code_hash=? AND used_by IS NULL AND revoked=0 AND expires>?', codeHash, clockSeconds()).first()) {
      fail('邀请码无效、已用或已过期。', 403);
    }
  }
  const id = crypto.randomUUID();
  const salt = randomHex(16);
  const passwordHash = await derivePassword(input.password, salt, pepper);
  const now = clockSeconds();
  if (bootstrap) {
    const created = await sql(db, `INSERT OR IGNORE INTO auth_accounts VALUES(?,?,?,?,?,'admin',?)`,
      id, name.name, name.key, passwordHash, salt, now).run();
    if (!created.meta.changes) fail('管理员已经设置，可直接登录。', 409);
  } else {
    const [created] = await db.batch([
      sql(db, `INSERT OR IGNORE INTO auth_accounts SELECT ?,?,?,?,?,'member',?
        WHERE EXISTS(SELECT 1 FROM auth_invites WHERE code_hash=? AND used_by IS NULL AND revoked=0 AND expires>?)`,
      id, name.name, name.key, passwordHash, salt, now, codeHash, now),
      sql(db, `UPDATE auth_invites SET used_by=? WHERE code_hash=? AND used_by IS NULL AND revoked=0
        AND expires>? AND EXISTS(SELECT 1 FROM auth_accounts WHERE id=?)`, id, codeHash, now, id)
    ]);
    if (!created.meta.changes) fail('用户名已被使用或邀请码已失效。', 409);
  }
  return newSession(request, db, id, 201);
}

async function inviteEndpoint(request, db, path, user) {
  if (!user?.admin) fail('仅管理员可以管理邀请码。', 403);
  if (request.method === 'GET' && path === '/api/admin/invites') {
    const { results: invites } = await sql(db, `SELECT i.id,i.label,i.expires,i.revoked,a.username AS usedBy
      FROM auth_invites i LEFT JOIN auth_accounts a ON a.id=i.used_by
      ORDER BY i.created DESC, i.id LIMIT 100`).all();
    return json({ invites });
  }
  if (request.method !== 'POST') fail('此入口仅支持提交操作。', 405);
  const input = await readJSON(request);
  if (path === '/api/admin/invites/revoke') {
    await sql(db, 'UPDATE auth_invites SET revoked=1 WHERE id=? AND used_by IS NULL', clean(input.id, 36)).run();
    return json({ ok:true });
  }
  if (path !== '/api/admin/invites') fail('找不到该邀请码入口。', 404);
  const label = clean(input.label, 80);
  const code = randomHex(24);
  const now = clockSeconds();
  const result = await sql(db, `INSERT INTO auth_invites(id,code_hash,label,created,expires) SELECT ?,?,?,?,?
    WHERE (SELECT count(*) FROM auth_invites WHERE used_by IS NULL AND revoked=0 AND expires>?) < 100`,
  crypto.randomUUID(), await digest(code), label, now, now + inviteLifetime, now).run();
  if (!result.meta.changes) fail('有效邀请码已达上限。', 409);
  return json({ code, expires:now + inviteLifetime }, 201);
}
