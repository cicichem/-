import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { demoTopics } from './demo-topics.mjs';
import { validateSummary } from './zhihu-summary.mjs';

export function validateDemo(snapshot) {
  if (snapshot.source !== 'zhihu-search' || !Array.isArray(snapshot.items)) throw new Error('真实知乎样本格式不完整。');
  const ids = new Set(), urls = new Set();
  for (const item of snapshot.items) {
    const parent = demoTopics.find(topic => topic.name === item.primaryTopic);
    if (!parent?.groups.some(group => group.name === item.subtopic)) throw new Error(`帖子分类不合法：${item.title}`);
    if (!item.keywords.includes(item.primaryTopic) || !item.keywords.includes(item.subtopic)) throw new Error('帖子缺少主题关键词。');
    const url = new URL(item.sourceUrl);
    if (url.protocol !== 'https:' || !(url.hostname === 'zhihu.com' || url.hostname.endsWith('.zhihu.com')) || url.username || url.password) throw new Error('帖子原文链接不合法。');
    url.search = ''; url.hash = '';
    if (ids.has(item.id) || urls.has(url.href)) throw new Error('样本中存在重复帖子。');
    ids.add(item.id); urls.add(url.href);
    if (!item.title || !item.content || !validateSummary(item.summary)) throw new Error(`帖子内容或一句话总结不完整：${item.title}`);
    if (item.provenance !== 'zhihu-search' || item.savedAt != null) throw new Error('公开搜索样本不能伪造个人收藏时间。');
  }
  for (const topic of demoTopics) {
    const items = snapshot.items.filter(item => item.primaryTopic === topic.name);
    if (items.length !== topic.count) throw new Error(`${topic.name}总数应为 ${topic.count} 条。`);
    for (const group of topic.groups) {
      if (items.filter(item => item.subtopic === group.name).length !== group.count) throw new Error(`${topic.name} / ${group.name}条数不符。`);
    }
  }
  if (snapshot.items.length !== demoTopics.reduce((sum, topic) => sum + topic.count, 0)) throw new Error('样本总条数不符。');
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const snapshot = validateDemo(JSON.parse(await readFile(path.resolve(process.argv[2] || 'zhihu-search.json'), 'utf8')));
    if (process.argv[3]) {
      const output = path.resolve(process.argv[3]);
      await mkdir(path.dirname(output), { recursive: true });
      await writeFile(output, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    }
    console.log(`已校验 ${snapshot.items.length} 篇真实帖子、5 个主题、25 个二级分类。`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
