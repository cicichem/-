import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { mergeAiSnapshot, aiTopics } from '../scripts/refresh-ai-demo.mjs';

const snapshot = JSON.parse(await readFile(new URL('../zhihu-search.json', import.meta.url), 'utf8'));
const ai = snapshot.items.filter(item => item.primaryTopic === '人工智能');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const bundle = await readFile(new URL('../' + html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1], import.meta.url), 'utf8');
const context = { je: {} };
vm.runInNewContext(bundle.slice(bundle.indexOf('function ZZPrimaryTopicLabel('), bundle.indexOf('function ke('))
  + bundle.slice(bundle.indexOf('var ZZTopicGroups='), bundle.indexOf('function Re(')), context);

test('AI topic has fifteen distinct genuine linked posts in five exclusive groups', () => {
  assert.equal(ai.length, 15);
  assert.equal(new Set(ai.map(item => item.id)).size, 15);
  assert.equal(new Set(ai.map(item => item.sourceUrl.split('?')[0])).size, 15);
  for (const topic of aiTopics) {
    const matches = ai.filter(item => context.Ie(item, topic.category, '人工智能'));
    assert.equal(matches.length, 3);
    for (const item of matches) {
      assert.equal(new URL(item.sourceUrl).hostname.endsWith('zhihu.com'), true);
      assert.equal(item.savedAt, undefined);
      assert.equal(context.Fe(item, 'UI设计'), false);
    }
  }
  assert.equal(snapshot.items.filter(item => context.Fe(item, 'UI设计')).length, 38);
  assert.equal(snapshot.items.filter(item => context.Fe(item, '组件设计')).length, 15);
  assert.equal(snapshot.items.filter(item => context.Fe(item, '人工智能')).length, 15);
  assert.equal(context.Le('组件设计', ai).reduce((sum, group) => sum + group.count, 0), 15);
});

test('reusing a snapshot replaces existing AI posts without accumulating duplicates', () => {
  const merged = mergeAiSnapshot(snapshot, ai);
  assert.equal(merged.items.length, snapshot.items.length);
  assert.equal(merged.topicCounts['UI设计'], 38);
  assert.equal(merged.topicCounts['人工智能'], 15);
});

test('incomplete or duplicate AI snapshots cannot be published', () => {
  assert.throws(() => mergeAiSnapshot(snapshot, ai.slice(1)), /需要/);
  const duplicate = structuredClone(ai);
  duplicate[1].sourceUrl = duplicate[0].sourceUrl;
  assert.throws(() => mergeAiSnapshot(snapshot, duplicate), /重复/);
  const invalid = structuredClone(ai);
  invalid[0].summary = '不完整';
  assert.throws(() => mergeAiSnapshot(snapshot, invalid), /总结/);
});
