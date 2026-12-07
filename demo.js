import { THEMES, analyze, aggregate, filterItems } from './analysis.js';
import { SEED, ADDITIONS, FOLDERS } from './data.js';

const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const STORAGE_KEY = 'shizhi-judge-demo-v1';
const DEMO_ALL = new Map([...SEED, ...ADDITIONS].map((item) => [item.id, item]));
let ALL = new Map(DEMO_ALL);
const THEME_MAP = new Map(THEMES.map((theme) => [theme.id, theme]));
const FOLDER_MAP = new Map(FOLDERS.map((folder) => [folder.id, folder]));
let activeFolders = FOLDERS;
let mode = 'demo';
let backendSession = null;
let backendAvailable = false;
let nextSyncOffset = null;
let syncFolderId = '';
let isSyncing = false;
const initialEvent = () => ({ type: 'initial', at: Date.now(), count: SEED.length });
let ids = SEED.map((item) => item.id);
let events = [initialEvent()];
let localSaveAvailable = true;
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (Array.isArray(saved?.ids) && saved.ids.length <= ALL.size && new Set(saved.ids).size === saved.ids.length
    && saved.ids.every((id) => ALL.has(id)) && SEED.every((item) => saved.ids.includes(item.id))) {
    ids = saved.ids;
    if (Array.isArray(saved.events)) events = saved.events.filter((event) => ['initial', 'add', 'analyze', 'open'].includes(event?.type)
      && Number.isFinite(event.at) && (!event.id || ALL.has(event.id))).slice(0, 5);
    if (!events.length) events = [initialEvent()];
  }
} catch { localSaveAvailable = false; }

let items = ids.map((id) => analyze(ALL.get(id)));
let folder = 'all';
let query = '';
let theme = '';
let keyword = '';
let sort = 'newest';
let selectedAddition = '';
let newItemId = '';
let toastTimer;

function persist() {
  if (mode !== 'demo') return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ids, events })); }
  catch { localSaveAvailable = false; }
}
function log(event) {
  events.unshift({ ...event, at: Date.now() });
  events = events.slice(0, 5);
  persist();
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4000);
}
function openDialog(id) {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  $(id).showModal();
}
function titleForFolder() { return folder === 'all' ? '全部收藏' : folder === 'recent' ? '最近加入' : FOLDER_MAP.get(folder)?.name || '全部收藏'; }
function baseItems() { return filterItems(items, { folder }); }
function renderNavigation() {
  $('#all-count').textContent = String(items.length);
  $('#recent-count').textContent = String(items.length);
  $('#folder-nav').innerHTML = activeFolders.map((entry) => `<button class="folder-item ${folder === entry.id ? 'active' : ''}" data-folder="${esc(entry.id)}" aria-pressed="${folder === entry.id}"><span class="folder-icon" data-palette="${mode === 'demo' ? entry.id : 'ai'}" aria-hidden="true"></span>${esc(entry.name)}<span class="nav-count">${items.filter((item) => item.folder === entry.id).length}</span></button>`).join('');
  for (const button of document.querySelectorAll('.main-nav [data-folder]')) {
    button.classList.toggle('active', button.dataset.folder === folder);
    button.setAttribute('aria-pressed', String(button.dataset.folder === folder));
  }
  $('#breadcrumb').textContent = titleForFolder();
  $('#collection-heading').textContent = titleForFolder();
}
function renderOverview() {
  const base = baseItems();
  const words = aggregate(base);
  $('#total-count').textContent = String(base.length);
  $('#keyword-count').textContent = String(words.length);
  $('#keyword-cloud').innerHTML = words.slice(0, 12).map((entry, index) => `<button class="keyword-pill ${entry.word === keyword ? 'selected' : ''}" data-keyword="${esc(entry.word)}" data-level="${index < 2 ? 'high' : index < 6 ? 'medium' : 'low'}" aria-pressed="${entry.word === keyword}" aria-label="${esc(entry.word)}，关联 ${entry.count} 条收藏"><span>${esc(entry.word)}</span><b>${entry.count}</b></button>`).join('');
  $('#theme-filters').innerHTML = [{ id: '', name: '全部主题' }, ...THEMES.filter((entry) => base.some((item) => item.themeId === entry.id))].map((entry) => `<button class="theme-filter ${theme === entry.id ? 'active' : ''}" data-theme="${entry.id}" aria-pressed="${theme === entry.id}">${entry.name}</button>`).join('');
  $('#theme-chart').innerHTML = THEMES.filter((entry) => base.some((item) => item.themeId === entry.id)).map((entry) => {
    const count = base.filter((item) => item.themeId === entry.id).length;
    const percent = Math.round(count / Math.max(base.length, 1) * 100);
    return `<div class="chart-row"><div class="chart-label"><button data-theme="${entry.id}" aria-label="查看${entry.name}，${count}条收藏">${entry.name}</button><span>${count} 条 / ${percent}%</span></div><svg class="chart-track" role="img" aria-label="${entry.name}占${percent}%" viewBox="0 0 100 6" preserveAspectRatio="none"><rect class="chart-track-bg" width="100" height="6" rx="3"/><rect class="chart-fill" data-palette="${entry.id}" width="${percent}" height="6" rx="3"/></svg></div>`;
  }).join('');
}
function renderArticles() {
  const filtered = filterItems(items, { folder, query, theme, keyword }).slice();
  filtered.sort(sort === 'title' ? (a, b) => a.title.localeCompare(b.title, 'zh-CN')
    : sort === 'keywords' ? (a, b) => b.keywords.length - a.keywords.length || ids.indexOf(b.id) - ids.indexOf(a.id)
      : (a, b) => ids.indexOf(b.id) - ids.indexOf(a.id));
  $('#results-count').textContent = `${filtered.length} 条`;
  $('#empty-state').hidden = filtered.length > 0;
  $('#article-list').hidden = filtered.length === 0;
  $('#active-filter').hidden = !keyword;
  $('#active-filter').innerHTML = keyword ? `<span>正在查看</span><button data-clear-keyword aria-label="清除关键词${esc(keyword)}筛选">${esc(keyword)} <span aria-hidden="true">×</span></button>` : '';
  $('#article-list').innerHTML = filtered.map((item) => {
    const sourceFolder = FOLDER_MAP.get(item.folder) || { id: 'ai', name: '知乎收藏' };
    const mainTheme = THEME_MAP.get(item.themeId) || THEME_MAP.get('other');
    const itemLabel = mode === 'personal' ? (item.analysisMethod === 'model' ? '模型提炼 / 基于摘要' : '规则提炼 / 基于摘要') : item.id.startsWith('extra-') ? '本次新增样例' : '示例收藏';
    return `<article class="article-row ${item.id === newItemId ? 'new-item' : ''}" data-item-id="${esc(item.id)}"><div class="article-topline"><span class="folder-label"><i class="folder-dot" data-palette="${mode === 'demo' ? sourceFolder.id : 'ai'}" aria-hidden="true"></i>${esc(sourceFolder.name)}</span><span class="item-separator" aria-hidden="true">/</span><span>${itemLabel}</span></div><button class="article-title" data-open="${esc(item.id)}">${esc(item.title)}</button><p class="article-summary">${esc(item.summary)}</p><div class="article-bottom"><div class="article-tags">${item.keywords.slice(0, 4).map((word) => `<button class="article-tag" data-keyword="${esc(word)}" aria-label="筛选关键词${esc(word)}">${esc(word)}</button>`).join('')}</div><span class="article-theme" data-palette="${mainTheme.id}">${mainTheme.name}</span></div></article>`;
  }).join('');
}
function renderActivity() {
  $('#activity-list').innerHTML = events.map((event) => {
    const sourceItem = ALL.get(event.id);
    const at = new Date(event.at);
    const time = at.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    const title = event.type === 'initial' ? '完成示例整理' : event.type === 'sync' ? '知乎收藏已同步' : event.type === 'add' ? '新样例已加入并整理' : event.type === 'open' ? '打开了一条收藏' : '重新整理收藏库';
    const detail = event.type === 'sync' ? `${event.count} 条内容已保存到个人空间。` : event.type === 'initial' ? '12 条虚构样例已完成关键词与主题识别。'
      : sourceItem ? sourceItem.title : `${items.length} 条收藏的关键词和主题已更新。`;
    return `<li><strong>${title}</strong><p>${esc(detail)}</p><time datetime="${at.toISOString()}">${time}</time></li>`;
  }).join('');
}
function render() { renderNavigation(); renderOverview(); renderArticles(); renderActivity(); }
function clearFilters() {
  query = ''; keyword = ''; theme = ''; $('#search').value = ''; render();
}
function showDetails(id) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  $('#detail-title').textContent = item.title;
  $('#detail-meta').textContent = `${FOLDER_MAP.get(item.folder)?.name || '知乎收藏'} / ${THEME_MAP.get(item.themeId)?.name || '其他主题'}`;
  $('#detail-summary').textContent = item.summary;
  $('#detail-keywords').innerHTML = item.keywords.map((word) => `<span>${esc(word)}</span>`).join('');
  $('#detail-content').innerHTML = item.content.split('\n').map((line) => `<p>${esc(line)}</p>`).join('');
  $('#detail-search').href = mode === 'personal' && item.sourceUrl ? item.sourceUrl : `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(item.title)}`;
  $('#detail-search').textContent = mode === 'personal' ? '打开知乎原文' : '在知乎搜索同主题';
  $('#detail-original-heading').textContent = mode === 'personal' ? '知乎接口返回的摘要' : '原始示例文案';
  $('#detail-note').textContent = mode === 'personal' ? `本条基于标题与接口摘要整理，未获取文章全文。分析方式：${item.analysisMethod === 'model' ? '知乎直答模型' : '规则提炼'}。` : '摘要取自首句，关键词与主题由本地词典规则识别。本示例未调用大模型，也未读取知乎账号。';
  $('#detail-kind').textContent = mode === 'personal' ? '我的知乎收藏' : '虚构示例内容';
  log({ type: 'open', id });
  renderActivity();
  openDialog('#detail-dialog');
}
function renderAdditionOptions() {
  $('#addition-options').innerHTML = ADDITIONS.map((item) => {
    const added = ids.includes(item.id);
    return `<button class="addition-option ${selectedAddition === item.id ? 'selected' : ''}" data-addition="${item.id}" aria-pressed="${selectedAddition === item.id}" ${added ? 'disabled' : ''}><strong>${esc(item.title)}</strong><span>${FOLDER_MAP.get(item.folder).name}${added ? ' / 已加入' : ' / 新的虚构样例'}</span></button>`;
  }).join('');
  $('#confirm-add').disabled = !selectedAddition;
  $('#addition-message').textContent = selectedAddition ? '加入后将更新关键词、主题分布与整理记录。' : '三条新增样例都已体验。重置示例后，可以再来一次。';
}
function showAddDialog() {
  selectedAddition = ADDITIONS.find((item) => !ids.includes(item.id))?.id || '';
  renderAdditionOptions();
  openDialog('#add-dialog');
}

document.addEventListener('click', (event) => {
  const close = event.target.closest('[data-close]');
  if (close) return document.getElementById(close.dataset.close)?.close();
  const folderButton = event.target.closest('[data-folder]');
  if (folderButton) {
    folder = folderButton.dataset.folder; query = ''; theme = ''; keyword = ''; $('#search').value = '';
    sort = 'newest'; $('#sort').value = sort; render();
    $('#sidebar').classList.remove('open'); $('#mobile-menu').setAttribute('aria-expanded', 'false');
    return;
  }
  const keywordButton = event.target.closest('[data-keyword]');
  if (keywordButton) { keyword = keyword === keywordButton.dataset.keyword ? '' : keywordButton.dataset.keyword; render(); return; }
  if (event.target.closest('[data-clear-keyword]')) { keyword = ''; render(); return; }
  const themeButton = event.target.closest('[data-theme]');
  if (themeButton) { theme = theme === themeButton.dataset.theme ? '' : themeButton.dataset.theme; render(); return; }
  const openButton = event.target.closest('[data-open]');
  if (openButton) { showDetails(openButton.dataset.open); return; }
  const additionButton = event.target.closest('[data-addition]');
  if (additionButton && !additionButton.disabled) { selectedAddition = additionButton.dataset.addition; renderAdditionOptions(); }
});
$('#search').addEventListener('input', (event) => { query = event.target.value; renderArticles(); });
$('#sort').addEventListener('change', (event) => { sort = event.target.value; renderArticles(); });
$('#clear-filters').addEventListener('click', clearFilters);
$('#add-button').addEventListener('click', showAddDialog);
$('#try-button').addEventListener('click', showAddDialog);
$('#confirm-add').addEventListener('click', async () => {
  if (!ALL.has(selectedAddition) || ids.includes(selectedAddition)) return;
  const selected = selectedAddition;
  ids.push(selected);
  items = ids.map((id) => analyze(ALL.get(id)));
  log({ type: 'add', id: selected });
  folder = 'all'; query = ''; keyword = ''; theme = ''; sort = 'newest';
  $('#search').value = ''; $('#sort').value = sort; newItemId = selected;
  $('#add-dialog').close(); render();
  $('#analysis-status').textContent = `新增 1 条，已更新 ${items.length} 条收藏`;
  toast('新样例已加入，关键词与主题分布已更新');
  await refreshDemoAnalysis();
});
$('#analyze-button').addEventListener('click', async () => {
  if (mode === 'personal') { await syncPersonal('0', true); return; }
  $('#analyze-button').disabled = true;
  $('#analysis-status').textContent = '正在整理本地示例…';
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  await refreshDemoAnalysis(); log({ type: 'analyze' }); render();
  $('#analyze-button').disabled = false; toast('已重新整理全部示例');
});
$('#about-button').addEventListener('click', () => openDialog('#about-dialog'));
$('#connect-account').addEventListener('click', () => { openDialog('#account-dialog'); loadSession(); });
$('#reset-button').addEventListener('click', () => openDialog('#reset-dialog'));
$('#confirm-reset').addEventListener('click', () => {
  if (mode !== 'demo') return;
  ids = SEED.map((item) => item.id); items = ids.map((id) => analyze(ALL.get(id))); events = [initialEvent()];
  folder = 'all'; sort = 'newest'; newItemId = ''; $('#sort').value = sort; persist(); clearFilters();
  $('#reset-dialog').close(); $('#analysis-status').textContent = '已恢复初始示例整理结果'; toast('已恢复 12 条初始样例');
});
$('#mobile-menu').addEventListener('click', () => { $('#sidebar').classList.toggle('open'); $('#mobile-menu').setAttribute('aria-expanded', String($('#sidebar').classList.contains('open'))); });
$('#mobile-close').addEventListener('click', () => { $('#sidebar').classList.remove('open'); $('#mobile-menu').setAttribute('aria-expanded', 'false'); $('#mobile-menu').focus(); });
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { event.preventDefault(); $('#search').focus(); }
  if (event.key === 'Escape') { $('#sidebar').classList.remove('open'); $('#mobile-menu').setAttribute('aria-expanded', 'false'); }
});
render();
if (!localSaveAvailable) $('#analysis-status').textContent = '当前浏览器不支持保存，刷新后恢复示例';

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(backendSession?.csrfToken ? { 'X-CSRF-Token': backendSession.csrfToken } : {}), ...options.headers } });
  const payload = await response.json();
  if (!response.ok || !payload.ok) throw new Error(payload.error?.message || '请求未完成，请稍后重试。');
  return payload;
}
async function refreshDemoAnalysis() {
  if (mode !== 'demo') return;
  try {
    const payload = await api('/api/demo/analyze', { method: 'POST', body: JSON.stringify({ ids }) });
    if (mode !== 'demo') return;
    items = payload.items; render();
    $('#analysis-status').textContent = `服务端已整理 ${items.length} 条示例 / 规则提炼`;
    $('#analysis-method-label').textContent = '服务端规则提炼演示';
    backendAvailable = true;
  } catch {
    items = ids.map((id) => analyze(ALL.get(id))); render();
    $('#analysis-status').textContent = '后端暂不可用，当前使用本地规则';
    $('#analysis-method-label').textContent = '本地规则提炼演示';
  }
}
async function loadSession() {
  try {
    backendSession = await api('/api/session'); backendAvailable = true;
    $('#workspace-login').href = backendSession.signInUrl;
    if (backendSession.linked && backendSession.profile?.available) {
      const profile = backendSession.profile;
      $('#account-avatar-name').textContent = profile.name || '个人中心';
      if (profile.avatarUrl) {
        const avatar = document.createElement('img'); avatar.src = profile.avatarUrl; avatar.alt = profile.name || '知乎头像';
        avatar.addEventListener('error', () => { $('#account-avatar').textContent = (profile.name || '知').slice(0, 1); });
        $('#account-avatar').replaceChildren(avatar);
      } else $('#account-avatar').textContent = (profile.name || '知').slice(0, 1);
    }
    $('#account-status').textContent = !backendSession.signedIn ? '先登录工作空间，个人收藏将按账号隔离保存。' : backendSession.linked ? '已连接知乎，可以选择收藏夹并同步。' : backendSession.expired ? '知乎授权已过期，请重新连接。' : '工作空间已登录，尚未连接知乎。';
    $('#workspace-login').hidden = backendSession.signedIn;
    $('#zhihu-connect').hidden = !backendSession.signedIn || backendSession.linked;
    $('#zhihu-connect').setAttribute('aria-disabled', String(!backendSession.callbackRegistered));
    $('#zhihu-connect').classList.toggle('disabled-link', !backendSession.callbackRegistered);
    $('#callback-note').hidden = backendSession.callbackRegistered;
    $('#callback-note').textContent = '知乎账号接入准备中：回调地址登记完成后开放连接。示例功能可继续使用。';
    $('#personal-controls').hidden = !backendSession.signedIn;
    $('#folder-controls').hidden = !backendSession.linked;
    $('#disconnect-zhihu').hidden = !backendSession.linked;
    $('#account-backend-status').textContent = backendSession.storageConfigured ? '服务端与云端存储已连接' : '云端存储暂未就绪';
    if (backendSession.linked) await loadFolders();
  } catch (error) { $('#account-status').textContent = error.message; $('#account-backend-status').textContent = '后端暂时无法连接'; }
}
async function loadFolders() {
  const result = await api('/api/zhihu/folders');
  $('#personal-folder').innerHTML = result.folders.map((entry) => `<option value="${esc(entry.id)}">${esc(entry.name)}</option>`).join('');
  $('#load-personal-folder').disabled = result.folders.length === 0;
  $('#folder-scope-note').textContent = result.folders.length ? '只读取所选收藏夹的公开范围内容，每次同步最多 20 条。' : '当前账号没有返回可读取的公开收藏夹。';
}
function applyPersonal(result) {
  mode = 'personal'; items = result.items.slice(); ids = items.slice().sort((a, b) => a.savedAt - b.savedAt).map((item) => item.id);
  ALL = new Map(items.map((item) => [item.id, item])); activeFolders = result.folders; FOLDER_MAP.clear();
  for (const entry of activeFolders) FOLDER_MAP.set(entry.id, entry);
  events = [{ type: 'sync', at: Date.now(), count: items.length }]; folder = 'all'; query = ''; keyword = ''; theme = ''; $('#search').value = '';
  $('#workspace-name').textContent = '我的知乎收藏'; $('#mode-badge').textContent = '个人收藏';
  $('#add-button').hidden = true; $('#try-button').hidden = true; $('#reset-button').hidden = true; $('#return-demo').hidden = false;
  $('#collection-notice').textContent = '内容与分析结果保存到当前账号的个人空间；基于标题与接口摘要。';
  $('#analysis-method-label').textContent = '云端保存 / 分析方式见每条内容';
  $('#footer-status').textContent = '个人数据按登录账号隔离，示例与真实收藏分别展示。';
  render();
}
async function syncPersonal(offset = '0', force = false) {
  if (isSyncing) return;
  const selectedId = $('#personal-folder').value || syncFolderId;
  if (!selectedId) { toast('请先选择一个知乎收藏夹'); return; }
  isSyncing = true; $('#load-personal-folder').disabled = true; $('#load-next-page').disabled = true; $('#analyze-button').disabled = true;
  $('#account-status').textContent = '正在读取摘要并提炼，请稍候…';
  try {
    const result = await api('/api/zhihu/sync', { method: 'POST', body: JSON.stringify({ folderId: selectedId, offset, force }) });
    syncFolderId = selectedId; nextSyncOffset = result.nextOffset; applyPersonal(result);
    $('#load-next-page').hidden = !result.hasMore || !result.nextOffset;
    const message = `本页读取 ${result.processed} 条，更新 ${result.changed} 条，模型提炼 ${result.modelAnalyzed} 条${result.warning ? '；其余使用规则提炼' : ''}${result.hasMore ? '。还有更多内容，可继续同步下一页。' : '。'}`;
    $('#account-status').textContent = message; $('#analysis-status').textContent = message;
    $('#account-dialog').close(); toast('收藏已同步并保存');
  } catch (error) { $('#account-status').textContent = error.message; toast(error.message); }
  finally { isSyncing = false; $('#load-personal-folder').disabled = false; $('#load-next-page').disabled = false; $('#analyze-button').disabled = false; }
}
$('#zhihu-connect').addEventListener('click', (event) => { if (!backendSession?.callbackRegistered) event.preventDefault(); });
$('#load-personal-folder').addEventListener('click', () => syncPersonal('0'));
$('#load-next-page').addEventListener('click', () => syncPersonal(nextSyncOffset || '0'));
$('#view-saved-library').addEventListener('click', async () => {
  try { const result = await api('/api/library'); applyPersonal(result); $('#account-dialog').close(); $('#analysis-status').textContent = '已载入云端保存的收藏'; }
  catch (error) { $('#account-status').textContent = error.message; }
});
$('#return-demo').addEventListener('click', () => { window.location.assign('/'); });
$('#disconnect-zhihu').addEventListener('click', async () => {
  if (!window.confirm('断开本应用中的知乎连接？已保存的收藏仍会保留。')) return;
  try { await api('/api/zhihu/disconnect', { method: 'POST', body: '{}' }); $('#auto-sync').checked = false; await loadSession(); toast('已断开本应用中的知乎连接'); }
  catch (error) { $('#account-status').textContent = error.message; }
});
setInterval(() => { if (mode === 'personal' && $('#auto-sync').checked && !document.hidden && backendSession?.linked && !isSyncing) syncPersonal('0'); }, 60000);
loadSession();
refreshDemoAnalysis();
const connectionResult = new URLSearchParams(window.location.search).get('connection');
if (connectionResult) {
  openDialog('#account-dialog');
  if (connectionResult === 'failed') { $('#account-status').textContent = '知乎关联未完成。如平台未返回授权校验参数，将停止关联以保护账号。'; toast('知乎关联未完成，请检查授权配置'); }
  else if (connectionResult === 'connected') toast('知乎已连接，请选择收藏夹');
}
