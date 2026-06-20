import { createService, HyperMarkService, Category, Config, BlocklistMatcher } from "../core";

const STORAGE_KEY = "hypermark_api_url";
const DEFAULT_API_URL = "http://localhost:5000";
const HEALTH_INTERVAL = 30_000;
const CATEGORIES_INTERVAL = 60_000; // 1 分钟刷新分类
const MENU_REFRESH_INTERVAL = 60_000; // 1 分钟刷新菜单

let healthStatus: boolean = true;
let cachedSites: Array<{ name: string; title: string }> = [];
let cachedCategories: Category[] = [];

/* ========== 屏蔽列表匹配器（单例） ========== */

let blocklistMatcher: BlocklistMatcher | null = null;

async function initBlocklistMatcher() {
  const blocklist = await Config.getBlocklist();
  blocklistMatcher = new BlocklistMatcher(blocklist);
}

// 监听 storage 变化，实时更新匹配器
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[Config.KEYS.blocklist]) {
    const newList = changes[Config.KEYS.blocklist].newValue as string[] || [];
    blocklistMatcher = new BlocklistMatcher(newList);

    // 广播屏蔽列表变化给所有 tab
    chrome.tabs.query({}, (tabs) => {
      for (const tab of tabs) {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, {
            type: "BLOCKLIST_CHANGED",
            blocklist: newList
          }).catch(() => { /* 忽略没有 content script 的 tab */ });
        }
      }
    });
  }
});

// 初始化
initBlocklistMatcher();

async function getApiUrl(): Promise<string> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return (result[STORAGE_KEY] as string) || DEFAULT_API_URL;
}

function createApi(): Promise<HyperMarkService> {
  return getApiUrl().then((url) => {
    const { service } = createService(url);
    return service;
  });
}

// 从 URL 中提取域名
function extractDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// 从选中文本中提取域名
function extractDomainFromText(text: string): string | null {
  const trimmed = text.trim();
  // 纯文本可能是域名格式
  if (/^[a-zA-Z0-9][\w.-]*\.[a-zA-Z]{2,}$/.test(trimmed)) return trimmed;
  // 尝试解析为 URL
  try {
    // 如果没有协议，加上 https 再解析
    const url = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

// 当前暂存的源域名（用于子菜单点击时执行映射）
let currentSelectDomain: string = "";

// 注册右键菜单（含动态二级站点列表）
async function registerMenus() {
  chrome.contextMenus.removeAll();

  // 一级菜单
  chrome.contextMenus.create({
    id: "hypermark-domain-map",
    title: "域名映射到...",
    contexts: ["selection", "link"],
  });

  // 尝试从后端获取站点列表，创建二级菜单
  try {
    const api = await createApi();
    const result = await api.getSites();
    if (result.success && result.data) {
      cachedSites = result.data;

      const maxShow = 10;
      const sitesToShow = cachedSites.slice(0, maxShow);

      for (const site of sitesToShow) {
        const label = site.title
          ? `${site.title}（${site.name}）`
          : site.name;
        chrome.contextMenus.create({
          id: `hypermark-site-${site.name}`,
          title: label,
          parentId: "hypermark-domain-map",
          contexts: ["selection", "link"],
        });
      }

      // 站点数超过限制时加分割线和"其他"
      if (cachedSites.length > maxShow) {
        chrome.contextMenus.create({
          id: "hypermark-site-separator",
          type: "separator",
          parentId: "hypermark-domain-map",
          contexts: ["selection", "link"],
        });
      }
    }

    // "其他..." 始终显示
    chrome.contextMenus.create({
      id: "hypermark-domain-map-other",
      title: "其他...",
      parentId: "hypermark-domain-map",
      contexts: ["selection", "link"],
    });
  } catch {
    // 获取失败，只保留"其他..."选项
    chrome.contextMenus.create({
      id: "hypermark-domain-map-other",
      title: "其他...",
      parentId: "hypermark-domain-map",
      contexts: ["selection", "link"],
    });
  }
}

// 注册初始化
registerMenus();
setInterval(registerMenus, MENU_REFRESH_INTERVAL);

// 右键菜单点击处理
chrome.contextMenus.onClicked.addListener(async (info) => {
  const menuItem = info.menuItemId;

  // 提取域名
  let domain: string | null = null;
  if (info.linkUrl) {
    domain = extractDomain(info.linkUrl);
  } else if (info.selectionText) {
    domain = extractDomainFromText(info.selectionText);
  }
  if (!domain) return;

  currentSelectDomain = domain;

  // 判断是点击了具体站点还是"其他..."
  if (menuItem === "hypermark-domain-map-other") {
    // 打开选择窗口
    chrome.storage.local.set({ hypermark_select_domain: domain });
    chrome.windows.create({
      url: "domain-select.html",
      type: "popup",
      width: 420,
      height: 520,
    });
  } else if (typeof menuItem === "string" && menuItem.startsWith("hypermark-site-")) {
    // 直接执行 CNAME 映射
    const siteName = menuItem.replace("hypermark-site-", "");
    const { http } = createService(await getApiUrl());
    try {
      await http.post("/api/domain-cnames", { domain, cname: siteName });

      // 提示
      chrome.notifications?.create({
        type: "basic",
        iconUrl: "icons/icon48.png",
        title: "域名映射成功",
        message: `已将 ${domain} 映射到 ${siteName}`,
      });
    } catch (err) {
      chrome.notifications?.create({
        type: "basic",
        iconUrl: "icons/icon48.png",
        title: "域名映射失败",
        message: (err as Error).message,
      });
    }
  }
});

// 消息路由
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "CHECK_STATUS") {
    createApi().then(async (api) => {
      try {
        const result = await api.checkMarked(message.url);
        sendResponse({ success: result.success, data: result.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "BOOKMARK") {
    createApi().then(async (api) => {
      try {
        const result = await api.quickAdd(message.url, message.title);
        sendResponse({ success: result.success, data: result.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "UNBOOKMARK") {
    createApi().then(async (api) => {
      try {
        const result = await api.remove(message.url);
        sendResponse({ success: result.success, data: result.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "GET_BOOKMARKS") {
    createApi().then(async (api) => {
      try {
        const result = await api.getLinks({
          category: message.categoryId ? undefined : undefined,
          limit: message.limit,
          offset: message.offset,
        });
        sendResponse({ success: result.success, data: result.data?.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "GET_CATEGORIES") {
    // 优先返回缓存，如果没有缓存则从后端获取
    if (cachedCategories.length > 0) {
      sendResponse({ success: true, data: cachedCategories });
    } else {
      createApi().then(async (api) => {
        try {
          const { http } = createService(await getApiUrl());
          const cats = await http.get<Category[]>("/api/categories");
          cachedCategories = cats;
          sendResponse({ success: true, data: cats });
        } catch (err) {
          sendResponse({ success: false, error: (err as Error).message });
        }
      });
    }
    return true;
  }

  if (message.type === "CREATE_CATEGORY") {
    createApi().then(async (api) => {
      try {
        const result = await api.createCategory(message.name);
        // 创建成功后立即刷新分类并广播
        if (result.success) {
          await refreshCategories();
        }
        sendResponse({ success: result.success, data: result.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "SEARCH_TAGS") {
    createApi().then(async (api) => {
      try {
        const result = await api.searchTags(message.query, message.limit);
        sendResponse({ success: result.success, data: result.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "PARSE_URL") {
    createApi().then(async (api) => {
      try {
        const { http } = createService(await getApiUrl());
        const result = await http.get<import("../core").ParseResult>(
          `/api/parse?url=${encodeURIComponent(message.url)}`,
        );
        sendResponse({ success: true, data: result });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "SAVE_PANEL") {
    createApi().then(async (api) => {
      try {
        const result = await api.save(message.saveData);
        // 保存成功后刷新分类（save 可能创建了新分类）
        if (result.success) {
          refreshCategories();
        }
        sendResponse({ success: result.success, data: result.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "GET_SITES") {
    createApi().then(async (api) => {
      try {
        const result = await api.getSites();
        sendResponse({ success: result.success, data: result.data, error: result.error });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }

  if (message.type === "GET_HEALTH_STATUS") {
    sendResponse({ alive: healthStatus });
    return true;
  }

  if (message.type === "IS_BLOCKED") {
    const rule = blocklistMatcher ? blocklistMatcher.match(message.hostname) : null;
    sendResponse({ blocked: !!rule, rule });
    return true;
  }

  // === 域名映射 ===
  if (message.type === "ADD_DOMAIN_CNAME") {
    createApi().then(async () => {
      try {
        const { http } = createService(await getApiUrl());
        await http.post("/api/domain-cnames", { domain: message.domain, cname: message.cname });
        sendResponse({ success: true });
      } catch (err) {
        sendResponse({ success: false, error: (err as Error).message });
      }
    });
    return true;
  }
});

// 定时健康检查
async function checkHealth() {
  const apiUrl = await getApiUrl();
  try {
    const res = await fetch(`${apiUrl}/api/health`, { method: "GET", signal: AbortSignal.timeout(5000) });
    healthStatus = res.ok;
  } catch {
    healthStatus = false;
  }
  broadcastHealth();
}

function broadcastHealth() {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, {
          type: "HEALTH_STATUS",
          alive: healthStatus,
        }).catch(() => {});
      }
    }
  });
}

checkHealth();
setInterval(checkHealth, HEALTH_INTERVAL);

// 定时刷新分类数据
async function refreshCategories() {
  try {
    const { http } = createService(await getApiUrl());
    const cats = await http.get<Category[]>("/api/categories");
    const changed = JSON.stringify(cats) !== JSON.stringify(cachedCategories);
    if (changed) {
      cachedCategories = cats;
      broadcastCategories();
    }
  } catch {
    // 获取失败时不清除缓存，保持上次数据
  }
}

function broadcastCategories() {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, {
          type: "CATEGORIES_UPDATED",
          categories: cachedCategories,
        }).catch(() => {});
      }
    }
  });
}

refreshCategories();
setInterval(refreshCategories, CATEGORIES_INTERVAL);

// 插件图标点击：自动收藏/取消
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id || !tab.url) return;
  const { service } = createService(await getApiUrl());
  try {
    const existing = await service.checkMarked(tab.url);
    if (existing.success && existing.data?.marked) {
      await service.remove(tab.url);
      chrome.action.setBadgeText({ text: "−", tabId: tab.id });
    } else {
      await service.quickAdd(tab.url, tab.title);
      chrome.action.setBadgeText({ text: "✓", tabId: tab.id });
    }
    setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab.id }), 2000);
  } catch {
    chrome.action.setBadgeText({ text: "!", tabId: tab.id });
    setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab.id }), 2000);
  }
});
