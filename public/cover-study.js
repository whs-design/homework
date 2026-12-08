import { GlobeScene } from './globe-scene.js';
import { sections } from './cover-study-catalog.js';
import { books, band, percent, coverCSV } from './cover-study-data.js';
import { startCoverCohort } from './cover-cohort-view.js';

const $ = id => document.getElementById(id);
const byId = new Map(books.map(book => [book.id, book]));
const questions = {
  red: {
    label: '红色占了多少？', title: '红色占整张封面的面积',
    values: [
      ['至少一半', '红色占封面 ≥ 50%', '#ff9b89'],
      ['一成至不足一半', '红色占封面 10% 至不足 50%', '#e9b69c'],
      ['不足一成', '红色占封面 < 10%', '#e9dace']
    ],
    value: band, note: 'colorNote', metric: percent, unit: '红色占整张封面的面积',
    defaults: ['b9', 'b6'], layer: 'form'
  },
  title: {
    label: '书名怎么排？', title: '主书名的阅读方向',
    values: [['横排', '主书名横排'], ['竖排', '主书名竖排']],
    value: book => book.direction, note: 'typeNote', metric: book => book.direction,
    unit: '主书名阅读方向 · AI 初标', defaults: ['b5', 'b9'], layer: 'form'
  },
  people: {
    label: '人物怎样出现？', title: '封面上可辨的人物',
    values: [['行进队列', '人物排成行进队列'], ['群像与剪影', '群像与剪影'],
      ['边角小图标', '人物仅见于边角图标'], ['未辨见人物', '封面未辨见人物'],
      ['人物场景','人物场景'], ['肖像特写','肖像特写'], ['人物待核','人物待核']],
    value: book => book.people, note: 'peopleNote', metric: book => book.people,
    unit: '人物呈现方式 · AI 初标', defaults: ['b1', 'b2'], layer: 'narrative'
  }
};
const hues = ['#f6c277', '#a6d4ef', '#98dfb3', '#dbbff7'];
const state = {
  question: 'red', group: null, pair: [],
  hidden: { red: new Set(['一成至不足一半']), title: new Set(), people: new Set() }
};
const scene = new GlobeScene($('globe'), (kind, id) => kind === 'book' ? chooseBook(id) : chooseGroup(id));
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const name = book => '《' + (book.short || book.title) + '》';

function groupsFor(q) {
  return q.values.map(([id, label, color], index) => ({
    id, label, value: label, color: color || hues[index % hues.length], layer: q.layer,
    members: books.filter(book => q.value(book) === id).map(book => book.id)
  }));
}

// Keep each book near its feature. Hiding a different group preserves these positions.
function layout(groups) {
  const locations = new Map(), bookLocations = new Map();
  const step = 2 * Math.PI / groups.length;
  const position = (angle, radius) => ({
    x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z: Math.sqrt(1 - radius * radius)
  });
  groups.forEach((group, i) => {
    const angle = -Math.PI / 2 - step / 2 + i * step;
    locations.set(group.id, position(angle, 0.54));
    group.members.forEach((id, index) => {
      const offset = ((index + 0.5) / group.members.length - 0.5) * step * 0.86;
      bookLocations.set(id, position(angle + offset, 0.9));
    });
  });
  return {locations, bookLocations};
}

function setQuestion(key) {
  state.question = key;
  const multi = key === 'cohort';
  $('cohort-view').hidden = !multi;
  $('single-view').hidden = multi;
  document.querySelectorAll('[data-question]').forEach(el => el.setAttribute('aria-pressed', el.dataset.question === key));
  if (multi) return;
  state.group = null;
  state.pair = [...questions[key].defaults];
  scene.reset();
  render();
}
function chooseGroup(id) {
  const q = questions[state.question];
  if (!id || id === state.group) {
    state.group = null;
  } else {
    state.group = id;
    const group = books.filter(b => q.value(b) === id).map(b => b.id);
    state.pair = [...group, ...state.pair];
  }
  render();
}
function chooseBook(id, slot = 0) {
  if (state.pair[1-slot] === id) state.pair[1-slot] = state.pair[slot];
  state.pair[slot] = id;
  state.group = questions[state.question].value(byId.get(id));
  render();
}

function describe(q, pair) {
  if (!pair.length) return ['当前没有可见的封面', '勾选想看的特征，或点击“显示全部特征”恢复本题的所有书。'];
  const [a,b] = pair;
  if (!b) return [name(a) + '是当前可见的唯一一本书', a[q.note]];
  const names = [name(a), name(b)];
  if (state.question === 'red') {
    const gap = (100 * Math.abs(a.red/a.pixels - b.red/b.pixels)).toFixed(1);
    const headline = pair.some(book => book.id === 'b9') && pair.some(book => book.id === 'b6')
      ? '一本用红色铺底，一本用红色写书名'
      : '这两张封面的红色面积占比相差 ' + gap + ' 个百分点';
    return [headline, names[0] + '的红色占整张封面的 ' + percent(a) + '，' + names[1] + '占 ' + percent(b) + '。'];
  }
  if (q.value(a) === q.value(b)) {
    const group = q.values.find(row => row[0] === q.value(a));
    return [names.join('和') + '都归入“' + group[1] + '”', a[q.note] + ' ' + b[q.note]];
  }
  return [names[0] + '与' + names[1] + '的' + (state.question === 'title' ? '书名排法不同' : '人物呈现方式不同'),
    names[0] + '归入“' + q.value(a) + '”，' + names[1] + '归入“' + q.value(b) + '”。'];
}
function card(book, slot, q, visibleBooks) {
  const options = visibleBooks.map(b => '<option value="' + b.id + '"' + (b.id === book.id ? ' selected' : '') + '>' + escape(b.title) + '</option>').join('');
  const samples = book.palette.map(s => '<i style="background:' + s.hex + '" title="' + s.hex + ' · ' + (100*s.share).toFixed(1) + '%"></i>').join('');
  const meter = state.question === 'red' ? '<div class="area-meter" aria-hidden="true"><i style="width:' + percent(book) + '"></i></div>' : '';
  return '<article class="case"><select aria-label="选择' + (slot ? '右' : '左') + '侧对读书籍" data-slot="' + slot + '">' + options + '</select>' +
    '<div class="plate"><img src="' + book.src + '" width="' + book.width + '" height="' + book.height + '" alt="' + escape(book.title) + '，书展封面"></div>' +
    '<p class="caption">' + q.unit + '</p><div class="metric">' + escape(q.metric(book)) + '</div>' + meter +
    '<p class="note">' + escape(book[q.note]) + '</p><div class="swatches" aria-label="三个最高频色样">' + samples + '</div>' +
    '<p class="caption">' + escape(book.press) + ' · ' + book.year + '<br>' + escape(book.author) + '</p>' +
    '<a target="_blank" rel="noopener" href="' + book.url + '">查看书展原图 ↗</a></article>';
}
function crossTable(q, groups, visibleBooks) {
  function row(label, subset) {
    return '<tr><th scope="row">' + label + '</th>' + groups.map(g => '<td>' + subset.filter(b => q.value(b) === g.id).length + '</td>').join('') + '<td>' + subset.length + '</td></tr>';
  }
  return '<table aria-label="当前可见书目的主题与特征"><thead><tr><th scope="col">书展主题</th>' +
    groups.map(g => '<th scope="col">' + escape(g.label) + '</th>').join('') + '<th scope="col">合计</th></tr></thead><tbody>' +
    sections.map((label, i) => row(label, visibleBooks.filter(b => b.section === i))).join('') +
    '</tbody><tfoot>' + row('可见书目合计', visibleBooks) + '</tfoot></table>';
}
function render() {
  const q = questions[state.question], groups = groupsFor(q), hidden = state.hidden[state.question];
  const visible = groups.filter(g => !hidden.has(g.id));
  const visibleBooks = books.filter(b => !hidden.has(q.value(b)));
  const ids = visibleBooks.map(b => b.id);
  state.pair = [...new Set([...state.pair, ...q.defaults, ...ids])].filter(id => ids.includes(id)).slice(0, 2);
  const group = visible.find(g => g.id === state.group);
  if (!group) state.group = null;
  const pair = state.pair.map(id => byId.get(id));
  const [headline, explanation] = describe(q, pair);
  $('headline').textContent = headline;
  $('explanation').textContent = explanation;
  document.querySelectorAll('[data-question]').forEach(el => el.setAttribute('aria-pressed', el.dataset.question === state.question));
  $('graph-title').textContent = q.title;
  $('groups').innerHTML = groups.map(g => '<label><input type="checkbox" data-filter="' + escape(g.id) + '" ' + (hidden.has(g.id) ? '' : 'checked') + '><span>' + escape(g.label) + '</span><small>' + g.members.length + ' 本</small></label>').join('');
  $('visible-count').textContent = '球上显示 ' + visible.length + ' / ' + groups.length + ' 组特征，' + ids.length + ' / ' + books.length + ' 本书';
  $('restore').disabled = !hidden.size;
  $('empty-map').hidden = !!ids.length;
  $('globe').hidden = !ids.length;
  $('focus-group').disabled = !visible.length;
  for (const id of ['out', 'reset', 'in']) $(id).disabled = !visible.length;
  $('focus-group').innerHTML = '<option value="">所有可见书组</option>' + visible.map(g => '<option value="' + escape(g.id) + '"' + (g.id === state.group ? ' selected' : '') + '>' + escape(g.label) + '</option>').join('');
  const bookLabelIds = new Set(ids.length <= 3 ? ids : [...state.pair, ...(group?.members || [])]);
  scene.set({ features: visible, ...layout(groups), books: visibleBooks.map(b => ({id:b.id, title:b.short || b.title})),
    active: state.group, selection: [], highlightedBooks: group?.members || [], comparisonBooks: state.pair, bookLabelIds, featureLabelsFirst:true });
  $('members').innerHTML = group ? '本组 ' + group.members.length + ' 本　' + group.members.map(id => {
    const book = byId.get(id);
    const text = (book.short || book.title) + (state.question === 'red' ? ' ' + percent(book) : '');
    return '<button data-book="' + id + '">' + escape(text) + '</button>';
  }).join(' / ') : ids.length ? '亮线连到正在对读的封面。点特征可查看同组书名，拖动可旋转。' : '';
  $('pair-hint').textContent = pair.length === 1 ? '当前筛选仅有一本' : pair.length ? '可从当前书目换书' : '';
  $('pair').innerHTML = pair.length ? pair.map((book, i) => card(book, i, q, visibleBooks)).join('') : '<p class="caption">勾选特征后，封面将在此显示。</p>';
  $('cross').innerHTML = ids.length ? crossTable(q, visible, visibleBooks) : '当前可见书目为 0 本。';
}

function exportData() {
  const url = URL.createObjectURL(new Blob([coverCSV()], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = '长征图书封面比较-' + books.length + '本.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$('questions').innerHTML = '<button data-question="cohort">按阈值查多项特征</button>' + Object.entries(questions).map(([key,q]) => '<button data-question="' + key + '">' + q.label + '</button>').join('');
$('questions').onclick = e => { const el = e.target.closest('[data-question]'); if (el) setQuestion(el.dataset.question); };
$('groups').onchange = e => {
  const {filter} = e.target.dataset;
  const hidden = state.hidden[state.question];
  if (e.target.checked) hidden.delete(filter);
  else hidden.add(filter);
  render();
  Array.from($('groups').querySelectorAll('input')).find(el => el.dataset.filter === filter).focus();
};
$('restore').onclick = () => {
  state.hidden[state.question].clear();
  render();
  $('groups').querySelector('input').focus();
};
$('focus-group').onchange = e => chooseGroup(e.target.value);
$('members').onclick = e => { const el = e.target.closest('[data-book]'); if (el) chooseBook(el.dataset.book); };
$('pair').onchange = e => {
  const slot = Number(e.target.dataset.slot);
  chooseBook(e.target.value, slot);
  $('pair').querySelector('[data-slot="' + slot + '"]').focus();
};
$('out').onclick = () => scene.scale(1/1.15);
$('in').onclick = () => scene.scale(1.15);
$('reset').onclick = () => scene.reset();
$('csv').onclick = exportData;
$('status').hidden = true;
$('results').hidden = false;
startCoverCohort();
setQuestion('cohort');
