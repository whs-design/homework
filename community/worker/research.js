import { comparisonDimension, comparisonDimensions } from '/graph/comparison-dimensions.js';
import { archiveWall } from '/graph/workspace.js';
import { esc } from '/graph/ui.js';

const bookHref = book => '#book/' + encodeURIComponent(book.code);
const graphHref = book => '#graph/' + encodeURIComponent(book.code);
const shelfSettings = {
  bookHref, graphHref, placeholder:'同版封面待核验',
  galleryLabel:'按类别浏览样本'
};

export function researchShelf({books,covers}, state) {
  const categories = [...new Set(books.map(book => book.category))];
  const search = state.query.trim().toLowerCase();
  const filtered = books.filter(book => (!state.category || book.category === state.category) &&
    [book.code,book.title,book.publisher,book.year,book.cover?.isbn].join(' ').toLowerCase().includes(search));
  const catalogCovers = new Map(filtered.filter(book => book.cover)
    .map(book => [book.code, [{ id: book.cover.path, category: '封面' }]]));
  const catalog = { assets: code => catalogCovers.get(code) ?? [], file: path => path };
  const wall = filtered.length
    ? archiveWall(filtered.map(book=>({...book,id:book.code})),catalog,state.focus,shelfSettings)
    : '<section class="panel">没有符合条件的图书。</section>';
  const filters = ['', ...categories].map(category => `<button type="button" data-research-category="${esc(category)}"
    aria-pressed="${category === state.category}">${esc(category || '全部')}</button>`).join('');
  return `<header class="shelf-intro"><div><p class="eyebrow">长征主题图书研究</p><h1>样本书架</h1>
    <p class="shelf-meta"><span><b>${books.length}</b> 本图书</span><span><b>${categories.length}</b> 个类别</span>
    <span><b>${books.filter(book => book.cover).length}</b> 张已核验封面</span></p></div>
    <a class="button" href="#exhibition">查看研究书目</a></header>
    <div class="shelf-toolbar toolbar"><div class="catalog-tabs" role="group" aria-label="图书类别">${filters}</div>
      <input id="research-query" type="search" aria-label="筛选研究书目" placeholder="书名、编号或出版社" value="${esc(state.query)}"></div>
    <div class="shelf-dashboard"><div class="shelf-feature" id="research-shelf-content">${wall}</div>
      <aside class="shelf-summary" aria-label="研究工具">
        <section class="summary-tile summary-vermilion"><h2>球形知识图谱</h2><p>探索图书之间的分类、出版年份和出版社关系。</p><a class="button" href="#graph">打开知识图谱</a></section>
        <section class="summary-tile summary-rose"><h2>封面对比</h2><p>${covers.length} 张书展封面的红色面积比较</p><a class="button" href="#exhibition">查看封面对比</a></section>
        <section class="summary-tile summary-white"><h2>样本分析</h2><div class="actions"><a class="button" href="#cases">两书并排</a><a class="button" href="#patterns">分类与年份分布</a></div></section>
      </aside></div>`;
}

export function researchBook(book) {
  const rows = [['样本编号',book.code],['研究分类',book.category],['出版社',book.publisher],['出版年份',book.year]];
  const cover = book.cover;
  if (cover) rows.push(['ISBN',cover.isbn]);
  const preview = cover
    ? `<figure class="book-cover"><a href="${esc(cover.path)}" target="_blank" rel="noopener noreferrer">
      <img src="${esc(cover.path)}" alt="${esc(book.title)}的封面"></a>
      <figcaption>${esc(cover.kind)} · <a href="${esc(cover.source)}" target="_blank" rel="noopener noreferrer">${esc(cover.provider)}</a></figcaption></figure>`
    : '<p class="cover-pending">同版封面待核验</p>';
  return `<a class="button" href="#home">返回样本书架</a><header class="page-head"><h1>${esc(book.title)}</h1></header>
    <section class="panel book-profile">${preview}<div><dl>${rows.map(([label,value])=>
      `<dt>${esc(label)}</dt><dd>${esc(value || '未著录')}</dd>`).join('')}</dl>
    <div class="actions"><a class="button primary" href="${graphHref(book)}">在球形图谱中查看</a>
      <a class="button" href="#cases/${encodeURIComponent(book.code)}">和另一本书比较</a></div></div></section>`;
}

export function researchCases(books, selected, dimensionId) {
  const [first, second] = selected;
  const dimension = comparisonDimension(dimensionId) || comparisonDimensions[0];
  const choices = book => books.map(other => `<option value="${esc(other.code)}"${book?.code===other.code?' selected':''}>
    ${esc(other.code+' · '+other.title)}</option>`).join('');
  const rows = [['类别','category'],['出版年份','year'],['出版社','publisher']];
  const comparison = !first || !second || first.code===second.code ? '<p>请选择两本不同的图书。</p>' :
    `<div class="public-compare-previews">${selected.map(book => `<figure class="book-cover">
      ${book.cover ? `<a href="${bookHref(book)}"><img src="${esc(book.cover.path)}" alt="${esc(book.title)}的封面"></a>`
        : '<p class="cover-pending">同版封面待核验</p>'}
      <figcaption><a href="${bookHref(book)}">${esc(book.title)}</a></figcaption></figure>`).join('')}</div>
    <div class="table"><table><thead><tr><th scope="col">比较项目</th>
      <th scope="col"><a href="${bookHref(first)}">${esc(first.title)}</a></th>
      <th scope="col"><a href="${bookHref(second)}">${esc(second.title)}</a></th></tr></thead><tbody>
      ${rows.map(([label,key]) => `<tr><th scope="row">${label}</th><td>${esc(first[key] || '未著录')}</td><td>${esc(second[key] || '未著录')}</td></tr>`).join('')}
      </tbody></table></div>`;
  return `<section class="panel"><h2>两书并排</h2>
    <div class="exhibition-controls"><label>样本一<select id="case-first">${choices(first)}</select></label>
    <label>样本二<select id="case-second">${choices(second)}</select></label></div>
    <label>比较维度<select id="case-dimension">${comparisonDimensions.map(item =>
      `<option value="${esc(item.id)}"${item.id === dimension.id ? ' selected' : ''}>${esc(item.title)}</option>`).join('')}</select></label>
    <p>${esc(dimension.observe)}</p><p class="muted">${esc(dimension.question)}</p>
    ${comparison}
    <a class="button primary" href="#workspace">在个人项目中进行比较</a>
  </section>`;
}
