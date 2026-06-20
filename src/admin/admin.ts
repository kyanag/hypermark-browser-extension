/**
 * 管理面板主入口
 *
 * 职责：
 * 1. 初始化共享状态（service、公共数据）
 * 2. 菜单切换 + 动态导入页面模块
 */
import "bootstrap/dist/css/bootstrap.min.css";
import "./admin.css";
import { initSharedState } from "./shared/state";

// 页面模块接口
interface PageModule {
  init(): Promise<void>;
  enter(): void;
  leave(): void;
}

// 页面注册表（动态导入）
const pageLoaders: Record<string, () => Promise<PageModule>> = {
  links: () => import("./pages/links"),
  sites: () => import("./pages/sites"),
  settings: () => import("./pages/settings"),
  docs: () => import("./pages/docs"),
};

// 已初始化的页面集合
const initializedPages = new Set<string>();

let currentPageName = "";
let currentPage: PageModule | null = null;

// DOM 元素
const pageContainers: Record<string, HTMLElement> = {};
const navItems: HTMLElement[] = [];

/** 切换页面 */
async function switchPage(pageName: string) {
  if (pageName === currentPageName) return;

  // 离开当前页
  currentPage?.leave();

  // 隐藏所有页面
  Object.values(pageContainers).forEach(el => {
    el.style.display = "none";
  });

  // 更新菜单 active 状态
  navItems.forEach(nav => {
    nav.classList.toggle("active", nav.dataset.page === pageName);
  });

  // 动态加载页面模块
  const loader = pageLoaders[pageName];
  if (!loader) return;

  const page = await loader();

  // 首次初始化
  if (!initializedPages.has(pageName)) {
    await page.init();
    initializedPages.add(pageName);
  }

  // 显示目标页面
  pageContainers[pageName].style.display = "block";

  // 进入页面
  page.enter();

  currentPageName = pageName;
  currentPage = page;
}

/** 入口 */
document.addEventListener("DOMContentLoaded", async () => {
  // 收集 DOM 元素
  document.querySelectorAll("[data-page]").forEach(el => {
    const htmlEl = el as HTMLElement;
    const pageName = htmlEl.dataset.page;
    if (htmlEl.classList.contains("nav-item")) {
      navItems.push(htmlEl);
    } else if (pageName) {
      pageContainers[pageName] = htmlEl;
    }
  });

  // 绑定菜单事件
  navItems.forEach(nav => {
    nav.addEventListener("click", (e) => {
      e.preventDefault();
      const page = nav.dataset.page;
      if (page) location.hash = page;
    });
  });

  // 监听 hash 变化（包括浏览器前进/后退）
  window.addEventListener("hashchange", () => {
    const page = location.hash.slice(1);
    if (page && pageLoaders[page]) switchPage(page);
  });

  // 初始化共享状态
  await initSharedState();

  // 从 hash 读取初始页面，默认 links
  const initialPage = location.hash.slice(1) || "links";
  await switchPage(pageLoaders[initialPage] ? initialPage : "links");
});
