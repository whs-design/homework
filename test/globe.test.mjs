import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globeData, supportedBooks } from '../public/globe-data.js';
import { demoCaseData } from '../public/cross-case-demo.js';

test('globe uses reviewed values and keeps pending records outside book counts', () => {
  const d = demoCaseData;
  const features = globeData(d, '跨页');
  const palette = features.find((f) => f.value === '红灰对比');
  assert.deepEqual(supportedBooks(palette), ['demo-a']);
  assert.equal(palette.books.get('demo-c')[0].pending, true);
  assert.equal(palette.books.get('demo-a')[0].assets[0].id, 'demo-a-跨页');
  assert.deepEqual(supportedBooks(features.find((f) => f.value === '图左文右')), ['demo-a', 'demo-b']);
  assert.deepEqual(globeData(d, '封面'), []);
  const updated = { ...d, reviewed: { ...d.reviewed, 'demo-a-layout': '复核修订版式' } };
  assert.deepEqual(supportedBooks(globeData(updated).find((f) => f.value === '复核修订版式')), ['demo-a']);
  const changed = {
    ...d,
    records: d.records.map((r) => (r.id === 'demo-var-layout' ? { ...r, version: 2 } : r)),
  };
  assert.equal(
    globeData(changed).some((f) => f.variable === '版式'),
    false,
  );
});

test('whole-book evidence, plate filters and confirmed interpretations stay within their scope', () => {
  const [book] = demoCaseData.books;
  const edition = {
    ...book,
    study: {
      ...book.study,
      sequence: [{ asset: 'demo-a-跨页', role: '章节转换' }],
      physical: [
        { key: 'paper', value: '实物取样纸', status: '实物确认', evidence: ['demo-a-目录'] },
        { key: 'foil', value: '未经确认的工艺', status: '待核验', evidence: ['demo-a-封面'] },
      ],
    },
  };
  const finding = {
    id: 'f',
    kind: 'finding',
    title: '已核对的主体表述',
    status: '已确认',
    books: [book.id],
    partyEvidence: '图注指出了行动主体',
    evidence: ['demo-a-layout', 'doc'],
  };
  const input = {
    ...demoCaseData,
    books: [edition, ...demoCaseData.books.slice(1)],
    records: [
      ...demoCaseData.records,
      { id: 'doc', kind: 'literature', title: '理论依据' },
      finding,
      { ...finding, id: 'hypothesis', status: '研究假设', title: '待验证阐释' },
      {
        id: 'mechanism',
        kind: 'atlasNode',
        title: '表述机制',
        layer: '视觉表达机制',
        status: '已确认',
        links: ['f', 'mechanism'],
      },
    ],
  };
  const whole = globeData(input);
  assert.ok(whole.some((f) => f.layer === 'publication' && f.value === '路线与空间'));
  assert.ok(whole.some((f) => f.layer === 'form' && f.value === '实物取样纸'));
  assert.ok(whole.some((f) => f.layer === 'narrative' && f.value === '章节转换'));
  assert.ok(!whole.some((f) => ['未经确认的工艺', '待验证阐释'].includes(f.value)));
  const feature = whole.find((f) => f.layer === 'expression' && f.value === finding.title);
  assert.deepEqual(supportedBooks(feature), [book.id]);
  assert.equal(feature.books.get(book.id)[0].literature[0].id, 'doc');
  assert.ok(globeData(input, '跨页').some((f) => f.value === '表述机制'));
  assert.ok(!globeData(input, '目录').some((f) => f.value === '表述机制'));
  assert.deepEqual(globeData({ books: [], records: [], reviewed: {} }), []);
});
