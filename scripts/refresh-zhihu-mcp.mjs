import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeSearchItem, searchTopics } from './zhihu-search.mjs';
import { summaryPrompt, parseSummaries } from './zhihu-summary.mjs';

const endpoint = 'https://developer.zhihu.com/api/mcp/v1';

export function createZhihuMcp(secret, fetcher = fetch) {
  if (!secret?.trim()) throw new Error('请先配置 ZHIHU_ACCESS_SECRET。');
  const headers = {
    Authorization: `Bearer ${secret.trim().replace(/^Bearer\s+/i, '')}`,
    'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
  };
  let requestId = 0;

  async function rpc(method, params, notification = false) {
    const id = ++requestId;
    let response;
    try {
      response = await fetcher(endpoint, {
        method: 'POST', redirect: 'error', headers,
        signal: AbortSignal.timeout(method === 'tools/call' && params.name === 'zhida' ? 120000 : 45000),
        body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(notification ? {} : { id }) }),
      });
    } catch { throw new Error('无法连接知乎 MCP，请检查网络连接。'); }
    if (!response.ok) throw new Error(`知乎 MCP 请求失败（HTTP ${response.status}）。`);
    const session = response.headers.get('Mcp-Session-Id');
    if (session) headers['Mcp-Session-Id'] = session;
    if (notification || response.status === 202) { await response.body?.cancel(); return {}; }
    let message;
    if ((response.headers.get('Content-Type') || '').includes('text/event-stream')) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (!message) {
          const { done, value } = await reader.read();
          buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
          let boundary;
          while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
            const event = buffer.slice(0, boundary.index);
            buffer = buffer.slice(boundary.index + boundary[0].length);
            const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
            if (!data) continue;
            const candidate = JSON.parse(data);
            if (candidate.id === id) { message = candidate; break; }
          }
          if (done) break;
        }
      } finally { await reader.cancel(); }
    } else { message = await response.json(); }
    if (!message || message.id !== id) throw new Error('知乎 MCP 返回了不完整的响应。');
    if (message.error) throw new Error(`知乎 MCP 协议错误（${Number(message.error.code)}）。`);
    return message.result;
  }

  return {
    async initialize() {
      const result = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'shizhi-demo-refresh', version: '1.0.0' } });
      headers['MCP-Protocol-Version'] = result.protocolVersion || '2025-03-26';
      await rpc('notifications/initialized', {}, true);
      const tools = await rpc('tools/list', {});
      if (!tools.tools?.some(tool => tool.name === 'zhihu_search')) throw new Error('知乎 MCP 未提供 zhihu_search 工具。');
    },
    async search(query, count = 10) {
      const result = await rpc('tools/call', { name: 'zhihu_search', arguments: { query, count } });
      if (result.isError) throw new Error('知乎搜索工具调用失败，请检查权限或额度。');
      const block = result.content?.find(item => item.type === 'text');
      let payload;
      try { payload = JSON.parse(block?.text || ''); } catch { throw new Error('知乎搜索结果格式不正确。'); }
      if (payload.code !== 0 || !Array.isArray(payload.data?.items)) {
        throw new Error(`知乎搜索未成功（业务码 ${Number(payload.code) || '未知'}），已停止更新。`);
      }
      return payload.data.items;
    },
    async summarize(items) {
      const result = await rpc('tools/call', { name: 'zhida', arguments: { model: 'zhida-fast-1p5', query: summaryPrompt(items) } });
      if (result.isError) throw new Error('知乎总结调用失败，已停止发布。');
      let payload;
      try { payload = JSON.parse(result.content?.find(item => item.type === 'text')?.text || ''); }
      catch { throw new Error('知乎总结响应格式不正确，已停止发布。'); }
      if (payload.code !== 0 || typeof payload.data?.text !== 'string') throw new Error('知乎总结未成功，请检查模型权限或额度。');
      return parseSummaries(payload.data.text, items);
    },
  };
}

export async function refreshMcpDemo({ secret, fetcher, output = path.resolve('public/zhihu-search.json'), topics = searchTopics } = {}) {
  const client = createZhihuMcp(secret, fetcher);
  await client.initialize();
  const items = new Map();
  const fetchedAt = Date.now();
  const topicCounts = {};
  for (const topic of topics) {
    let accepted = 0;
    const target = topic.count ?? Infinity;
    for (const query of [topic.query, ...(topic.fallbackQueries || [])]) {
      const results = await client.search(query, 10);
      for (const raw of results) {
        if (accepted >= target) break;
        const item = normalizeSearchItem({
          Title: raw.title, ContentText: raw.summary, Url: raw.url,
          ContentID: raw.content_id, ContentType: raw.content_type,
          VoteUpCount: raw.vote_up_count, CommentCount: raw.comment_count,
          EditTime: raw.edit_time, AuthorName: raw.author_name,
        }, topic.category, fetchedAt);
        if (!item || items.has(item.id)) continue;
        items.set(item.id, item);
        accepted++;
      }
      if (accepted >= target || !Number.isFinite(target)) break;
    }
    if (Number.isFinite(target) && accepted !== target) throw new Error(`${topic.category}仅取得 ${accepted} 条有效帖子，需要 ${target} 条。已停止发布，保留旧数据。`);
    topicCounts[topic.category] = accepted;
    console.log(`${topic.category}：获取 ${accepted} 条有效知乎内容。`);
  }
  if (!items.size) throw new Error('本次搜索没有取得有效帖子，未覆盖原有演示数据。');
  const summaries = await client.summarize([...items.values()]);
  for (const item of items.values()) {
    item.summary = summaries.get(item.id);
    item.analysisMethod = 'model';
    item.summaryBasis = 'search-excerpt';
  }
  console.log(`一句话总结已生成并校验：${summaries.size} 条。`);
  const snapshot = { version: 1, source: 'zhihu-search', fetchedAt, transport: 'mcp', topics, topicCounts, items: [...items.values()] };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(`${output}.tmp`, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  await rename(`${output}.tmp`, output);
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const result = await refreshMcpDemo({ secret: process.env.ZHIHU_ACCESS_SECRET, output: process.argv[2] ? path.resolve(process.argv[2]) : undefined });
    console.log(`演示样本已更新：${result.items.length} 条去重后的真实知乎帖子。`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
