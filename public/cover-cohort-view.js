import { books, percent } from './cover-study-data.js';
import { coverCohort, dimensions } from './cover-cohort-data.js';
import { featureLocations, GlobeScene } from './globe-scene.js';
import { esc } from './ui.js';

export function startCoverCohort() {
  const $ = id => document.getElementById(id);
  const slider = $('threshold');
  const names = new Map(books.map(b => [b.id, b]));
  const titles = new Map(dimensions.map(d => [d.id,d.name]));
  const hidden = new Set();
  let mode = 'matrix', active = '', features = [], cohort;
  const scene = new GlobeScene($('cohort-canvas'), (_kind,id) => select(id));

  function select(id) {
    active = id;
    render();
  }
  function matrix() {
    const head = cohort.matched.map(b => '<th scope="col"><button data-id="' + esc(b.id) + '">' +
      esc(b.short || b.title) + '</button><small>红色 ' + percent(b) + '</small></th>').join('');
    const rows = features.map(f => {
      const cells = cohort.matched.map(b => {
        const pending = b.people === '人物待核' && ['figures','portrayal'].includes(f.dimension);
        const mark = f.members.includes(b.id) ? '<b aria-label="有该项编码">✓</b>' : pending ? '待核' : '—';
        return '<td>' + mark + '</td>';
      }).join('');
      return '<tr' + (f.id === active ? ' class="picked"' : '') + '><th scope="row"><small>' + esc(titles.get(f.dimension)) +
        '</small><button data-id="' + esc(f.id) + '">' + esc(f.label) + '</button></th><td><strong>' + f.members.length + ' / ' +
        cohort.matched.length + '</strong></td><td>' + (cohort.others.length ? f.others.length + ' / ' + cohort.others.length : '—') + '</td>' + cells + '</tr>';
    });
    return '<table aria-label="书籍和特征关联矩阵"><thead><tr><th scope="col">设计特征</th><th scope="col">达阈值</th><th scope="col">其余书</th>' +
      head + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }
  function evidence() {
    const panel = $('query-proof');
    const b = names.get(active);
    if (b) {
      const share = ([color,count]) => color + ' ' + (count * 100 / b.pixels).toFixed(1) + '%';
      panel.innerHTML = '<div class="proof-book"><img alt="' + esc(b.title) + '封面" src="' + b.src +
        '"><div><h3>' + esc(b.title) + '</h3><p>' + esc(b.press) + ' · ' + b.year + '</p><strong>红色 ' +
        percent(b) + '</strong><small>' + b.red.toLocaleString() + ' / ' + b.pixels.toLocaleString() + ' 像素</small></div></div>' +
        '<p><b>面积最大的两种色系</b>　' + b.families.map(share).join('、') + '。色系归并范围较宽，入组另按红色像素阈值计算。</p><p><b>书名</b>　' +
        esc([b.direction,b.titleInk,b.lettering,b.titleZone].join(' · ')) + '。' + esc(b.typeNote) +
        '</p><p><b>人物与图像</b>　' + esc(b.visualStyle) + '。' + esc(b.peopleNote) + (b.motifs.length ? ' 已标元素含' + esc(b.motifs.join('、')) + '。' : '') +
        '</p><p><b>用色</b>　' + esc(b.colorNote) + '</p><a href="' + esc(b.url) +
        '" target="_blank" rel="noopener">核对原封面 ↗</a>　<a href="' + esc(b.source) + '" target="_blank" rel="noopener">书展条目 ↗</a>';
      return;
    }
    const f = active === 'rule' ? {label:'红色面积 ≥ ' + slider.value + '%', members:cohort.matched.map(book => book.id)} :
      features.find(item => item.id === active);
    if (!f) { panel.textContent = '当前阈值下没有可核对的图书。'; return; }
    panel.innerHTML = '<h3>' + esc(f.label) + '</h3><p>达到阈值的 ' + cohort.matched.length + ' 本中，有 ' +
      f.members.length + ' 本记录了这项特征。</p><div class="proof-list">' + f.members.map(id => {
        const book = names.get(id);
        return '<button data-id="' + id + '"><img src="' + book.src + '" alt=""><span>' + esc(book.title) +
          '<small>红色 ' + percent(book) + ' · 查看依据</small></span></button>';
      }).join('') + '</div>';
  }
  function render() {
    const t = Number(slider.value);
    cohort = coverCohort(books,t);
    const n = cohort.matched.length, onlyCommon = $('common-only').checked;
    const common = cohort.features.filter(f => f.members.length === n);
    features = cohort.features.filter(f => !hidden.has(f.dimension) && (!onlyCommon || f.members.length === n))
      .sort((a,b) => b.members.length - a.members.length);
    if (!(active === 'rule' && n) && !cohort.matched.some(b => b.id === active) && !features.some(f => f.id === active)) active = cohort.matched[0]?.id || '';
    $('threshold-value').textContent = t + '%';
    slider.setAttribute('aria-valuetext', '整张封面的红色面积至少 ' + t + '%');
    $('cohort-count').textContent = '红色面积 ≥ ' + t + '%，命中 ' + n + ' / ' + cohort.measured + ' 本';
    const cross = common.filter(f => !['dominant','secondary','tone'].includes(f.dimension));
    $('cohort-summary').textContent = n === 0 ? '降低阈值可纳入更多封面。' : n === 1 ? '当前只命中一本，可核对该书的特征，或降低阈值作跨书比较。' :
      cross.length ? '这 ' + n + ' 本共有的形式或图像特征包括“' + cross.map(f => f.label).join('”“') + '”。' :
      '这些书在已编码的形式与图像特征上各有差异。可逐项查看册数。';
    $('cohort-matrix').hidden = mode !== 'matrix';
    $('cohort-sphere').hidden = mode !== 'sphere' || !n;
    $('cohort-matrix').innerHTML = n && features.length ? matrix() : '<p>' + (!n ? '没有书达到当前阈值。' : '当前显示条件下无特征行，可恢复维度或取消“只看命中书都有的特征”。') + '</p>';
    const selected = features.find(f => f.id === active);
    const nodes = features.map(f => ({id:f.id,value:f.label,members:f.members,layer:
      ['motif','figures','portrayal'].includes(f.dimension) ? 'narrative' : 'form'}));
    // The selection rule is an edge on the sphere but is excluded from the other-feature frequencies.
    if (n) nodes.unshift({id:'rule',value:'红色 ≥ ' + t + '%',layer:'form',color:'#f99f84',members:cohort.matched.map(b=>b.id)});
    if (mode === 'sphere') {
      scene.set({features:nodes, locations:featureLocations(nodes), books:cohort.matched.map(b=>({id:b.id,title:b.short || b.title})),
        active, selection:[], comparisonBooks:names.has(active)?[active]:[], highlightedBooks:selected?.members || [], focusEdges:true, featureLabelsFirst:true});
    }
    $('query-legend').textContent = mode === 'matrix'
      ? '✓ 表示有该项编码，— 表示未记录该项。待核表示图像辨识存疑。两组分母均为各组册数。'
      : '◆ 是书，● 是特征。点书高亮它的多条连线，点特征查看有哪些书共享它。';
    $('query-evidence').disabled = !n;
    $('query-evidence').innerHTML = (n ? '<option value="rule">筛选依据 · 红色面积 ≥ ' + t + '%</option>' : '') + '<optgroup label="命中的书">' + cohort.matched.map(b=>'<option value="' + b.id + '">' + esc(b.title) +
      '</option>').join('') + '</optgroup><optgroup label="特征">' + features.map(f=>'<option value="' + esc(f.id) + '">' + esc(f.label) +
      '</option>').join('') + '</optgroup>';
    $('query-evidence').value = active;
    evidence();
  }

  $('dimension-picker').innerHTML = dimensions.map(d => '<label><input type="checkbox" value="' + d.id + '" checked> ' + esc(d.name) + '</label>').join('');
  $('dimension-picker').onchange = e => {
    if (e.target.checked) hidden.delete(e.target.value);
    else hidden.add(e.target.value);
    render();
  };
  $('all-dimensions').onclick = () => {
    hidden.clear();
    for (const check of $('dimension-picker').querySelectorAll('input')) check.checked = true;
    render();
  };
  $('cohort-modes').onclick = e => {
    const button = e.target.closest('[data-mode]');
    if (!button) return;
    mode = button.dataset.mode;
    for (const b of $('cohort-modes').children) b.setAttribute('aria-pressed', b === button);
    render();
  };
  $('cohort-matrix').onclick = $('query-proof').onclick = e => {
    const b = e.target.closest('[data-id]');
    if (b) select(b.dataset.id);
  };
  $('query-evidence').onchange = e => select(e.target.value);
  slider.oninput = $('common-only').onchange = render;
  render();
}
