export const THEMES = [
  { id: 'ai', name: 'AI 与技术', color: '#1769e8', soft: '#edf4ff' },
  { id: 'learn', name: '学习与成长', color: '#168778', soft: '#eaf7f3' },
  { id: 'work', name: '工作与表达', color: '#a46c21', soft: '#fff6e7' },
  { id: 'other', name: '其他主题', color: '#738198', soft: '#eef1f5' },
];

const DICTIONARY = [
  ['智能体', 'ai', ['智能体', 'agent']],
  ['大语言模型', 'ai', ['大语言模型', 'llm', '大模型']],
  ['检索增强', 'ai', ['检索增强', 'rag', '向量检索']],
  ['提示词', 'ai', ['提示词', 'prompt']],
  ['自动化', 'ai', ['自动化', '工作流', 'workflow']],
  ['模型评估', 'ai', ['模型评估', '测试集', '准确率']],
  ['知识管理', 'learn', ['知识管理', '知识库', '笔记系统', '知识网络']],
  ['深度阅读', 'learn', ['深度阅读', '精读', '读书', '长文']],
  ['输出练习', 'learn', ['输出练习', '主动回忆', '用自己的话', '费曼']],
  ['时间管理', 'learn', ['时间管理', '时间块', '番茄钟']],
  ['注意力', 'learn', ['注意力', '专注', '分心']],
  ['复盘', 'learn', ['复盘', '间隔重复', '回顾']],
  ['沟通表达', 'work', ['沟通表达', '沟通', '表达', '反馈']],
  ['职业规划', 'work', ['职业规划', '职业', '转行', '求职']],
  ['产品设计', 'work', ['产品设计', '原型', '功能设计']],
  ['用户研究', 'work', ['用户研究', '访谈', '用户需求']],
  ['项目管理', 'work', ['项目管理', '里程碑', '协作', '交付']],
  ['写作', 'work', ['写作', '文章结构', '写文章']],
];

export function analyze(item) {
  const body = `${item.title}\n${item.content}`.toLowerCase();
  const ranked = DICTIONARY.map(([word, theme, synonyms], order) => {
    const title = item.title.toLowerCase();
    const score = synonyms.reduce((total, term) => {
      const lower = term.toLowerCase();
      return total + (body.split(lower).length - 1) + (title.includes(lower) ? 2 : 0);
    }, 0);
    return { word, theme, score, order };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score || a.order - b.order);
  const themes = new Map();
  for (const entry of ranked) themes.set(entry.theme, (themes.get(entry.theme) || 0) + entry.score);
  const themeId = [...themes].sort((a, b) => b[1] - a[1])[0]?.[0] || 'other';
  const first = item.content.trim().split(/[。！？\n]/).find((part) => part.trim()) || '这条示例暂无可提炼的内容';
  const summary = first.length > 96 ? `${first.slice(0, 96)}…` : `${first}。`;
  return { ...item, summary, themeId, keywords: ranked.slice(0, 5).map((entry) => entry.word) };
}

export function aggregate(items) {
  const counts = new Map();
  for (const item of items) for (const word of new Set(item.keywords)) counts.set(word, (counts.get(word) || 0) + 1);
  return [...counts].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'zh-CN'));
}

export function filterItems(items, { folder = 'all', query = '', theme = '', keyword = '' } = {}) {
  const needle = query.trim().toLowerCase();
  return items.filter((item) => (folder === 'all' || folder === 'recent' || item.folder === folder)
    && (!theme || item.themeId === theme)
    && (!keyword || item.keywords.includes(keyword))
    && (!needle || `${item.title} ${item.content} ${item.keywords.join(' ')}`.toLowerCase().includes(needle)));
}
