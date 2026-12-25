import { bookAttribute, groupFields, layers } from './atlas-data.js';
import { compareCases, codeDimension } from './cross-case-data.js';
import { physicalFields } from './book-study.js';

export const globeLayers = [
  { id: 'publication', label: '出版属性', color: '#aaccdf' },
  { id: 'form', label: '视觉形式', color: '#ffa698' },
  { id: 'narrative', label: '视觉叙事', color: '#f5ce83' },
  { id: 'expression', label: '形象表达', color: '#ddbae8' },
];

function layerFor(manual) {
  if (/出版体裁|出版定位|主题分类|目标受众|目标读者|版本标签/.test(manual.name)) return 'publication';
  if (/政党形象|形象表达|理想信念|人民立场|组织行动|历史传承/.test(manual.name)) return 'expression';
  if (
    ['text', 'figures', 'narrative', 'subject'].includes(codeDimension(manual)) ||
    /叙事|历史见证|情感表达|人物|行动主体|符号表征/.test(manual.name)
  )
    return 'narrative';
  return 'form';
}

// Parts scope page evidence. Bibliographic attributes apply to the whole edition.
export function globeData(input, part = '') {
  const { books, records, reviewed } = input;
  const result = compareCases(input, { ids: books.map((b) => b.id), part });
  const { byId } = result;
  const bookIds = new Set(books.map((b) => b.id));
  const features = new Map();
  function add(layer, variable, field, value, book, ref) {
    if (!value || !bookIds.has(book)) return;
    const id = JSON.stringify([field, String(value)]);
    if (!features.has(id)) features.set(id, { id, layer, variable, value: String(value), books: new Map() });
    const links = features.get(id).books;
    if (!links.has(book)) links.set(book, []);
    links.get(book).push(ref);
  }
  const matchingAssets = (ids) =>
    (ids || [])
      .map((id) => byId.get(id))
      .filter((a) => a?.kind === 'asset' && (!part || a.category === part));
  const references = (ids) => (ids || []).map((id) => byId.get(id)).filter((r) => r?.kind === 'literature');
  if (!part)
    for (const book of books) {
      for (const [key, label] of groupFields) {
        add('publication', label, 'attr:' + key, bookAttribute(book, key), book.id, {
          type: '书目著录',
          note: book.study?.profile?.basis || '',
          assets: [],
        });
      }
      if (input.publicExhibition) {
        add('publication', '出版社', 'attr:publisher', book.publisher, book.id, {
          type: '书目著录', assets: [],
        });
      }
      for (const [key, label] of [
        ['editorial', '编辑定位'],
        ['task', '叙事任务'],
      ]) {
        add(
          key === 'task' ? 'narrative' : 'publication',
          label,
          'profile:' + key,
          book.study?.profile?.[key],
          book.id,
          { type: '书目著录', assets: [] },
        );
      }
    }
  for (const book of books)
    for (const item of book.study?.physical || []) {
      if (!['实物确认', '文献确认'].includes(item.status)) continue;
      const assets = matchingAssets(item.evidence).filter((a) => a.book === book.id);
      if (part && !assets.length) continue;
      const label = physicalFields.find(([key]) => key === item.key)?.[1] || item.key;
      add('form', label, 'physical:' + item.key, item.value, book.id, {
        type: item.status,
        assets,
        literature: references(item.evidence),
      });
    }
  for (const book of books)
    for (const page of book.study?.sequence || []) {
      const assets = matchingAssets([page.asset]).filter((a) => a.book === book.id);
      if (assets.length)
        add('narrative', '正文取样角色', 'sequence:role', page.role, book.id, {
          type: '取样著录',
          note: page.alignment,
          assets,
        });
    }
  for (const feature of result.features) {
    const layer = layerFor(feature.manual);
    for (const link of feature.links)
      for (const [state, ids] of [
        ['已复核', link.confirmed],
        ['待复核', link.pending],
      ]) {
        for (const id of ids) {
          const row = byId.get(id);
          add(layer, feature.manual.name, feature.manual.id, feature.value, link.book, {
            type: state,
            pending: state === '待复核',
            note: row.basis,
            locator: row.unitLabel,
            assets: matchingAssets(row.assets),
            record: id,
          });
        }
      }
  }
  // Use only explicit research links. A colour or design value alone never creates an interpretation.
  const confirmed = records.filter(
    (r) =>
      r.status === '已确认' &&
      !r.mergedInto &&
      ((r.kind === 'atlasNode' && [layers[5], layers[6]].includes(r.layer)) ||
        (r.kind === 'finding' && r.partyEvidence)),
  );
  for (const node of confirmed) {
    const sources = new Set();
    const cites = new Set();
    function follow(id) {
      if (sources.has(id)) return;
      sources.add(id);
      const r = byId.get(id);
      if (!r) return;
      if (['asset', 'book', 'literature'].includes(r.kind)) cites.add(r);
      if (r.kind === 'coding' && r.phase === '正式编码' && Object.hasOwn(reviewed, r.id))
        (r.assets || []).forEach(follow);
      if (['finding', 'atlasNode'].includes(r.kind) && r.status === '已确认' && !r.mergedInto) {
        [...(r.books || []), ...(r.links || []), ...(r.evidence || [])].forEach(follow);
      }
    }
    follow(node.id);
    const assets = [...cites].filter((r) => r.kind === 'asset' && (!part || r.category === part));
    const linkedBooks = new Set(assets.map((a) => a.book));
    if (!part) for (const r of cites) if (r.kind === 'book') linkedBooks.add(r.id);
    for (const book of linkedBooks)
      add(
        node.layer === layers[5] ? 'narrative' : 'expression',
        node.layer || '研究发现',
        node.id,
        node.title,
        book,
        {
          type: '已确认阐释',
          note: node.partyEvidence || node.description,
          record: node.id,
          assets: assets.filter((a) => a.book === book),
          literature: [...cites].filter((r) => r.kind === 'literature'),
        },
      );
  }
  return [...features.values()];
}

export function supportedBooks(feature) {
  return [...feature.books].filter(([, refs]) => refs.some((ref) => !ref.pending)).map(([id]) => id);
}
