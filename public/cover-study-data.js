import { catalog, sections } from './cover-study-catalog.js';
import { plates } from './cover-study-plates.js';

export const books = catalog.map(book => ({ ...book, ...plates[book.id], src: '/api/cover-study/plates/' + book.id + '.jpg' }));
export const percent = book => (100 * book.red / book.pixels).toFixed(1) + '%';
export function band(book) {
  if (book.red * 2 >= book.pixels) return '至少一半';
  if (book.red * 10 >= book.pixels) return '一成至不足一半';
  return '不足一成';
}
export function coverCSV() {
  const rows = [
    ['书名','责任者','出版者','书展著录年','书展主题','红色像素','总像素','红色百分比','红色面积组','颜色说明（AI初标）','主标题方向（AI初标）','标题依据','人物呈现（AI初标）','人物依据','前三色箱均色','书展','封面原图','图像SHA256','主书名字色（AI初标）','字形外观（AI初标）','书名位置（AI初标）','画面元素（AI初标）','第一色系','第一色系像素','第二色系','第二色系像素','亮像素','暗像素','图像样式（AI初标）'],
    ...books.map(b => [b.title, b.author, b.press, b.year, sections[b.section], b.red, b.pixels, percent(b), band(b),
      b.colorNote, b.direction, b.typeNote, b.people, b.peopleNote, b.palette.map(p => p.hex).join(' / '),
      b.source, b.url, b.sha256, b.titleInk, b.lettering, b.titleZone, b.motifs.join(' / '),
      ...b.families[0], ...(b.families[1] || ['',0]), b.bright, b.dark, b.visualStyle])
  ];
  return '\uFEFF' + rows.map(row => row.map(value => '"' + String(value).replaceAll('"','""') + '"').join(',')).join('\r\n') + '\r\n';
}
