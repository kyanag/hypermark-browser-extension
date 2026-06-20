/**
 * 管理面板共享状态模块
 *
 * 集中管理 service 实例和公共数据（分类、站点、标签）
 * 各页面模块通过 import 共享这些状态
 */
import { Config, createService } from "../../core";
import type { Category, SiteBrief, Tag } from "../../core/types";

// 共享状态
export let service: ReturnType<typeof createService>["service"];
export let categories: Category[] = [];
export let sites: SiteBrief[] = [];
export let allTags: Tag[] = [];

/**
 * 初始化共享状态
 * 在 admin.ts 主入口调用一次，后续各页面直接使用
 */
export async function initSharedState() {
  const apiUrl = await Config.getApiUrl();
  const { service: svc } = createService(apiUrl);
  service = svc;

  // 并行加载公共数据
  const [cats, sit, tags] = await Promise.all([
    loadCategories(),
    loadSites(),
    loadTags(),
  ]);
  categories = cats;
  sites = sit;
  allTags = tags;
}

async function loadCategories(): Promise<Category[]> {
  try {
    const result = await service.loadPanelData(window.location.href);
    if (result.success && result.data) {
      return result.data.categories;
    }
    // 降级：直接获取分类
    const cats = await (service as any).http.get<Category[]>("/api/categories");
    return cats || [];
  } catch {
    return [];
  }
}

async function loadSites(): Promise<SiteBrief[]> {
  try {
    const result = await service.getSites();
    if (result.success && result.data) {
      return result.data;
    }
    return [];
  } catch {
    return [];
  }
}

async function loadTags(): Promise<Tag[]> {
  try {
    const result = await service.searchTags("", 100);
    if (result.success && result.data) {
      return result.data;
    }
    return [];
  } catch {
    return [];
  }
}
