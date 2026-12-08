import { test } from 'node:test';
import assert from 'node:assert/strict';
import { books, band, coverCSV } from '../public/cover-study-data.js';
import { coverCohort, dimensions } from '../public/cover-cohort-data.js';

test('exhibition group counts and GPT export match the cited cover measurements', () => {
  assert.equal(books.length, 17);
  assert.equal(new Set(books.map(b => b.sha256)).size, 17);
  assert.deepEqual(['至少一半','一成至不足一半','不足一成'].map(v => books.filter(b => band(b) === v).length), [5,3,9]);
  assert.equal(books.filter(b => b.direction === '竖排').length, 13);
  assert.deepEqual(books.filter(b => b.people === '行进队列').map(b => b.no), [1,2,407]);
  for (const book of books) {
    assert.match(book.sha256, /^[a-f0-9]{64}$/);
    assert.equal(book.pixels, book.width * book.height);
    assert.ok(book.red >= 0 && book.red <= book.pixels);
    assert.equal(book.src, '/api/cover-study/plates/' + book.id + '.jpg');
    assert.match(book.url, /^https:\/\//);
  }
  const rows=coverCSV().trim().split('\r\n');
  assert.equal(rows.length, 18);
  assert.match(rows[0], /图像SHA256/);
  for (const book of books) assert.ok(rows.some(row=>row.includes(book.sha256)&&row.includes(book.url)));
});

test('one threshold selects books and all their observed associations using unrounded pixel counts', () => {
  const q = coverCohort(books,50);
  assert.deepEqual(q.matched.map(b => b.no), [1,9,307,407,506]);
  assert.equal(q.others.length, 12);
  const feature = id => q.features.find(f => f.id === id);
  assert.equal(feature('zone/上部').members.length, 5);
  assert.equal(feature('zone/上部').others.length, 7);
  assert.equal(feature('figures/封面可辨人物').members.length, 4);
  assert.ok(!feature('figures/封面可辨人物').members.includes('b307'));
  assert.ok(feature('motif/星形').members.includes('b407'));
  assert.ok(feature('motif/路线地图').members.includes('b407'));
  assert.equal(dimensions.length, 11);
  assert.equal(coverCohort(books,0).features.length, 61);
  assert.equal(coverCohort(books,100).matched.length, 0);
  const exact = {...books[0], red:500, pixels:1000};
  const near = {...books[1], red:4999, pixels:10000};
  assert.deepEqual(coverCohort([exact,near],50).matched, [exact]);
});
