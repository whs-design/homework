import { comparisonDimension, comparisonDimensions } from '/graph/comparison-dimensions.js';
import { researchShelf, researchBook, researchCases } from '/research.js';
const main = document.querySelector('#main');
const account = document.querySelector('#account');
const notice = document.querySelector('#notice');
const colors = ['朱红', '墨黑', '暖白', '金赭', '青蓝', '未编码'];
const paths = {
  shelf: ['整理图书', '从书架出发，建立书目和封面观察。'],
  compare: ['比较设计', '将样本并排，查看配色和版式差异。'],
  research: ['开展课题研究', '将样本放入项目，编码并查看组内分布。']
};
const features = {
  graph: '球形知识图谱',
  'research-shelf': '研究样本书架',
  'research-analysis': '研究比较与分析',
  'demo-shelf': '演示书架', 'demo-compare': '演示对比', 'demo-analysis': '演示分析',
  project: '创建项目', book: '录入或编辑样本', compare: '个人对比', analysis: '个人分析', observation: '保存维度观察', export: '项目导出'
};
const sample = [
  ['松间邮路','沈微','2024','纪实','朱红','封面以低位主标题和弧形路线构建行进感。','route'],
  ['山河褶页','陈知远','2021','图像档案','暖白','大幅留白，几何折线模拟地图边界。','fold'],
  ['灯火与行囊','顾南','2023','故事读本','金赭','居中标题与弧形图案构成醒目的视觉重心。','sun'],
  ['旧纸上的地图','许舟','2020','图像档案','墨黑','册封使用深底，浅色几何线条承担导航功能。','grid'],
  ['渡口笔记','苏野','2025','纪实','青蓝','竖向标题和层叠横纹延伸画面深度。','river'],
  ['风经过的时候','林柯','2022','故事读本','朱红','大面积单色配合窄幅几何画面，压缩焦点范围。','line']
].map(([title, author, year, category, color, note, motif], id) => ({ id, title, author, year, category, color, note, motif }));
const prefs = { query: '', category: '', selected: [0, 1], group: 'color', personalSelected: [], dimension:'color' };
let user = null;
let newInvite = '';
let exhibitionData;
let exhibitionRequest;
const researchState = { category:'', query:'', focus:'', second:'', group:'category', dimension:'cover' };
let exhibitionCategory = '';
let coverThreshold = 10;
let coverPair = [0, 1];
let pageVersion = 0;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option = (v, selected, label = v) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(label)}</option>`;
const cover = (b) => `<div class="cover tone-${colors.indexOf(b.color)} motif-${b.motif || 'fold'}"><span>出版视觉 · 模拟样本</span><i aria-hidden="true"></i><strong>${esc(b.title)}</strong><small>${esc(b.author)}</small></div>`;
const head = (title, note) => `<header class="page-head"><h1>${title}</h1><p>${note}</p></header>`;

async function request(path, method = 'GET', data) {
  const res = await fetch(path, {
    method,
    ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {})
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || '操作未完成，请重试。');
  return body;
}

function report(message) {
  notice.textContent = message;
  notice.hidden = !message;
}

function count(feature) {
  if (user?.purpose) request('/api/usage', 'POST', { feature }).catch(() => {});
}

async function readExhibition() {
  if (!exhibitionData) {
    exhibitionRequest ??= request('/api/exhibition').finally(() => { exhibitionRequest = null; });
    exhibitionData = await exhibitionRequest;
  }
  return exhibitionData;
}

async function home() {
  return researchShelf(await readExhibition(),researchState);
}

function graph(code) {
  const url = '/graph/globe.html' + (code ? '?book='+encodeURIComponent(code) : '');
  return `<iframe id="research-graph" src="${url}" title="长征主题图书知识图谱"></iframe>`;
}

function researchTabs(route) {
  const links = [['cases','两书并排'],['patterns','样本分布'],['exhibition','封面对比']];
  return `<nav class="tabs" aria-label="比较分析视图">${links.map(([id,label])=>`
    <a aria-current="${id===route?'page':'false'}" href="#${id}">${label}</a>`).join('')}</nav>`;
}

async function researchAnalysis(route, code) {
  const {books} = await readExhibition();
  if (route === 'patterns') return head('比较与分析','从 25 本研究书目观察类别、年份和出版社分布。') +
    researchTabs(route) + analysis(books,researchState.group,true);
  const first = books.find(book=>book.code===code) ?? books[0];
  const second = books.find(book=>book.code===researchState.second && book!==first) ?? books.find(book=>book!==first);
  return head('比较与分析','选择研究样本逐项对照。') + researchTabs(route) + researchCases(books,[first,second],researchState.dimension);
}

function centerShelf() {
  const stage = main.querySelector('.stage-scroller');
  const book = stage?.querySelector('.stage-book');
  if (book) stage.scrollLeft = book.offsetLeft + (book.offsetWidth-stage.clientWidth)/2;
}

function shelf() {
  const categories = [...new Set(sample.map(b => b.category))];
  const books = sample.filter(b => (!prefs.category || b.category === prefs.category)
    && [b.title, b.author, b.year, b.color].join(' ').includes(prefs.query.trim()));
  return head('演示书架', '按书名、作者、年份或配色查找虚构样本。') + `
    <div class="toolbar"><label>查找样本<input id="query" type="search" value="${esc(prefs.query)}" placeholder="如：朱红"></label>
    <label>图书类别<select id="category">${option('', prefs.category, '全部类别')}${categories.map(x => option(x, prefs.category)).join('')}</select></label>
    <a class="button primary" href="#compare">去比较（${prefs.selected.length}）</a></div>
    <div id="book-grid" class="book-grid">${books.map(b => `<article class="book-tile">${cover(b)}
      <h2>${esc(b.title)}</h2><p>${esc(b.category)} · ${b.year}</p>
      <button class="button" data-select="${b.id}" aria-pressed="${prefs.selected.includes(b.id)}">${prefs.selected.includes(b.id) ? '已选入比较' : '加入比较'}</button></article>`).join('') || '<p>没有符合筛选条件的样本。</p>'}</div>`;
}

function analysis(books, group = 'color', research = false) {
  const counts = new Map();
  for (const b of books) {
    const value = group === 'categoryColor'
      ? (b.category || '类别未填写') + ' · ' + (b.color || '未编码')
      : b[group] && b[group] !== '未编码' ? b[group] : '未填写';
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  const groups = research ? [['category','图书类别'],['year','出版年份'],['publisher','出版社']]
    : [['color','主色编码'],['year','出版年份'],['category','图书类别'],['categoryColor','类别 × 主色']];
  return `<section class="panel"><h2>样本分布</h2>
    <label>统计维度<select id="group">${groups.map(([v,t]) => option(v,group,t)).join('')}</select></label>
    <p class="muted">统计单位为图书，分母为当前 ${books.length} 本样本，包含未填写的记录。</p>
    <div class="bars">${[...counts].sort((a,b) => b[1]-a[1]).map(([value, n]) => `
      <div><span>${esc(value)}</span><progress value="${n}" max="${books.length}" aria-label="${esc(value)}"></progress><b>${n} / ${books.length}</b></div>`).join('') || '<p>添加图书后查看样本分布。</p>'}</div></section>`;
}

function comparison(books, ids, demo) {
  const selected = books.filter(b => ids.includes(b.id));
  return `<section class="panel"><h2>并排比较</h2>
    <div class="book-select">${books.map(b => `<label><input type="checkbox" data-choice="${esc(b.id)}"${ids.includes(b.id) ? ' checked' : ''}> ${esc(b.title)}</label>`).join('')}</div>
    <p class="muted">任选 2–4 本。这里呈现记录中的设计特征，便于逐项核查。</p>
    <div class="compare-grid">${selected.length < 2 ? '' : selected.map(b => `
      <article>${demo ? cover(b) : ''}<h3>${esc(b.title)}</h3><dl>
      <dt>类别</dt><dd>${esc(b.category || '未填写')}</dd><dt>年份</dt><dd>${esc(b.year || '未填写')}</dd>
      <dt>主色</dt><dd>${esc(b.color || '未编码')}</dd><dt>设计观察</dt><dd>${esc(b.note || '未填写')}</dd></dl></article>`).join('')}</div></section>`;
}

function preview(route) {
  const intro = head('比较与分析', '这里使用虚构图书和示例编码，可以随意筛选和对照。');
  return intro + `<nav class="tabs" aria-label="分析视图"><a aria-current="${route === 'compare' ? 'page' : 'false'}" href="#compare">并排比较</a>
    <a aria-current="${route === 'analysis' ? 'page' : 'false'}" href="#analysis">样本分布</a></nav>` +
    (route === 'compare' ? comparison(sample,prefs.selected,true) : analysis(sample,prefs.group));
}

function exhibitionBooks(books) {
  const categories = [...new Set(books.map(book => book.category))];
  const visible = books.filter(book => !exhibitionCategory || book.category === exhibitionCategory);
  return `<section class="panel"><h2>研究书目</h2>
    <label>按研究分类浏览<select id="exhibition-category">
    ${option('', exhibitionCategory, '全部分类')}${categories.map(name => option(name, exhibitionCategory)).join('')}
    </select></label>
    <p class="muted">当前展示 ${visible.length} / ${books.length} 本</p>
    <div class="table exhibition-table"><table><thead>
      <tr><th scope="col">样本号</th><th scope="col">书名</th><th scope="col">研究分类</th><th scope="col">出版社</th><th scope="col">年份</th></tr>
    </thead><tbody>${visible.map(book => `<tr><td>${esc(book.code)}</td><th scope="row"><a href="#book/${encodeURIComponent(book.code)}">${esc(book.title)}</a></th>
      <td>${esc(book.category)}</td><td>${esc(book.publisher)}</td><td>${esc(book.year)}</td></tr>`).join('')}</tbody></table></div>
    ${books.length ? '' : '<p>书目暂未载入。</p>'}</section>`;
}

function exhibitionCovers(covers) {
  if (!covers.length) return '<section class="panel"><h2>封面红色面积对比</h2><p>统计暂未载入。</p></section>';
  const shown = covers
    .filter(cover => 100 * cover.red >= coverThreshold * cover.pixels)
    .sort((a, b) => b.red / b.pixels - a.red / a.pixels);
  const choices = covers.map((cover, index) => [String(index), cover.title]);
  const first = covers[coverPair[0]];
  const second = covers[coverPair[1]];
  const percent = cover => (100 * cover.red / cover.pixels).toFixed(1) + '%';
  const pair = first && second && coverPair[0] !== coverPair[1] ? `<div class="cover-pair">
    <div><strong>${esc(first.title)}</strong><p>${percent(first)}</p></div>
    <div><strong>${esc(second.title)}</strong><p>${percent(second)}</p></div>
    <div><span>相差</span><p>${(100 * Math.abs(first.red / first.pixels - second.red / second.pixels)).toFixed(1)} 个百分点</p></div>
    </div>` : '<p>选择两张不同的封面。</p>';
  return `<section class="panel"><h2>封面红色面积对比</h2>
    <p>数据来自此前书展封面比较。${covers.length} 张封面构成独立的对比样本，与左侧 25 本研究书目分别统计。</p>
    <div class="exhibition-controls"><label>对比样本一<select id="cover-first">
      ${choices.map(([v,t]) => option(v,String(coverPair[0]),t)).join('')}</select></label>
      <label>对比样本二<select id="cover-second">
      ${choices.map(([v,t]) => option(v,String(coverPair[1]),t)).join('')}</select></label></div>
    ${pair}
    <label for="cover-threshold">红色面积至少达到 <output id="cover-cutoff">${coverThreshold}%</output></label>
    <input id="cover-threshold" type="range" min="0" max="100" value="${coverThreshold}">
    <div id="exhibition-bars"><p class="muted">符合条件 ${shown.length} / ${covers.length} 张。每张图的百分比以该图总像素为分母。</p>
    <div class="bars exhibition-bars">${shown.map(cover => `<div>
      <span>${esc(cover.title)}</span><progress value="${cover.red}" max="${cover.pixels}" aria-label="${esc(cover.title)}"></progress>
      <b>${percent(cover)}</b></div>`).join('') || '<p>此阈值下没有样本。</p>'}</div></div>
    <p class="muted">数据来源：<a href="https://lib.xiyi.edu.cn/info/1214/7802.htm" target="_blank" rel="noopener noreferrer">西安医学院图书馆长征主题书展</a></p></section>`;
}

async function exhibition() {
  const { books, covers } = await readExhibition();
  const count = new Set(books.map(book => book.category)).size;
  return head('长征研究展厅', `研究书目 ${books.length} 本 · ${count} 个研究分类 · 书展封面对比 ${covers.length} 张`) +
    researchTabs('exhibition') + '<div class="exhibition-grid">' + exhibitionBooks(books) + exhibitionCovers(covers) + '</div>';
}

function directions(current) {
  return `<form id="purpose-form" class="panel"><h2>${current ? '更改默认入口' : '你想先做什么？'}</h2>
    <div class="direction-grid">${Object.entries(paths).map(([id,[title,desc]]) =>
      `<label><input type="radio" name="purpose" value="${id}" ${(current || 'shelf') === id ? 'checked' : ''}><strong>${title}</strong><span>${desc}</span></label>`).join('')}</div>
    <p class="muted">启用工作区后，管理员可看见你的账号、最近活动及各功能使用次数。项目和笔记仅在个人工作区显示。</p><button class="button primary">保存入口</button></form>`;
}

function accountForm(mode) {
  const setup = mode === 'setup';
  const registering = mode === 'register';
  const title = setup ? '管理员首次设置' : registering ? '凭邀请码注册' : '登录个人工作区';
  const note = setup ? '管理员在这里设置自己的密码。' : registering
    ? '输入管理员发给你的单次邀请码。' : '使用你的 ScholarSpace 用户名和密码。';
  const username = setup
    ? '<label>管理员用户名<input value="王火山" readonly autocomplete="username"></label>'
    : '<label>用户名<input name="username" required maxlength="32" autocomplete="username"></label>';
  return head(title, note) + `<form class="panel auth-panel" id="account-form" data-mode="${mode}">
    ${username}
    ${setup || registering ? `<label>${setup ? '首次设置代码' : '邀请码'}
      <input name="code" type="${setup ? 'password' : 'text'}" required maxlength="48" spellcheck="false" autocomplete="off">
      </label>` : ''}
    <label>密码<input name="password" type="password" required minlength="15" maxlength="256" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>
    ${mode === 'login' ? '' : '<label>再输入一次密码<input name="confirmation" type="password" required autocomplete="new-password"></label><p class="muted">使用 15 到 128 个字符的密码。</p>'}
    <button class="button primary">${setup ? '保存管理员密码' : registering ? '注册并登录' : '登录'}</button>
    <div class="auth-links">${mode === 'login' ? '<a href="#register">有邀请码，去注册</a>' : '<a href="#workspace">已有账号，去登录</a>'}
    <a href="#exhibition">浏览公开展厅</a></div></form>`;
}

async function workspace() {
  if (!user) return accountForm('login');
  if (user.admin && !user.purpose) return head('我的工作区','你已用管理员账号登录。') +
    '<a class="button primary" href="#admin">进入管理后台</a>' + directions(null);
  if (!user.purpose) return head('启用个人工作区','选择使用方向，之后可以随时更改。') + directions(null);
  const { projects } = await request('/api/projects');
  const primary = { shelf:'shelf', compare:'compare', research:'analysis' }[user.purpose];
  return head('我的工作区', `默认入口 · ${paths[user.purpose][0]}`) + `<div class="work-grid">
    <section class="panel"><h2>个人项目</h2><form id="new-project" class="inline-form"><label>项目名称<input name="title" required maxlength="100" placeholder="如：图书版式研究"></label><button class="button primary">新建项目</button></form>
    <ul class="project-list">${projects.map(p => `<li><a href="#project/${p.id}/${primary}">${esc(p.title)}</a></li>`).join('') || '<li class="muted">还没有项目。可以从一个书目开始。</li>'}</ul></section>
    <section class="panel"><h2>按需求开始</h2><p>${paths[user.purpose][1]}</p><a class="button" href="#${primary}">先试用演示</a>${user.admin ? ' <a class="button" href="#admin">管理后台</a>' : ''}</section></div>` + directions(user.purpose);
}

function editor(book) {
  return `<form id="book-form" class="panel" data-id="${book?.id || ''}"><h2>${book ? '编辑样本' : '新增样本'}</h2>
    <div class="fields"><label>书名<input name="title" maxlength="120" required value="${esc(book?.title)}"></label>
    <label>作者／编者<input name="author" maxlength="90" value="${esc(book?.author)}"></label>
    <label>出版年份<input name="year" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" value="${esc(book?.year)}"></label>
    <label>图书类别<input name="category" maxlength="50" value="${esc(book?.category)}"></label>
    <label>主色编码<select name="color">${colors.map(x=>option(x,book?.color||'未编码')).join('')}</select></label>
    <label class="wide">设计观察<textarea name="note" rows="3" maxlength="2500">${esc(book?.note)}</textarea></label></div>
    <button class="button primary">保存样本</button></form>`;
}

function personalComparison(books, ids) {
  const dimension = comparisonDimension(prefs.dimension) || comparisonDimensions[0];
  const selected = books.filter(book => ids.includes(book.id));
  return `<section class="panel"><h2>多维样本比较</h2>
    <div class="book-select">${books.map(book => `<label><input type="checkbox" data-choice="${esc(book.id)}"
      ${ids.includes(book.id) ? ' checked' : ''}> ${esc(book.title)}</label>`).join('')}</div>
    <p class="muted">${selected.length < 2 ? '请选择 2–4 本。' : '按维度记录观察、页码和依据。'}</p>
    <label>比较维度<select id="personal-dimension">${comparisonDimensions.map(item => option(item.id,dimension.id,item.title)).join('')}</select></label>
    <p>${esc(dimension.observe)}</p><p class="muted">${esc(dimension.question)}</p>
    <div class="compare-grid">${selected.map(book => `<article><h3>${esc(book.title)}</h3>
      ${dimension.id === 'color' ? `<p>主色编码 · ${esc(book.color || '未编码')}</p>` : ''}
      <form class="observation-form" data-book="${esc(book.id)}" data-dimension="${esc(dimension.id)}">
        <label>研究观察<textarea name="observation" rows="5" maxlength="2500"
          placeholder="记录页码、观察与判断依据">${esc(book.observations?.[dimension.id])}</textarea></label>
        <button class="button">保存观察</button></form></article>`).join('')}</div>
    ${selected.length >= 2 ? `<details><summary>比较矩阵</summary><div class="table"><table><thead><tr><th scope="col">维度</th>
      ${selected.map(book => `<th scope="col">${esc(book.title)}</th>`).join('')}</tr></thead><tbody>
      ${comparisonDimensions.map(item => `<tr><th scope="row">${esc(item.title)}</th>${selected.map(book =>
        `<td>${esc(book.observations?.[item.id] || '未记录')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : ''}
    </section>`;
}

async function project(id, view, editing) {
  const data = await request('/api/projects/' + id);
  const { project, books } = data;
  const link = '#project/' + project.id + '/';
  const chosen = prefs.personalSelected.filter(id => books.some(b => b.id === id));
  const body = view === 'analysis' ? analysis(books,prefs.group) : view === 'compare' ? personalComparison(books,chosen) :
    `<div class="work-grid">${editor(books.find(b=>b.id===editing))}
    <section class="panel"><h2>项目书目</h2><ul class="project-list">${books.map(b=>
      `<li><a href="${link}shelf/${b.id}">${esc(b.title)}</a><small>${esc(b.category || '未分类')} · ${esc(b.color)}</small></li>`).join('') || '<li class="muted">添加一本书开始记录。</li>'}</ul></section></div>`;
  return head(esc(project.title), '个人项目') + `<nav class="tabs" aria-label="项目视图"><a href="#workspace">我的工作区</a>
    ${[['shelf','书目与编码'],['compare','并排比较'],['analysis','样本分布']].map(([v,t]) => `<a href="${link+v}" aria-current="${v===view?'page':'false'}">${t}</a>`).join('')}
    <button class="button" id="export">导出项目 JSON</button></nav>` + body;
}

function invitePanel(invites) {
  const now = Date.now() / 1000;
  return `<section class="panel"><h2>邀请码</h2>
    <form class="inline-form" id="invite-form"><label>备注<input name="label" maxlength="80" placeholder="如：课题组试用"></label>
    <button class="button primary">生成邀请码</button></form>
    <p class="muted">每个邀请码可注册一个账号，七天内有效。</p>
    ${newInvite ? `<div class="invite-code"><label>新邀请码<input id="fresh-invite" readonly value="${esc(newInvite)}"></label>
      <button class="button" id="copy-invite">复制邀请码</button></div>` : ''}
    <ul class="project-list">${invites.map(i => {
      const state = i.usedBy ? '已使用 · ' + i.usedBy : i.revoked ? '已撤销' : i.expires <= now ? '已过期' : '可使用';
      const revoke = !i.usedBy && !i.revoked && i.expires > now
        ? `<button class="button" data-revoke-invite="${esc(i.id)}">撤销</button>` : '';
      return `<li class="invite-row"><span><strong>${esc(i.label || '无备注')}</strong><small>${esc(state)} · ${esc(new Date(i.expires*1000).toLocaleDateString('zh-CN'))} 到期</small></span>${revoke}</li>`;
    }).join('') || '<li class="muted">还没有邀请码。</li>'}</ul></section>`;
}

async function admin() {
  const [{ users, overview }, { invites }] = await Promise.all([request('/api/admin'), request('/api/admin/invites')]);
  return head('管理后台','此页显示最近活跃的 100 个账号，可管理访客邀请码。') +
    `<div class="admin-metrics"><section class="panel"><strong>${overview.people}</strong><span>已注册账号</span></section>
    <section class="panel"><strong>${overview.uses}</strong><span>共记录功能使用</span></section></div>
    <div class="panel table"><table><thead><tr><th>账号</th><th>使用次数</th><th>常用功能</th><th>最近活动</th><th>项目</th></tr></thead><tbody>
    ${users.map(u => `<tr><td>${esc(u.username)}${u.role === 'admin' ? '（管理员）' : ''}</td><td>${u.features.reduce((sum,x) => sum+x.count,0)}</td>
      <td>${u.features.slice(0,3).map(x => esc(features[x.feature])+' × '+x.count).join('、') || '暂无'}</td>
      <td>${esc(new Date(u.seen).toLocaleString('zh-CN'))}</td><td>${u.projects}</td></tr>`).join('') || '<tr><td colspan="5">暂无已注册账号。</td></tr>'}
    </tbody></table></div>` + invitePanel(invites);
}

const locationParts = () => (location.hash.slice(1) || 'home').split('/');

async function render(visit = false) {
  const version = ++pageVersion;
  const [route, id, view = 'shelf', editing] = locationParts();
  const researchRoute = ['cases','patterns','exhibition'].includes(route);
  const nav = route === 'book' ? 'home' : researchRoute ? 'cases' : route === 'project' || route === 'admin' ? 'workspace' : route === 'analysis' ? 'compare' : route;
  document.querySelectorAll('.top nav a').forEach(a => a.setAttribute('aria-current', a.hash === '#' + nav ? 'page' : 'false'));
  account.innerHTML = user
    ? `<span>${esc(user.username)}</span>${user.admin ? '<a href="#admin">管理后台</a>' : ''}<a href="#workspace">我的工作区</a><button class="button" id="logout">退出</button>`
    : '<a class="button" href="#workspace">登录</a>';
  try {
    let html;
    if (route === 'shelf') html = shelf();
    else if (route === 'compare' || route === 'analysis') html = preview(route);
    else if (route === 'graph') html = graph(id);
    else if (route === 'cases' || route === 'patterns') html = await researchAnalysis(route,id);
    else if (route === 'book') {
      const {books} = await readExhibition();
      const book = books.find(row=>row.code===id);
      if (!book) throw new Error('找不到这个样本。');
      html = researchBook(book);
    }
    else if (route === 'exhibition') html = await exhibition();
    else if (route === 'setup') html = user ? await workspace() : accountForm('setup');
    else if (route === 'register') html = user ? await workspace() : accountForm('register');
    else if (route === 'workspace') html = await workspace();
    else if (route === 'project') html = await project(id,view,editing);
    else if (route === 'admin') html = await admin();
    else html = await home();
    if (version !== pageVersion) return;
    main.innerHTML = html;
    if (route === 'home') centerShelf();
    if (visit && route === 'home') count('research-shelf');
    if (visit && route === 'graph') count('graph');
    if (visit && researchRoute) count('research-analysis');
    if (visit && ['shelf','compare','analysis'].includes(route)) count('demo-' + route);
    if (visit && route === 'project' && ['compare','analysis'].includes(view)) count(view);
  } catch (error) {
    if (version === pageVersion) main.innerHTML = head('暂时无法打开', esc(error.message)) + '<a href="#workspace">返回我的工作区</a>';
  }
}

main.addEventListener('input', e => {
  if (e.target.id === 'research-query') {
    researchState.query = e.target.value;
    const result = new DOMParser().parseFromString(researchShelf(exhibitionData,researchState),'text/html');
    main.querySelector('#research-shelf-content').replaceChildren(...result.querySelector('#research-shelf-content').children);
    centerShelf();
    return;
  }
  if (e.target.id === 'cover-threshold') {
    coverThreshold = Number(e.target.value);
    const updated = new DOMParser().parseFromString(exhibitionCovers(exhibitionData.covers), 'text/html');
    document.querySelector('#cover-cutoff').textContent = coverThreshold + '%';
    document.querySelector('#exhibition-bars').replaceChildren(...updated.querySelector('#exhibition-bars').children);
    return;
  }
  if (e.target.id !== 'query') return;
  prefs.query = e.target.value;
  const parsed = new DOMParser().parseFromString(shelf(), 'text/html');
  document.querySelector('#book-grid').replaceChildren(...parsed.querySelector('#book-grid').children);
});

main.addEventListener('change', async e => {
  const el = e.target;
  if (el.id === 'exhibition-category' || el.id === 'cover-first' || el.id === 'cover-second') {
    if (el.id === 'exhibition-category') exhibitionCategory = el.value;
    else coverPair[el.id === 'cover-first' ? 0 : 1] = Number(el.value);
    await render();
    document.getElementById(el.id)?.focus({ preventScroll: true });
    return;
  }
  if (el.id === 'case-first') {
    location.hash = '#cases/'+encodeURIComponent(el.value);
    return;
  }
  if (el.id === 'case-second') {
    researchState.second = el.value;
    await render();
    document.querySelector('#case-second')?.focus({preventScroll:true});
    return;
  }
  if (el.id === 'case-dimension' || el.id === 'personal-dimension') {
    (el.id === 'case-dimension' ? researchState : prefs).dimension = el.value;
    await render();
    document.getElementById(el.id)?.focus({preventScroll:true});
    return;
  }
  if (el.id === 'category') prefs.category = el.value;
  else if (el.id === 'group') {
    if (locationParts()[0] === 'patterns') researchState.group = el.value;
    else prefs.group = el.value;
  }
  else if (el.dataset.choice != null) {
    const demo = locationParts()[0] === 'compare';
    const key = demo ? 'selected' : 'personalSelected';
    const id = demo ? Number(el.dataset.choice) : el.dataset.choice;
    if (el.checked && prefs[key].length >= 4) {
      el.checked = false;
      report('每次最多比较四本图书。');
      return;
    }
    prefs[key] = el.checked ? [...prefs[key],id] : prefs[key].filter(x => x !== id);
  } else return;
  await render();
});

account.addEventListener('click', async e => {
  const button = e.target.closest('#logout');
  if (!button) return;
  button.disabled = true;
  try {
    await request('/api/auth/logout','POST',{});
    user = null;
    newInvite = '';
    prefs.personalSelected = [];
    if (location.hash === '#workspace') await render();
    else location.hash = '#workspace';
  } catch (error) { report(error.message); }
  finally { button.disabled = false; }
});

main.addEventListener('click', async e => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.dataset.act === 'wall-book') {
    researchState.focus = button.dataset.value;
    const fromSpine = button.classList.contains('stage-spine');
    const previous = button.textContent === '上一本';
    await render();
    (fromSpine ? main.querySelector('.stage-book') :
      main.querySelectorAll('.catalog-turn button')[previous?0:1])?.focus({preventScroll:true});
    return;
  }
  if (Object.hasOwn(button.dataset,'researchCategory')) {
    researchState.category = button.dataset.researchCategory;
    await render();
    main.querySelector('.catalog-tabs [aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if (button.dataset.select != null) {
    const id = Number(button.dataset.select);
    if (!prefs.selected.includes(id) && prefs.selected.length >= 4) {
      report('每次最多比较四本图书。');
      return;
    }
    prefs.selected = prefs.selected.includes(id) ? prefs.selected.filter(x=>x!==id) : [...prefs.selected,id];
    await render();
    main.querySelector('[data-select="'+id+'"]')?.focus({preventScroll:true});
  }
  if (button.dataset.revokeInvite) {
    button.disabled = true;
    try {
      await request('/api/admin/invites/revoke','POST',{id:button.dataset.revokeInvite});
      newInvite = '';
      await render();
      report('邀请码已撤销。');
    } catch (error) { report(error.message); }
    finally { button.disabled = false; }
  }
  if (button.id === 'copy-invite') {
    try {
      await navigator.clipboard.writeText(newInvite);
      report('已复制。');
    } catch {
      document.querySelector('#fresh-invite')?.select();
      report('已选中邀请码，可手动复制。');
    }
  }
  if (button.id === 'export') {
    button.disabled = true;
    try {
      const data = await request('/api/projects/' + locationParts()[1]);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = data.project.title + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
      count('export');
    } catch (error) { report(error.message); }
    finally { button.disabled = false; }
  }
});

main.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const button = form.querySelector('button');
  if (!button || button.disabled) return;
  button.disabled = true;
  report('');
  const data = Object.fromEntries(new FormData(form));
  try {
    if (form.classList.contains('observation-form')) {
      const project = locationParts()[1];
      const path = '/api/projects/' + project + '/books/' + form.dataset.book + '/observations/' + form.dataset.dimension;
      await request(path,'PUT',{ observation:data.observation });
      // Refresh the matrix without discarding edits in the other forms.
      const saved = await request('/api/projects/' + project);
      if (locationParts()[1] === project && locationParts()[2] === 'compare') {
        const from = new DOMParser().parseFromString(personalComparison(saved.books,prefs.personalSelected),'text/html').querySelector('tbody');
        const matrix = main.querySelector('.panel details tbody');
        if (from && matrix) matrix.replaceChildren(...from.children);
      }
      report('观察已保存。');
      return;
    }
    if (form.id === 'account-form') {
      const mode = form.dataset.mode;
      if (mode !== 'login' && data.password !== data.confirmation) throw new Error('两次密码输入不同。');
      await request('/api/auth/' + mode, 'POST', { username:data.username, password:data.password, code:data.code });
      ({user} = await request('/api/me'));
      const destination = user.admin ? '#admin' : '#workspace';
      if (location.hash === destination) await render();
      else location.hash = destination;
      return;
    }
    if (form.id === 'invite-form') {
      const result = await request('/api/admin/invites','POST',data);
      newInvite = result.code;
      await render();
      report('邀请码已生成。');
      return;
    }
    if (form.id === 'purpose-form') {
      await request('/api/profile','POST',data);
      user.purpose = data.purpose;
      await render();
      report('已保存默认入口。');
    }
    if (form.id === 'new-project') {
      const { id } = await request('/api/projects','POST',data);
      location.hash = '#project/' + id + '/shelf';
    }
    if (form.id === 'book-form') {
      const id = form.dataset.id;
      await request('/api/projects/' + locationParts()[1] + '/books' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', data);
      await render();
      report('样本已保存。');
    }
  } catch (error) {
    report(error.message);
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('message', event => {
  const frame = document.querySelector('#research-graph');
  if (event.origin !== location.origin || event.source !== frame?.contentWindow
    || event.data?.type !== 'scholarspace:graph-height') return;
  const height = event.data.height;
  if (Number.isInteger(height) && height >= 260 && height <= 12_000) frame.style.height = height + 'px';
});
window.addEventListener('hashchange', () => { report(''); render(true); window.scrollTo(0,0); });
request('/api/me').then(data => { user = data.user; }).catch(() => {}).finally(() => render(true));
