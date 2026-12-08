import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createZhihuMcp } from './refresh-zhihu-mcp.mjs';
import { normalizeSearchItem } from './zhihu-search.mjs';
import { validateSummary } from './zhihu-summary.mjs';
import { demoTopics } from './demo-topics.mjs';
import { validateDemo } from './validate-demo.mjs';

export const aiTopics = [
  { category: 'AI工具', count: 3, query: 'ChatGPT AI工具 使用技巧', fallbackQueries: ['Claude DeepSeek AI工具 使用教程'] },
  { category: '提示词', count: 3, query: '提示词 提示工程 编写技巧', fallbackQueries: ['ChatGPT 提示词 方法'] },
  { category: 'AI绘画', count: 3, query: 'AI绘画 Midjourney Stable Diffusion 教程', fallbackQueries: ['AI绘画 文生图 入门'] },
  { category: '智能体', count: 3, query: 'AI智能体 Agent 工作流 入门', fallbackQueries: ['智能体 Dify Coze 教程'] },
  { category: '行业趋势', count: 3, query: '人工智能 行业趋势 大模型 发展', fallbackQueries: ['人工智能 产业发展 趋势'] },
];

export function mergeAiSnapshot(base, aiItems, fetchedAt = Date.now()) {
  const kept = base.items.filter(item => item.primaryTopic !== '人工智能' && !item.keywords.includes('人工智能'))
    .map(item => ({ ...item, keywords: item.keywords.filter(word => word !== '组件设计') }));
  const ids = new Set(kept.map(item => item.id));
  const urls = new Set(kept.map(item => item.sourceUrl?.split('?')[0]).filter(Boolean));
  const topicCounts = {};
  for (const topic of aiTopics) {
    const count = aiItems.filter(item => item.primaryTopic === '人工智能' && item.subtopic === topic.category).length;
    if (count !== topic.count) throw new Error(`${topic.category}需要 ${topic.count} 条真实帖子，实际 ${count} 条，已停止发布。`);
    topicCounts[topic.category] = count;
  }
  if (aiItems.length !== 15) throw new Error('人工智能帖子总数必须为 15，已停止发布。');
  for (const item of aiItems) {
    const url = item.sourceUrl?.split('?')[0];
    if (!url || ids.has(item.id) || urls.has(url)) throw new Error('帖子存在重复或缺少原文链接，已停止发布。');
    if (!item.keywords.includes('人工智能') || !item.keywords.includes(item.subtopic) || !validateSummary(item.summary)) throw new Error('帖子分类或一句话总结不完整，已停止发布。');
    ids.add(item.id); urls.add(url);
  }
  const parentCounts = {};
  for (const word of demoTopics.map(topic => topic.name)) {
    parentCounts[word] = [...kept, ...aiItems].filter(item => item.keywords.includes(word)).length;
  }
  return validateDemo({ ...base, fetchedAt, topicCounts: parentCounts, aiTopics, aiTopicCounts: topicCounts, items: [...kept, ...aiItems] });
}

export async function refreshAiDemo({ secret, output, baseline = path.resolve('zhihu-search.json'), client = createZhihuMcp(secret) }) {
  const base = JSON.parse(await readFile(baseline, 'utf8'));
  await client.initialize();
  const items = [];
  const ids = new Set(base.items.filter(item => item.primaryTopic !== '人工智能').map(item => item.id));
  const urls = new Set(base.items.filter(item => item.primaryTopic !== '人工智能').map(item => item.sourceUrl?.split('?')[0]));
  const fetchedAt = Date.now();
  for (const topic of aiTopics) {
    let accepted = 0;
    for (const query of [topic.query, ...topic.fallbackQueries]) {
      for (const raw of await client.search(query, 10)) {
        if (accepted >= topic.count) break;
        const item = normalizeSearchItem({ Title: raw.title, ContentText: raw.summary, Url: raw.url,
          ContentID: raw.content_id, ContentType: raw.content_type, VoteUpCount: raw.vote_up_count,
          CommentCount: raw.comment_count, EditTime: raw.edit_time, AuthorName: raw.author_name }, topic.category, fetchedAt);
        if (!item?.content || ids.has(item.id) || urls.has(item.sourceUrl.split('?')[0])) continue;
        Object.assign(item, { keywords: ['人工智能', topic.category], primaryTopic: '人工智能', subtopic: topic.category, themeId: 'ai' });
        ids.add(item.id); urls.add(item.sourceUrl.split('?')[0]);
        items.push(item); accepted++;
      }
      if (accepted === topic.count) break;
    }
    if (accepted !== topic.count) throw new Error(`${topic.category}有效帖子不足，已停止发布。`);
    console.log(`${topic.category}：${accepted} 条真实知乎帖子。`);
  }
  const summaries = new Map();
  for (let offset = 0; offset < items.length; offset += 3) {
    let batch;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { batch = await client.summarize(items.slice(offset, offset + 3)); break; }
      catch (error) { if (attempt === 2) throw error; }
    }
    for (const [id, summary] of batch) summaries.set(id, summary);
    console.log(`一句话总结：已完成 ${summaries.size}/15 条。`);
  }
  for (const item of items) Object.assign(item, { summary: summaries.get(item.id), analysisMethod: 'model', summaryBasis: 'search-excerpt' });
  const snapshot = mergeAiSnapshot(base, items, fetchedAt);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(`${output}.tmp`, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  await rename(`${output}.tmp`, output);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const output = path.resolve(process.argv[2] || 'zhihu-search.json');
    if (process.argv.includes('--reuse-existing')) {
      const base = JSON.parse(await readFile(path.resolve('zhihu-search.json'), 'utf8'));
      const snapshot = mergeAiSnapshot(base, base.items.filter(item => item.primaryTopic === '人工智能'), base.fetchedAt);
      await mkdir(path.dirname(output), { recursive: true });
      await writeFile(output, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
      console.log('已校验并发布真实知乎样本：人工智能 15 条，五个分类各 3 条。');
    } else await refreshAiDemo({ secret: process.env.ZHIHU_ACCESS_SECRET, output });
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
