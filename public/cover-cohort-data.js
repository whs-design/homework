export const dimensions = [
  { id: 'dominant', name: '主色系', value: b => b.families[0][0], label: v => '主色系 · ' + v },
  { id: 'secondary', name: '次色系', value: b => {
    const second = b.families[1];
    return second && second[1] * 10 >= b.pixels ? second[0] : null;
  }, label: v => '次色系 · ' + v },
  { id: 'tone', name: '明暗', value: b => b.bright * 2 >= b.pixels ? '亮像素占半数以上' :
    b.dark * 2 >= b.pixels ? '暗像素占半数以上' : '亮暗均未过半', label: v => v },
  { id: 'direction', name: '书名方向', value: book => book.direction, label: value => '主书名' + value },
  { id: 'ink', name: '书名字色', value: book => book.titleInk, label: value => value + '书名' },
  { id: 'lettering', name: '字形外观', value: b => b.lettering, label: v => v },
  { id: 'zone', name: '标题位置', value: b => b.titleZone, label: v => '书名居' + v },
  { id: 'image', name: '图像样式', value: b => b.visualStyle, label: v => v },
  { id: 'motif', name: '画面元素', value: b => b.motifs, label: v => v },
  { id: 'figures', name: '人物辨识', value: book => {
    if (!book.people || book.people === '人物待核') return null;
    return book.people === '未辨见人物' ? book.people : '封面可辨人物';
  }, label: value => value },
  { id: 'portrayal', name: '人物呈现', value: book => {
    return ['未辨见人物','人物待核'].includes(book.people) ? null : book.people;
  }, label: value => value },
];

// Feature IDs include the dimension so the same term can occur on different axes.
export function coverCohort(books, threshold) {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) throw new RangeError('红色面积阈值须在 0–100 之间');
  const measured = books.filter(b => Number.isFinite(b.red) && b.pixels > 0);
  const matched = measured.filter(b => 100 * b.red >= threshold * b.pixels);
  const ids = new Set(matched.map(b => b.id));
  const others = measured.filter(b => !ids.has(b.id));
  const features = [];
  for (const dimension of dimensions) {
    const values = new Map();
    for (const book of measured) {
      const entry = dimension.value(book);
      for (const value of new Set(Array.isArray(entry) ? entry : [entry])) {
        if (!value) continue;
        if (!values.has(value)) values.set(value, {
          id: dimension.id + '/' + value, dimension: dimension.id, label: dimension.label(value),
          members: [], others: []
        });
        const feature = values.get(value);
        (ids.has(book.id) ? feature.members : feature.others).push(book.id);
      }
    }
    features.push(...[...values.values()].filter(feature => feature.members.length));
  }
  return { matched, others, features, measured: measured.length };
}
