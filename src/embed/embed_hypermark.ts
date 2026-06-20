import 'bootstrap/dist/css/bootstrap.min.css';
import './embed_hypermark.css';
import { createService, Config, Link } from '../core';

// 从 URL 参数获取信息
const params = new URLSearchParams(window.location.search);
let currentSite = params.get('site') || '';
let currentUrl = params.get('url') || '';
let currentTitle = params.get('title') || '';

// 状态
let allLinks: Link[] = [];
let routes: string[] = [];
let keyword = '';
let selectedRoute = '';

// DOM 元素
const siteInfoEl = document.getElementById('siteInfo')!;
const contentEl = document.getElementById('content')!;
const keywordInput = document.getElementById('keywordInput') as HTMLInputElement;
const routeSelect = document.getElementById('routeSelect') as HTMLSelectElement;
const refreshBtn = document.getElementById('refreshBtn')!;
const manageBtn = document.getElementById('manageBtn')!;

// 监听来自 content script 的消息
window.addEventListener('message', (e) => {
  if (e.data?.type === 'HYPERMARK_SITE_CHANGE') {
    currentSite = e.data.site;
    currentUrl = e.data.url;
    currentTitle = e.data.title;
    loadBookmarks();
  }
});

// 加载收藏列表
async function loadBookmarks() {
  if (!currentSite) {
    siteInfoEl.textContent = '未识别站点';
    contentEl.innerHTML = '<div class="text-center text-muted py-5">请先配置站点映射</div>';
    return;
  }

  siteInfoEl.textContent = `当前站点: ${currentSite}`;
  contentEl.innerHTML = '<div class="text-center text-muted py-5">加载中...</div>';

  try {
    const apiUrl = await Config.getApiUrl();
    const { service } = createService(apiUrl);
    const result = await service.getLinks({ site: currentSite, limit: 1000 });

    if (!result.success || !result.data?.data.length) {
      allLinks = [];
      routes = [];
      contentEl.innerHTML = '<div class="text-center text-muted py-5">暂无收藏</div>';
      updateRouteSelect();
      return;
    }

    allLinks = result.data.data;

    // 提取路由列表
    routes = [...new Set(
      allLinks
        .map(link => link.page?.route)
        .filter(Boolean)
    )] as string[];
    routes.sort();

    updateRouteSelect();
    renderFilteredLinks();
  } catch (err) {
    console.error('加载收藏失败:', err);
    contentEl.innerHTML = '<div class="text-center text-muted py-5">加载失败</div>';
  }
}

// 更新路由下拉
function updateRouteSelect() {
  routeSelect.innerHTML = '<option value="">全部路由</option>';
  routes.forEach(route => {
    const option = document.createElement('option');
    option.value = route;
    option.textContent = route;
    routeSelect.appendChild(option);
  });
}

// 筛选并渲染链接
function renderFilteredLinks() {
  let filtered = allLinks;

  // 关键字筛选
  if (keyword) {
    const kw = keyword.toLowerCase();
    filtered = filtered.filter(link =>
      link.title.toLowerCase().includes(kw) ||
      link.url.toLowerCase().includes(kw) ||
      link.tags?.some(tag => tag.toLowerCase().includes(kw))
    );
  }

  // 路由筛选
  if (selectedRoute) {
    filtered = filtered.filter(link => link.page?.route === selectedRoute);
  }

  if (filtered.length === 0) {
    contentEl.innerHTML = '<div class="text-center text-muted py-5">无匹配结果</div>';
    return;
  }

  renderTree(filtered);
}

// 渲染树状视图
function renderTree(links: Link[]) {
  const grouped = groupByCategory(links);

  contentEl.innerHTML = Object.entries(grouped).map(([category, items]) => {
    const linksHtml = items.map(link => `
      <a class="link-item"
         href="${escapeHtml(link.url)}"
         target="_blank"
         title="${escapeHtml(link.url)}">
        <div class="link-title">${escapeHtml(link.title)}</div>
        ${link.tags?.length ? `
          <div class="link-tags">
            ${link.tags.map((tag: string) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}
          </div>
        ` : ''}
      </a>
    `).join('');

    return `
      <div class="tree-category">
        <div class="tree-category-header">
          <svg class="tree-toggle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
          <span class="tree-category-name">${escapeHtml(category)}</span>
          <span class="tree-category-count">${items.length}</span>
        </div>
        <div class="tree-category-links">
          ${linksHtml}
        </div>
      </div>
    `;
  }).join('');

  // 绑定折叠/展开事件
  contentEl.querySelectorAll('.tree-category-header').forEach(header => {
    header.addEventListener('click', () => {
      const category = header.parentElement!;
      category.classList.toggle('collapsed');
    });
  });

  // 设置每个分类的 max-height 用于动画
  contentEl.querySelectorAll('.tree-category-links').forEach(links => {
    (links as HTMLElement).style.maxHeight = links.scrollHeight + 'px';
  });
}

// 按分类分组
function groupByCategory(links: Link[]): Record<string, Link[]> {
  const groups: Record<string, Link[]> = {};

  for (const link of links) {
    const category = link.category || '未分类';
    if (!groups[category]) {
      groups[category] = [];
    }
    groups[category].push(link);
  }

  return groups;
}

// HTML 转义
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// 关键字筛选 - 回车触发
keywordInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    keyword = keywordInput.value.trim();
    renderFilteredLinks();
  }
});

// 路由筛选 - 选择触发
routeSelect.addEventListener('change', () => {
  selectedRoute = routeSelect.value;
  renderFilteredLinks();
});

// 刷新按钮
refreshBtn.addEventListener('click', () => {
  loadBookmarks();
});

// 管理按钮
manageBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_ADMIN' });
});

// 初始加载
loadBookmarks();
