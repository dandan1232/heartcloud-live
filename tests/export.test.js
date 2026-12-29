import assert from 'node:assert/strict';
import test from 'node:test';
import { classroomSnapshot, frequencyCsv } from '../src/lib/wordUtils.js';

test('两个课堂页分别导出，仅保留词语与汇总次数', () => {
  const rows = [
    { page_id: 'A', word: '好奇', id: 'private-id', device: 'private-device' },
    { page_id: 'B', word: '游戏', created_at: 'private-time' },
    { page_id: 'A', word: '快乐' },
    { page_id: 'A', word: '好奇' }
  ];
  const first = classroomSnapshot(rows, 'A');
  const second = classroomSnapshot(rows, 'B');
  const csv = frequencyCsv(first.words);
  assert.equal(first.total, 3);
  assert.equal(second.total, 1);
  assert.equal(frequencyCsv(second.words), '\uFEFF词语,次数\r\n游戏,1\r\n');
  rows.length = 0;
  assert.equal(csv, '\uFEFF词语,次数\r\n好奇,2\r\n快乐,1\r\n');
  assert.deepEqual(classroomSnapshot(rows, 'A'), { total: 0, words: [] });
});

test('尚未加载的页和无效内容不参与导出', () => {
  const rows = [{ page_id: 'A', word: '=1+1' }, { page_id: 'A', word: '' }, { word: '空页' }];
  assert.deepEqual(classroomSnapshot(rows, 'A').words, []);
  assert.deepEqual(classroomSnapshot(rows, null).words, []);
});
