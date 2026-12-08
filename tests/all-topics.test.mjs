import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { demoTopics } from '../scripts/demo-topics.mjs';
import { validateDemo } from '../scripts/validate-demo.mjs';

const snapshot = JSON.parse(await readFile(new URL('../zhihu-search.json', import.meta.url), 'utf8'));
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const bundle = await readFile(new URL('../' + html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1], import.meta.url), 'utf8');
const context = { je: {} };
vm.runInNewContext(bundle.slice(bundle.indexOf('function ZZPrimaryTopicLabel('), bundle.indexOf('function ke('))
  + bundle.slice(bundle.indexOf('var ZZTopicGroups='), bundle.indexOf('function Re(')), context);

test('all twenty-five categories have matching posts and partition each topic exactly', () => {
  validateDemo(snapshot);
  const selected = new Set();
  for (const topic of demoTopics) {
    const items = snapshot.items.filter(item => context.Fe(item, topic.name));
    assert.equal(items.length, topic.count);
    const groups = context.Le(topic.name, items);
    assert.equal(groups.length, 5);
    assert.equal(groups.reduce((sum, group) => sum + group.count, 0), topic.count);
    for (const group of topic.groups) {
      const matches = items.filter(item => context.Ie(item, group.name, topic.name));
      assert.equal(matches.length, group.count);
      assert.equal(matches.length > 0, true);
      for (const item of matches) {
        assert.equal(item.subtopic, group.name);
        assert.equal(selected.has(item.id), false);
        selected.add(item.id);
      }
    }
  }
  assert.equal(selected.size, 80);
});

test('existing topic links resolve to the correct canonical topic', () => {
  for (const [legacy,canonical] of [['组件设计','人工智能'],['视觉设计','摄影与影像'],['交互与动效','效率与成长'],['设计系统','心理与生活']]) {
    const oldIds = snapshot.items.filter(item => context.Fe(item, legacy)).map(item => item.id);
    const newIds = snapshot.items.filter(item => context.Fe(item, canonical)).map(item => item.id);
    assert.deepEqual(oldIds, newIds);
  }
});

test('publication rejects wrong categories, duplicate posts, missing links and fabricated saved times', () => {
  const invalid = structuredClone(snapshot);
  invalid.items[0].subtopic = '人像摄影';
  assert.throws(() => validateDemo(invalid), /分类/);
  const duplicate = structuredClone(snapshot);
  duplicate.items[1].sourceUrl = duplicate.items[0].sourceUrl;
  assert.throws(() => validateDemo(duplicate), /重复/);
  const noLink = structuredClone(snapshot);
  delete noLink.items[0].sourceUrl;
  assert.throws(() => validateDemo(noLink));
  const noSummary = structuredClone(snapshot);
  noSummary.items[0].summary = '';
  assert.throws(() => validateDemo(noSummary), /总结/);
  const fabricated = structuredClone(snapshot);
  fabricated.items[0].savedAt = Date.now();
  assert.throws(() => validateDemo(fabricated), /收藏时间/);
});
