import { esc } from './ui.js';
import { demoCaseData, demoImage } from './cross-case-demo.js';
import { globeData, globeLayers, supportedBooks } from './globe-data.js';
import { featureLocations, GlobeScene } from './globe-scene.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const publicExhibition = document.body.hasAttribute('data-public-exhibition');
const offline = document.body.hasAttribute('data-offline') || location.protocol === 'file:';
const state = { source: '', selected: [], layer: '', part: '', active: '', search: '' };
let project = null,
  projectError = '',
  input,
  featureSet = [],
  locations = new Map(),
  bookMap,
  assets,
  visible = [];
const scene = new GlobeScene($('globe'), (kind, id) =>
  kind === 'book' ? toggleBook(id) : selectFeature(id),
);
const layerById = new Map(globeLayers.map((layer) => [layer.id, layer]));
const dot = (color) => '<i class="dot" style="--dot:' + color + '" aria-hidden="true"></i>';
const pressed = (value) => ' aria-pressed="' + Boolean(value) + '"';
const normalized = (s) => s.trim().toLocaleLowerCase();
const api = () => '/api/projects/' + encodeURIComponent(project.project.id);
const imageURL = (a, thumb = false) =>
  state.source === 'demo'
    ? demoImage(a)
    : api() + '/record/' + encodeURIComponent(a.id) + '/file' + (thumb ? '?thumb' : '');

async function read(url) {
  const r = await fetch(url, {signal:AbortSignal.timeout(8000)});
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || '无法读取项目');
  return data;
}
function setSource(source, writeURL = true) {
  state.source = source;
  document
    .querySelectorAll('[data-source]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.source === source));
  if (writeURL && !offline && !publicExhibition) {
    const url = new URL(location);
    url.searchParams.set('source', source);
    if (project) url.searchParams.set('project', project.project.id);
    history.replaceState(null, '', url);
  }
  if (source === 'project' && projectError) {
    $('workspace').hidden = true;
    $('status').hidden = false;
    $('project-name').textContent = '出版属性、视觉形式、视觉叙事与形象表达';
    $('status').innerHTML = esc(projectError) + '　<button data-source="project">重新读取</button> <button data-source="demo">查看模拟图谱</button>';
    return;
  }
  input =
    source === 'demo'
      ? demoCaseData
      : {
          publicExhibition,
          books: project?.records.filter((r) => r.kind === 'book') || [],
          records: project?.records || [],
          reviewed: project?.reviewedValues || {},
        };
  bookMap = new Map(input.books.map((b) => [b.id, b]));
  assets = new Map(input.records.filter((r) => r.kind === 'asset').map((a) => [a.id, a]));
  Object.assign(state, { selected: [], layer: '', part: '', active: '', search: '' });
  if (publicExhibition && source === 'project') {
    const bookId = 'exhibition-' + query.get('book');
    if (bookMap.has(bookId)) state.selected = [bookId];
  }
  $('search').value = '';
  const parts = [...new Set([...assets.values()].map((a) => a.category).filter(Boolean))];
  $('part').disabled = publicExhibition && source === 'project';
  $('part').innerHTML =
    '<option value="">整本书 · 全部部位</option>' +
    parts.map((p) => '<option>' + esc(p) + '</option>').join('');
  const features = globeData(input);
  locations = featureLocations(features);
  featureSet = features;
  $('status').hidden = true;
  $('workspace').hidden = false;
  $('project-name').textContent =
    source === 'demo'
      ? '模拟演示 · 三本样例书的出版属性与跨页编码'
      : publicExhibition
        ? input.books.length + ' 本研究书目 · 按分类、出版年份和出版社探索'
        : [
          project?.project.title || '当前项目',
          project?.project.target ? '计划 ' + project.project.target + ' 本' : '',
          input.books.length + ' 本已入库',
        ]
          .filter(Boolean)
          .join(' · ');
  $('source-label').textContent = source === 'demo' ? '模拟数据' : publicExhibition ? '公开书目' : '项目数据';
  scene.reset();
  render();
}
function members(f) {
  return supportedBooks(f).filter((id) => !state.selected.length || state.selected.includes(id));
}
function featureTag(f) {
  if (state.selected.length !== 2) return '';
  return f.members.length === 2 ? '共有' : f.members[0] === state.selected[0] ? 'A' : 'B';
}
function toggleBook(id) {
  if (!bookMap.has(id)) return;
  if (state.selected.includes(id)) state.selected = state.selected.filter((book) => book !== id);
  else if (state.selected.length < 2) state.selected.push(id);
  render();
}
function selectFeature(id) {
  if (!visible.some((f) => f.id === id)) return;
  state.active = id;
  render();
  if (matchMedia('(max-width:840px)').matches)
    document.querySelector('.details').scrollIntoView({ block: 'start' });
}
function renderBooks() {
  $('book-count').textContent = input.books.length;
  $('book-list').innerHTML =
    '<button class="book" data-all-books' +
    pressed(!state.selected.length) +
    '><span class="book-mark">∗</span>全部样本</button>' +
    input.books
      .map((b, i) => {
        const index = state.selected.indexOf(b.id);
        return (
          '<button class="book" data-book="' +
          esc(b.id) +
          '"' +
          pressed(index >= 0) +
          (index < 0 && state.selected.length === 2 ? ' disabled' : '') +
          '><span class="book-mark">' +
          (index < 0 ? String(i + 1).padStart(2, '0') : ['A', 'B'][index]) +
          '</span>' +
          esc(b.title) +
          '</button>'
        );
      })
      .join('');
}
function renderIndex() {
  const term = normalized(state.search);
  const listed = visible.filter((f) => normalized(f.value + ' ' + f.variable).includes(term));
  $('feature-count').textContent = listed.length;
  $('index').innerHTML =
    globeLayers
      .map((layer) => {
        const rows = listed.filter((f) => f.layer === layer.id);
        if (!rows.length) return '';
        return (
          '<div class="index-group"><h3>' +
          layer.label +
          '</h3><div class="chips">' +
          rows
            .map((f) => {
              const tag = featureTag(f);
              return (
                '<button class="chip" data-feature="' +
                esc(f.id) +
                '" title="' +
                esc(f.variable) +
                '"' +
                pressed(f.id === state.active) +
                '>' +
                dot(/^#[a-f\d]{6}$/i.test(f.value) ? f.value : layer.color) +
                esc(f.value) +
                (tag ? '<span class="match">' + tag + '</span>' : '') +
                '</button>'
              );
            })
            .join('') +
          '</div></div>'
        );
      })
      .join('') || '<p class="no-data">' + (term ? '没有匹配的特征。' : '当前范围暂无可展示特征。') + '</p>';
}
function evidenceRow(bookId, refs) {
  const b = bookMap.get(bookId);
  return (
    '<article class="evidence"><h4>' +
    esc(b.title) +
    '</h4>' +
    refs
      .map((ref) => {
        const media = ref.assets
          .map(
            (a) =>
              '<button class="plate-button" data-asset="' +
              esc(a.id) +
              '"><img alt="" src="' +
              esc(imageURL(a, true)) +
              '"><span>' +
              esc([a.category, a.page || a.filename].filter(Boolean).join(' · ')) +
              ' ↗</span></button>',
          )
          .join('');
        const sources = (ref.literature || [])
          .map((r) => {
            const title = esc(r.title || r.filename || '引用文献');
            return (
              '<p class="ref-note">文献 · ' +
              (r.file
                ? '<a href="' +
                  api() +
                  '/record/' +
                  encodeURIComponent(r.id) +
                  '/file" target="_blank" rel="noopener">' +
                  title +
                  '</a>'
                : title) +
              '</p>'
            );
          })
          .join('');
        return (
          '<div class="ref-note"><span class="state' +
          (ref.pending ? ' pending' : '') +
          '">' +
          esc(ref.type) +
          '</span> ' +
          esc(ref.locator || '') +
          '</div>' +
          (ref.note ? '<p class="ref-note">' + esc(ref.note) + '</p>' : '') +
          media +
          sources +
          (ref.type === '书目著录' && state.source === 'project'
            ? '<p class="ref-note">' + esc([b.publisher, b.year, b.isbn].filter(Boolean).join(' · ')) + '</p>'
            : '')
        );
      })
      .join('') +
    '</article>'
  );
}
function renderDetail() {
  const f = visible.find((f) => f.id === state.active);
  if (!f) {
    $('detail').innerHTML =
      '<p class="no-data">' +
      (!input.books.length
        ? '当前项目尚未录入样本。可在样本书架导入书目，或切换到模拟演示。'
        : '此范围暂无可展示的著录、复核编码或确认阐释。') +
      '</p>';
    return;
  }
  const layer = layerById.get(f.layer);
  const rows = [...f.books].filter(([id]) => !state.selected.length || state.selected.includes(id));
  const refAssets = new Set(
    rows.flatMap(([, refs]) => refs.filter((r) => !r.pending).flatMap((r) => r.assets.map((a) => a.id))),
  );
  $('detail').innerHTML =
    '<p class="tag">' +
    dot(layer.color) +
    esc(layer.label) +
    ' / ' +
    esc(f.variable) +
    '</p><h3 class="detail-title">' +
    esc(f.value) +
    '</h3>' +
    '<p class="meta">关联 ' +
    f.members.length +
    (publicExhibition && state.source === 'project' ? ' 本书 · 公开书目关系' : ' 本书 · ' + refAssets.size + ' 张图版') +
    (featureTag(f) ? ' · ' + esc(featureTag(f)) : '') +
    '</p>' +
    rows.map(([id, refs]) => evidenceRow(id, refs)).join('');
}
function render() {
  const focus = document.activeElement;
  const key = ['book', 'allBooks', 'layer', 'feature'].find((k) => Object.hasOwn(focus?.dataset || {}, k));
  const supported = featureSet.map((f) => ({ ...f, members: members(f) })).filter((f) => f.members.length);
  visible = supported.filter((f) => !state.layer || state.layer === f.layer);
  if (!visible.some((f) => f.id === state.active)) {
    const first =
      visible.find((f) => f.layer === 'form' && f.members.length > 1) ||
      visible.find((f) => f.layer === 'form') ||
      visible[0];
    state.active = first?.id || '';
  }
  renderBooks();
  $('layers').innerHTML = [{ id: '', label: '全部层级', color: '#c17d70' }, ...globeLayers]
    .map(
      (l) =>
        '<button class="layer" data-layer="' +
        l.id +
        '"' +
        pressed(state.layer === l.id) +
        '>' +
        dot(l.color) +
        l.label +
        '<small>' +
        (l.id ? supported.filter((f) => f.layer === l.id).length : supported.length) +
        '</small></button>',
    )
    .join('');
  const scopeBooks = state.selected.length ? state.selected.map((id) => bookMap.get(id)) : input.books;
  $('empty-map').hidden = visible.length > 0;
  $('empty-map').innerHTML = !input.books.length
    ? '当前项目还没有样本。<button type="button" data-source="demo">查看模拟图谱</button>'
    : '此范围暂无特征。可切换研究层级或书籍部位。';
  $('map-summary').textContent =
    scopeBooks.length +
    ' 本样本  /  ' +
    visible.length +
    ' 项特征' +
    (state.selected.length === 2 ? '  ·  双圈为共有特征' : '');
  scene.set({
    features: visible,
    books: scopeBooks,
    locations,
    active: state.active,
    selection: state.selected,
  });
  renderDetail();
  renderIndex();
  if (key)
    [...document.querySelectorAll('.book,.layer,.chip')]
      .find((b) => b.dataset[key] === focus.dataset[key])
      ?.focus({ preventScroll: true });
}
function openPlate(id) {
  const a = assets.get(id);
  if (!a) return;
  const title = [bookMap.get(a.book)?.title, a.category, a.page].filter(Boolean).join(' · ');
  $('viewer-title').textContent = title;
  $('plate').alt = title;
  $('viewer-caption').textContent = state.source === 'demo' ? '模拟图版，仅用于演示。' : a.note || a.filename;
  $('plate').src = imageURL(a);
  $('viewer').showModal();
}
$('plate').addEventListener('error', () => {
  $('viewer-caption').textContent = '图版读取失败，请检查原始文件。';
});
$('viewer').addEventListener('click', (e) => {
  if (e.target === $('viewer')) $('viewer').close();
});
$('close-viewer').addEventListener('click', () => $('viewer').close());
document.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.source) openSource(d.source);
  else if (d.book) toggleBook(d.book);
  else if (Object.hasOwn(d, 'allBooks')) {
    state.selected = [];
    render();
  } else if (Object.hasOwn(d, 'layer')) {
    state.layer = d.layer;
    render();
  } else if (d.feature) selectFeature(d.feature);
  else if (d.asset) openPlate(d.asset);
  else if (button.id === 'reset') scene.reset();
  else if (button.id === 'zoom-in') scene.scale(1.15);
  else if (button.id === 'zoom-out') scene.scale(1 / 1.15);
});
$('part').addEventListener('change', (e) => {
  state.part = e.target.value;
  featureSet = globeData(input, state.part);
  // A part can resolve a unit conflict that was present in the whole-book scope.
  for (const [id, p] of featureLocations(featureSet)) if (!locations.has(id)) locations.set(id, p);
  render();
});
$('search').addEventListener('input', (e) => {
  state.search = e.target.value;
  renderIndex();
});
let openRequest = 0;
async function openSource(source, writeURL=true) {
  const request = ++openRequest;
  if (source === 'demo' || offline) {
    setSource('demo',writeURL);
    return;
  }
  if (!project) {
    $('status').hidden = false;
    $('status').textContent = '正在读取研究项目…';
    try {
      if (publicExhibition) {
        const exhibition = await read('/api/exhibition');
        const records = exhibition.books.map(book => ({
          id: 'exhibition-' + book.code, kind: 'book', code: book.code, title: book.title,
          category: book.category, year: book.year, publisher: book.publisher
        }));
        if (request !== openRequest) return;
        project = { records, reviewedValues: {} };
      } else {
        let id = query.get('project');
        if (!id) {
          try { id = localStorage.getItem('scholarspace:project'); } catch { /* Storage is optional. */ }
        }
        if (!id) id = (await read('/api/projects'))[0]?.id;
        const data = id ? await read('/api/projects/'+encodeURIComponent(id)) : null;
        if (request !== openRequest) return;
        project = data;
      }
      projectError = '';
    } catch (error) {
      if (request !== openRequest) return;
      projectError = '项目读取失败：'+error.message;
    }
  }
  const hasData = project?.records.some(r=>r.kind==='book');
  setSource(source==='project' || hasData || projectError ? 'project' : 'demo',writeURL);
}
openSource(publicExhibition ? 'project' : query.get('source'),false);
