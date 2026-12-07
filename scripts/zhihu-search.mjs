import { mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const searchTopics = [
  { category: '设计系统', count: 4, query: 'UI设计 设计系统 设计规范', fallbackQueries: ['UI设计 设计系统'] },
  { category: '组件设计', count: 15, query: 'UI设计 组件设计 按钮 表单', fallbackQueries: ['UI组件设计', 'UI设计 表单 按钮 组件库', '移动端 UI 组件'] },
  { category: '交互与动效', count: 9, query: 'UI设计 交互动效 微交互', fallbackQueries: ['UI交互动效设计', '界面设计 微交互'] },
  { category: '视觉设计', count: 10, query: 'UI设计 视觉设计 排版 配色', fallbackQueries: ['UI设计 字体 配色 布局', '界面视觉设计'] },
];

export function plainText(value) {
  return String(value || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\\[nr]/g, ' ').replace(/\s+/g, ' ').trim();
}

function count(value) { return Number.isInteger(value) && value >= 0 ? value : undefined; }

export function normalizeSearchItem(raw, category, fetchedAt) {
  const title = plainText(raw.Title);
  let url;
  try { url = new URL(raw.Url); } catch { return null; }
  if (!title || url.protocol !== 'https:' || url.username || url.password
    || !(url.hostname === 'zhihu.com' || url.hostname.endsWith('.zhihu.com'))) return null;
  const excerpt = plainText(raw.ContentText);
  const sentences = excerpt.match(/[^。！？!?]+[。！？!?]?/g) || [];
  let summary = '';
  for (const sentence of sentences) {
    summary += sentence;
    if (summary.length >= 55 || summary.length >= excerpt.length) break;
  }
  summary = (summary || excerpt).slice(0, 120);
  return {
    id: `zhihu-${raw.ContentType || 'content'}-${raw.ContentID || url.pathname}`,
    folder: 'zhihu-public-search', title, content: excerpt.slice(0, 1200),
    summary: summary || '该搜索结果未提供内容摘要，可打开知乎查看原文。',
    keywords: ['UI设计', category], themeId: 'work',
    importedAt: fetchedAt,
    publishedAt: Number(raw.EditTime) > 0 ? Number(raw.EditTime) * 1000 : undefined,
    voteupCount: count(raw.VoteUpCount), commentCount: count(raw.CommentCount),
    sourceUrl: url.toString(), authorName: plainText(raw.AuthorName),
    analysisMethod: 'search-excerpt', provenance: 'zhihu-search',
  };
}

export async function refreshSearch({ secret, fetcher = fetch, output = path.resolve('public/zhihu-search.json'), topics = searchTopics } = {}) {
  if (!secret?.trim()) throw new Error('未配置 ZHIHU_ACCESS_SECRET；尚未发起知乎搜索。');
  const items = new Map();
  const fetchedAt = Date.now();
  for (const topic of topics) {
    const url = new URL('https://developer.zhihu.com/api/v1/content/zhihu_search');
    url.searchParams.set('Query', topic.query); url.searchParams.set('Count', '10');
    let response;
    try {
      response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(25000), headers: {
        Authorization: `Bearer ${secret.trim()}`,
        'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
        'Content-Type': 'application/json',
      } });
    } catch { throw new Error('无法连接知乎搜索接口，请检查网络后重试。'); }
    if (!response.ok) throw new Error(`知乎搜索请求失败（HTTP ${response.status}），已停止后续请求。`);
    const payload = await response.json();
    if (payload?.Code !== 0) {
      const reason = payload?.Code === 20001 ? '鉴权失败，请核对 Access Secret' : payload?.Code === 30001 ? '触发频率限制' : '接口返回业务错误';
      throw new Error(`知乎搜索${reason}（${Number(payload?.Code) || '未知代码'}），已停止后续请求。`);
    }
    if (!Array.isArray(payload?.Data?.Items)) throw new Error('知乎搜索响应缺少 Data.Items。');
    for (const raw of payload.Data.Items) {
      const item = normalizeSearchItem(raw, topic.category, fetchedAt);
      if (!item) continue;
      const existing = items.get(item.id);
      if (existing) existing.keywords = [...new Set([...existing.keywords, ...item.keywords])];
      else items.set(item.id, item);
    }
    console.log(`${topic.category}：收到 ${payload.Data.Items.length} 条结果。`);
  }
  const snapshot = { version: 1, source: 'zhihu-search', fetchedAt, topics, items: [...items.values()] };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(`${output}.tmp`, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  await rename(`${output}.tmp`, output);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const snapshot = await refreshSearch({ secret: process.env.ZHIHU_ACCESS_SECRET });
    console.log(`公开搜索数据已更新：${snapshot.items.length} 条去重后的知乎内容。`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
