# Toolbar + Iframe 收藏夹方案

## 背景

对于已收录 Site 数据的网站，需要提供增强版的收藏功能，替代站点自带的收藏。直接注入整个收藏夹到页面太重，需要一个轻量级方案。

## 方案概述

将现有的单个悬浮按钮扩展为 **Toolbar（工具栏）**，包含多个功能按钮。其中"收藏夹"按钮点击后，通过 **Iframe** 注入扩展内部的收藏夹页面。

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                                              ┌─────────┐        │
│                                              │  ┌─────┐│        │
│                                              │  │  📌 ││        │
│                                              │  │收藏 ││        │
│                                              │  ├─────┤│        │
│                                              │  │  📁 ││        │
│                                              │  │收藏夹││        │
│                                              │  └─────┘│        │
│                                              └─────────┘        │
│                                              ↑ Toolbar (垂直)    │
│                                              默认半透明           │
│                        ↓ 点击收藏夹                              │
│                                              ┌───────────────┐   │
│                                              │ HyperMark 收藏夹│   │
│                                              │ ├─ 📁 技术文章 │   │
│                                              │ │  ├─ React    │   │
│                                              │ │  └─ Vue 3    │   │
│                                              │ └─ 📁 工具     │   │
│                                              └───────────────┘   │
│                                              ↑ Iframe            │
└─────────────────────────────────────────────────────────────────┘
```

## 核心优势

| 特性 | 说明 |
|------|------|
| **轻量级** | Iframe 按需加载，不占用页面 DOM |
| **隔离性** | 收藏夹页面独立，样式不冲突 |
| **可扩展** | Toolbar 可以轻松添加更多按钮 |
| **原生体验** | 使用 Chrome 扩展页面，性能最佳 |
| **无跨页面通信** | 切换标签页 = 新页面重新注入，无需复杂逻辑 |
| **低干扰** | 默认半透明，hover 才完全显示，不遮挡页面内容 |
| **向后兼容** | 收藏按钮保持原有逻辑（左键收藏，右键面板） |

## 技术架构

### 文件结构

```
src/
  content/
    content.ts              # 修改：Toolbar + Iframe 注入逻辑
  sidebar/
    sidebar.html            # 新增：收藏夹页面 HTML
    sidebar.ts              # 新增：收藏夹页面逻辑
    sidebar.css             # 新增：收藏夹页面样式
  core/
    types.ts                # 无需修改
    services.ts             # 无需修改
```

### 通信方式

```
┌─────────────────────────────────────────────────────────────────┐
│  Content Script (页面)                                          │
│     │                                                           │
│     ├─ Toolbar 按钮点击                                          │
│     │     └─ 创建/显示 Iframe                                    │
│     │                                                           │
│     ├─ URL 变化检测 (SPA)                                        │
│     │     └─ postMessage → Iframe                                │
│     │                                                           │
│  ┌──┴────────────────────────────────────────────────────────┐  │
│  │  Iframe (sidebar.html)                                    │  │
│  │     │                                                     │  │
│  │     ├─ 接收 postMessage → 更新收藏列表                      │  │
│  │     │                                                     │  │
│  │     └─ 通过 chrome.runtime.sendMessage → Background        │  │
│  │           └─ 获取收藏数据                                   │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## 实现细节

### 1. manifest.json 修改

添加 `web_accessible_resources`，允许 iframe 加载扩展页面：

```json
{
  "web_accessible_resources": [
    {
      "resources": [
        "src/styles/content.css",
        "src/sidebar/sidebar.html"
      ],
      "matches": ["<all_urls>"]
    }
  ]
}
```

### 2. Toolbar 按钮定义

```typescript
// src/content/content.ts

interface ToolbarButton {
  id: string;
  icon: string;
  tooltip: string;
  onClick: () => void;
  onContextMenu?: () => void;  // 右键菜单（可选）
}

// 初始版本：仅包含收藏和收藏夹两个按钮
const toolbarButtons: ToolbarButton[] = [
  {
    id: 'hm-bookmark',
    icon: '📌',
    tooltip: '左键：快速收藏 | 右键：打开面板',
    onClick: () => toggleBookmark(),      // 左键：快速收藏/取消收藏
    onContextMenu: () => showPanel()      // 右键：打开详细面板（分类、标签等）
  },
  {
    id: 'hm-folder',
    icon: '📁',
    tooltip: '收藏夹',
    onClick: () => toggleSidebar()        // 左键：打开/关闭收藏夹
  }
];
```

#### 📌 收藏按钮交互（重要）

**保持原有逻辑不变**：

| 操作 | 行为 | 说明 |
|------|------|------|
| **左键点击** | `toggleBookmark()` | 快速收藏/取消收藏当前页面 |
| **右键点击** | `showPanel()` | 打开详细面板，可编辑标题、分类、标签 |

**详细面板功能**（原有功能，不变）：
- 显示收藏状态（已收藏/未收藏）
- 编辑标题
- 选择分类
- 添加标签
- 确认/删除按钮

```
右键点击收藏按钮后：
┌─────────────────────────────┐
│  ✓ 已收藏              [×]  │  ← 状态 + 关闭按钮
├─────────────────────────────┤
│  页面标题（可点击编辑）      │
├─────────────────────────────┤
│  [选择分类 ▼]               │
│  [+ 新增分类]               │
├─────────────────────────────┤
│  🏷️ 收藏  🏷️ 待读  🏷️ 重要  │  ← 标签选择
├─────────────────────────────┤
│  [确认]        [删除]       │
└─────────────────────────────┘
```

### 3. Toolbar DOM 创建

```typescript
function createToolbar(): HTMLElement {
  const toolbar = document.createElement('div');
  toolbar.className = 'hm-toolbar';

  for (const btn of toolbarButtons) {
    const button = document.createElement('div');
    button.className = 'hm-toolbar-btn';
    button.textContent = btn.icon;
    button.title = btn.tooltip;

    // 左键点击
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.onClick();
    });

    // 右键点击（如果有定义）
    if (btn.onContextMenu) {
      button.addEventListener('contextmenu', (e) => {
        e.preventDefault();      // 阻止浏览器默认右键菜单
        e.stopPropagation();
        btn.onContextMenu!();
      });
    }

    toolbar.appendChild(button);
  }

  return toolbar;
}
```

### 4. Toolbar 样式

```css
.hm-toolbar {
  position: fixed;
  bottom: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;  /* 垂直排列 */
  gap: 4px;
  padding: 6px;
  border-radius: 10px;
  z-index: 2147483647;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;

  /* 默认半透明：能看出有东西但不遮挡背后信息 */
  background: rgba(255, 255, 255, 0.15);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255, 255, 255, 0.2);

  /* 平滑过渡 */
  transition: background 0.3s ease, box-shadow 0.3s ease, border-color 0.3s ease;
}

/* hover 时变为正常不透明 */
.hm-toolbar:hover {
  background: rgba(255, 255, 255, 0.95);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
  border-color: rgba(0, 0, 0, 0.08);
}

.hm-toolbar-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  cursor: pointer;
  border-radius: 8px;
  transition: background 0.15s, transform 0.1s, opacity 0.3s ease;
  user-select: none;

  /* 按钮默认也半透明 */
  opacity: 0.5;
}

/* hover toolbar 时按钮变为正常 */
.hm-toolbar:hover .hm-toolbar-btn {
  opacity: 1;
}

.hm-toolbar-btn:hover {
  background: #f0f4ff;
  transform: scale(1.1);
}

.hm-toolbar-btn:active {
  transform: scale(0.95);
}

.hm-toolbar-btn.active {
  background: #2563eb;
  opacity: 1;
}
```

### 5. Sidebar Iframe 位置和状态

#### 位置示意

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                              ┌──────────────────────────────┐   │
│                              │ 📂 收藏夹                    │   │
│                              │ 当前站点: github.com         │   │
│                              ├──────────────────────────────┤   │
│                              │ 🔍 搜索收藏...               │   │
│                              ├──────────────────────────────┤   │
│        页面内容               │ 📁 技术文章 (3)              │   │
│                              │   ├─ React 最佳实践          │   │
│                              │   └─ Vue 3 教程              │   │
│                              │ 📁 工具 (2)                  │   │
│                              │   └─ ...                     │   │
│                              ├──────────────────────────────┤   │
│                              │ [🔄 刷新] [⚙️ 管理]          │   │
│                              └──────────────────────────────┘   │
│                                              ↑                  │
│                               Iframe (320px 宽，全高)           │
│                               从右侧滑入，覆盖在页面上方         │
│                                              │                  │
│                                              └─── Toolbar       │
│                                                  (在 iframe 下方)│
└─────────────────────────────────────────────────────────────────┘
```

#### 层级关系

```
z-index 层级（从高到低）：
  2147483647  →  Toolbar（最高，始终可见）
  2147483646  →  Iframe（次高，在 toolbar 下方）
  页面内容    →  原始网页
```

#### Iframe 属性

| 属性 | 值 | 说明 |
|------|-----|------|
| 位置 | `position: fixed` | 相对于视口固定 |
| 顶部 | `top: 0` | 贴顶 |
| 右侧 | `right: 0` | 贴右 |
| 宽度 | `320px` | 固定宽度 |
| 高度 | `100vh` | 全屏高度 |
| 层级 | `z-index: 2147483646` | 低于 toolbar |
| 边框 | `border: none` | 无边框 |
| 阴影 | `box-shadow: -2px 0 8px rgba(0,0,0,0.1)` | 左侧阴影，营造悬浮感 |

#### 显示/隐藏动画

```
隐藏状态（默认）：
  transform: translateX(100%)
  → Iframe 在视口右侧外，不可见

显示状态（点击收藏夹后）：
  transform: translateX(0)
  → Iframe 滑入视口，贴右显示

动画效果：
  transition: transform 0.3s ease
  → 0.3 秒平滑滑入/滑出
```

#### 与 Toolbar 的关系

```
场景 1：Toolbar 可见，Iframe 隐藏
┌────────────────────────────────────────────────────┐
│                                                    │
│                                                    │
│                                                    │
│                                                    │
│                                         ┌────────┐ │
│                                         │  📌    │ │
│                                         │  📁    │ │
│                                         └────────┘ │
└────────────────────────────────────────────────────┘

场景 2：Toolbar 可见，Iframe 显示
┌────────────────────────────────────────────────────┐
│                                    ┌──────────────┐│
│                                    │ 📂 收藏夹    ││
│                                    │ ...          ││
│                                    │              ││
│                                    │              ││
│                                    │              ││
│                                    │              ││
│                                    │              ││
│                                    │              ││
│                                    ├──────────────┤│
│                                    │ [刷新][管理] ││
│                         ┌────────┐ └──────────────┘│
│                         │  📌    │                 │
│                         │  📁    │                 │
│                         └────────┘                 │
└────────────────────────────────────────────────────┘
  ↑ Toolbar 始终在右下角，不被 Iframe 遮挡
```

#### 交互行为

**📌 收藏按钮**（保持原有逻辑）：

| 操作 | 结果 | 说明 |
|------|------|------|
| **左键点击** | 快速收藏/取消收藏 | 一键操作，无面板 |
| **右键点击** | 打开详细面板 | 可编辑标题、分类、标签 |

**📁 收藏夹按钮**：

| 操作 | 结果 | 说明 |
|------|------|------|
| **左键点击** | Iframe 从右侧滑入 | 打开收藏夹 |
| **再次点击** | Iframe 滑出隐藏 | 关闭收藏夹 |

**通用行为**：

| 操作 | 结果 |
|------|------|
| 点击页面其他区域 | **不关闭** Iframe（保持打开） |
| 按 Esc | **不关闭** Iframe（保持打开） |
| 切换标签页 | Iframe 随页面消失（新页面重新注入） |
| 点击 Iframe 内链接 | 在新标签页打开（`target="_blank"`） |

### 6. Sidebar Iframe 管理代码

```typescript
let sidebarIframe: HTMLIFrameElement | null = null;
let sidebarVisible = false;

function toggleSidebar() {
  if (sidebarVisible) {
    hideSidebar();
  } else {
    showSidebar();
  }
}

function showSidebar() {
  if (!sidebarIframe) {
    // 创建 iframe
    sidebarIframe = document.createElement('iframe');
    sidebarIframe.id = 'hm-sidebar-iframe';

    // 设置 URL 参数
    const params = new URLSearchParams({
      site: currentSite || '',
      url: location.href,
      title: document.title
    });

    sidebarIframe.src = chrome.runtime.getURL(
      `src/sidebar/sidebar.html?${params.toString()}`
    );

    // 样式设置
    Object.assign(sidebarIframe.style, {
      position: 'fixed',
      top: '0',
      right: '0',
      width: '320px',
      height: '100vh',
      border: 'none',
      zIndex: '2147483646',  // 低于 toolbar 的 2147483647
      boxShadow: '-2px 0 8px rgba(0, 0, 0, 0.1)',
      transition: 'transform 0.3s ease',
      transform: 'translateX(100%)' // 初始隐藏在右侧外
    });

    document.body.appendChild(sidebarIframe);

    // 等待 iframe 加载完成后显示
    sidebarIframe.onload = () => {
      requestAnimationFrame(() => {
        sidebarIframe!.style.transform = 'translateX(0)';
      });
    };
  } else {
    // 已存在，直接显示
    sidebarIframe.style.transform = 'translateX(0)';
  }

  sidebarVisible = true;

  // 更新按钮状态
  updateToolbarButtonState('hm-folder', true);
}

function hideSidebar() {
  if (sidebarIframe) {
    sidebarIframe.style.transform = 'translateX(100%)';
  }
  sidebarVisible = false;

  // 更新按钮状态
  updateToolbarButtonState('hm-folder', false);
}

function updateToolbarButtonState(buttonId: string, active: boolean) {
  const button = document.querySelector(`.hm-toolbar-btn[title="${buttonId === 'hm-folder' ? '收藏夹' : ''}"]`);
  if (button) {
    button.classList.toggle('active', active);
  }
}
```

### 6. SPA URL 变化检测

```typescript
// 仅在 SPA 场景下需要：同页面内 URL 变化时通知 iframe
let lastUrl = location.href;

function setupUrlChangeDetection() {
  // 监听 popstate（浏览器前进/后退）
  window.addEventListener('popstate', handleUrlChange);

  // 监听 pushState/replaceState（SPA 路由切换）
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;

  history.pushState = function (...args) {
    originalPushState.apply(this, args);
    handleUrlChange();
  };

  history.replaceState = function (...args) {
    originalReplaceState.apply(this, args);
    handleUrlChange();
  };

  // MutationObserver 作为后备
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      handleUrlChange();
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

function handleUrlChange() {
  if (location.href === lastUrl) return;
  lastUrl = location.href;

  // 更新当前站点
  const newSite = detectSite(location.href);
  if (newSite !== currentSite) {
    currentSite = newSite;

    // 通知 iframe 更新（如果已打开）
    if (sidebarIframe && sidebarVisible) {
      sidebarIframe.contentWindow?.postMessage({
        type: 'HYPERMARK_SITE_CHANGE',
        site: currentSite,
        url: location.href,
        title: document.title
      }, '*');
    }
  }
}
```

### 7. Sidebar 页面实现

**src/sidebar/sidebar.html**：

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>HyperMark 收藏夹</title>
  <link rel="stylesheet" href="./sidebar.css">
</head>
<body>
  <div class="sidebar-container">
    <!-- 头部 -->
    <div class="sidebar-header">
      <div class="header-title">📂 收藏夹</div>
      <div class="header-site" id="siteInfo">加载中...</div>
    </div>

    <!-- 搜索框 -->
    <div class="sidebar-search">
      <input type="text" id="searchInput" placeholder="搜索收藏...">
    </div>

    <!-- 内容区 -->
    <div class="sidebar-content" id="content">
      <div class="loading">加载中...</div>
    </div>

    <!-- 底部操作 -->
    <div class="sidebar-footer">
      <button id="refreshBtn" class="footer-btn">🔄 刷新</button>
      <button id="manageBtn" class="footer-btn">⚙️ 管理</button>
    </div>
  </div>

  <script src="./sidebar.ts" type="module"></script>
</body>
</html>
```

**src/sidebar/sidebar.ts**：

```typescript
import { createService, Config } from '../core';

// 从 URL 参数获取信息
const params = new URLSearchParams(window.location.search);
let currentSite = params.get('site') || '';
let currentUrl = params.get('url') || '';
let currentTitle = params.get('title') || '';

// DOM 元素
const siteInfoEl = document.getElementById('siteInfo')!;
const contentEl = document.getElementById('content')!;
const searchInput = document.getElementById('searchInput') as HTMLInputElement;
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
    contentEl.innerHTML = '<div class="empty">请先配置站点映射</div>';
    return;
  }

  siteInfoEl.textContent = `当前站点: ${currentSite}`;
  contentEl.innerHTML = '<div class="loading">加载中...</div>';

  try {
    const apiUrl = await Config.getApiUrl();
    const { service } = createService(apiUrl);
    const result = await service.getLinks({ site: currentSite, limit: 100 });

    if (!result.success || !result.data?.data.length) {
      contentEl.innerHTML = '<div class="empty">暂无收藏</div>';
      return;
    }

    renderLinks(result.data.data);
  } catch (err) {
    console.error('加载收藏失败:', err);
    contentEl.innerHTML = '<div class="empty">加载失败</div>';
  }
}

// 渲染收藏列表
function renderLinks(links: any[]) {
  // 按分类分组
  const grouped = groupByCategory(links);

  contentEl.innerHTML = Object.entries(grouped).map(([category, items]) => `
    <div class="category">
      <div class="category-header">
        <span class="category-name">📁 ${escapeHtml(category)}</span>
        <span class="category-count">${items.length}</span>
      </div>
      <div class="category-links">
        ${items.map(link => `
          <a class="link-item"
             href="${escapeHtml(link.url)}"
             target="_blank"
             title="${escapeHtml(link.title)}">
            <div class="link-title">${escapeHtml(link.title)}</div>
            ${link.tags?.length ? `
              <div class="link-tags">
                ${link.tags.map((tag: string) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}
              </div>
            ` : ''}
          </a>
        `).join('')}
      </div>
    </div>
  `).join('');
}

// 按分类分组
function groupByCategory(links: any[]): Record<string, any[]> {
  const groups: Record<string, any[]> = {};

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

// 搜索功能
let searchTimer: ReturnType<typeof setTimeout>;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const query = searchInput.value.trim().toLowerCase();
    filterLinks(query);
  }, 300);
});

function filterLinks(query: string) {
  const items = contentEl.querySelectorAll('.link-item');

  items.forEach(item => {
    const title = item.querySelector('.link-title')?.textContent?.toLowerCase() || '';
    const tags = item.querySelector('.link-tags')?.textContent?.toLowerCase() || '';
    const visible = !query || title.includes(query) || tags.includes(query);
    (item as HTMLElement).style.display = visible ? '' : 'none';
  });
}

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
```

**src/sidebar/sidebar.css**：

```css
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  color: #333;
  background: #fff;
  height: 100vh;
  overflow: hidden;
}

.sidebar-container {
  display: flex;
  flex-direction: column;
  height: 100%;
}

/* 头部 */
.sidebar-header {
  padding: 16px;
  border-bottom: 1px solid #e5e7eb;
  background: #f9fafb;
}

.header-title {
  font-size: 16px;
  font-weight: 600;
  color: #1a1a1a;
}

.header-site {
  font-size: 11px;
  color: #6b7280;
  margin-top: 4px;
}

/* 搜索框 */
.sidebar-search {
  padding: 12px 16px;
  border-bottom: 1px solid #e5e7eb;
}

.sidebar-search input {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font-size: 13px;
  outline: none;
  transition: border-color 0.15s;
}

.sidebar-search input:focus {
  border-color: #2563eb;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.1);
}

/* 内容区 */
.sidebar-content {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

/* 分类 */
.category {
  margin-bottom: 16px;
}

.category-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  border-bottom: 1px solid #f3f4f6;
}

.category-name {
  font-weight: 600;
  color: #2563eb;
  font-size: 13px;
}

.category-count {
  font-size: 11px;
  color: #9ca3af;
  background: #f3f4f6;
  padding: 2px 6px;
  border-radius: 10px;
}

.category-links {
  margin-top: 4px;
}

/* 链接项 */
.link-item {
  display: block;
  padding: 10px 12px;
  margin: 4px 0;
  color: #333;
  text-decoration: none;
  border-radius: 6px;
  transition: background 0.15s;
  cursor: pointer;
}

.link-item:hover {
  background: #f0f4ff;
}

.link-title {
  font-size: 13px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.link-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.tag {
  display: inline-block;
  padding: 2px 6px;
  background: #e5e7eb;
  color: #4b5563;
  border-radius: 4px;
  font-size: 11px;
}

/* 底部操作 */
.sidebar-footer {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid #e5e7eb;
  background: #f9fafb;
}

.footer-btn {
  flex: 1;
  padding: 8px 0;
  background: #fff;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
}

.footer-btn:hover {
  background: #f3f4f6;
  border-color: #9ca3af;
}

/* 空状态和加载 */
.loading,
.empty {
  text-align: center;
  padding: 40px 20px;
  color: #9ca3af;
}

/* 滚动条 */
.sidebar-content::-webkit-scrollbar {
  width: 6px;
}

.sidebar-content::-webkit-scrollbar-track {
  background: transparent;
}

.sidebar-content::-webkit-scrollbar-thumb {
  background: #d1d5db;
  border-radius: 3px;
}

.sidebar-content::-webkit-scrollbar-thumb:hover {
  background: #9ca3af;
}
```

## 交互流程

### 基本流程

```
1. 页面加载
   └─ content.ts 初始化
   └─ 注入 Toolbar（右下角）

2. 用户点击"📁 收藏夹"按钮
   └─ 创建 Iframe
   └─ Iframe 加载 sidebar.html?site=xxx&url=xxx
   └─ Sidebar 显示当前站点的收藏

3. 用户在页面内点击链接（SPA 路由变化）
   └─ 检测 URL 变化
   └─ postMessage 通知 Iframe
   └─ Iframe 重新加载新站点的收藏

4. 用户切换浏览器标签页
   └─ 旧页面：Toolbar/Iframe 随页面消失
   └─ 新页面：重新注入 Toolbar
   └─ 点击收藏夹：创建新的 Iframe

5. 用户点击"📁 收藏夹"按钮（再次）
   └─ 隐藏 Iframe（toggle 行为）
```

### 边界情况处理

```
场景 1：站点未配置
  └─ Sidebar 显示"请先配置站点映射"
  └─ 提供"配置"按钮跳转到域名映射页面

场景 2：服务不可用
  └─ Sidebar 显示"加载失败"
  └─ 提供"重试"按钮

场景 3：收藏列表为空
  └─ Sidebar 显示"暂无收藏"
  └─ 提示用户如何收藏

场景 4：收藏列表很长
  └─ 搜索框支持实时过滤
  └─ 列表支持滚动
```

## 实现步骤

### Phase 1: 基础架构（2-3 小时）

1. 修改 `manifest.json`，添加 `web_accessible_resources`
2. 创建 `src/sidebar/` 目录结构
3. 实现 `sidebar.html` + `sidebar.css`
4. 实现 `sidebar.ts` 基础逻辑

### Phase 2: Toolbar 实现（2-3 小时）

1. 修改 `content.ts`，移除旧的单按钮实现
2. 实现 Toolbar 组件
3. 实现 Toolbar 样式
4. 实现按钮点击事件

### Phase 3: Iframe 集成（2-3 小时）

1. 实现 Iframe 创建/销毁逻辑
2. 实现显示/隐藏动画
3. 实现 URL 参数传递
4. 实现 postMessage 通信

### Phase 4: SPA 支持（1-2 小时）

1. 实现 pushState/replaceState 监听
2. 实现 popstate 监听
3. 实现 URL 变化检测
4. 实现 Iframe 更新通知

### Phase 5: 测试和优化（2-3 小时）

1. 功能测试
2. 性能测试
3. 兼容性测试
4. 边界情况测试

## 预估工作量

- 总计：9-14 小时
- 核心功能：6-8 小时
- 测试优化：3-6 小时

## 后续扩展

### 短期扩展

- 添加搜索功能
- 添加快捷键支持
- 添加拖拽调整大小

### 长期扩展

- 支持多个 Toolbar 布局
- 支持自定义按钮
- 支持 Toolbar 主题
- 支持 Sidebar 停靠位置（左/右）

## 风险评估

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| 站点 CSP 限制 | Iframe 无法加载 | 检测 CSP，提供降级方案 |
| Iframe 性能问题 | 页面卡顿 | 按需加载，延迟初始化 |
| 站点 DOM 冲突 | 样式错乱 | 使用 Shadow DOM 隔离 |
| 浏览器兼容性 | 功能不可用 | 检测 API 支持，提供降级 |
