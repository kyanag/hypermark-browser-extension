/**
 * 业务服务
 *
 * 单一类，涵盖页面收藏 + 面板数据两类场景的所有 API 交互。
 *
 * 收藏场景：checkMarked / quickAdd / remove
 * 面板场景：loadPanelData / save / deleteFromPanel / searchTags / createCategory
 */

import { HttpClient } from "./http";
import {
  ActionResult,
  Category,
  Link,
  MarkStatusResult,
  PanelLoadResult,
  PanelSaveData,
  ParseResult,
  Tag,
} from "./types";

export class HyperMarkService {
  constructor(private http: HttpClient) {}

  // ========================
  // 页面收藏场景
  // ========================

  /**
   * 1. 检查当前 URL 是否已收藏
   * GET /api/is_marked?url=xxx
   * 返回: { status: 0|1|3|boolean, link?: Link }
   * status: 0=未收藏, 1=HyperId匹配, 3=URL匹配
   * 旧版本兼容: status 可能是 boolean (true→3, false→0)
   */
  async checkMarked(url: string): Promise<ActionResult<MarkStatusResult>> {
    try {
      const data = await this.http.get<any>(
        `/api/is_marked?url=${encodeURIComponent(url)}`,
      );

      // 兼容旧版本：status 可能是 boolean
      let status: number;
      if (typeof data.status === 'boolean') {
        status = data.status ? 3 : 0;
      } else {
        status = data.status;
      }

      return {
        success: true,
        data: { status, link: data.link }
      };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 2. 页面快速收藏（按钮一键收藏，不附带分类和标签）
   * POST /api/mark
   */
  async quickAdd(url: string, title?: string): Promise<ActionResult> {
    try {
      await this.http.post<void>("/api/mark", { url, title });
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 3. 页面取消收藏（按钮操作）
   * POST /api/unmark
   * @param force true 时同时删除 hyperId 对应的链接
   */
  async remove(url: string, force?: boolean): Promise<ActionResult> {
    try {
      await this.http.post<void>("/api/unmark", { url, force });
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  // ========================
  // 面板数据场景
  // ========================

  /**
   * 4. 面板数据加载
   * 组合调用：GET /api/parse?url=xxx → GET /api/categories
   */
  async loadPanelData(url: string): Promise<ActionResult<PanelLoadResult>> {
    try {
      // 并行请求：URL 解析 + 分类列表
      const [parseResult, categories] = await Promise.all([
        this.http.get<ParseResult>(
          `/api/parse?url=${encodeURIComponent(url)}`,
        ),
        this.http.get<Category[]>("/api/categories"),
      ]);
      return { success: true, data: { parseResult, categories } };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 5. 面板数据保存（面板确认）
   *
   * 自动处理：新建分类(如有) → 新建/更新链接 → 标签增删
   */
  async save(saveData: PanelSaveData): Promise<ActionResult<Link>> {
    const urlEncoded = encodeURIComponent(saveData.url);
    let category = saveData.category;

    // --- Step 1: 创建新分类（如有）---
    if (saveData.newCategory) {
      const catResult = await this.createCategory(saveData.newCategory);
      if (!catResult.success) {
        return { success: false, error: `创建分类失败: ${catResult.error}` };
      }
      category = saveData.newCategory;
    }

    // --- Step 2: 新建或更新链接 ---
    let linkResult: ActionResult<Link>;

    if (saveData.bookmarked) {
      // 更新：PUT /api/links/{urlEncoded}
      linkResult = await this.updateLink(urlEncoded, {
        title: saveData.title,
        category,
      });
    } else {
      // 新建：POST /api/links
      linkResult = await this.createLink({
        url: saveData.url,
        title: saveData.title,
        category,
      });
    }

    if (!linkResult.success) {
      return linkResult;
    }

    // --- Step 3: 添加标签（如有，失败不阻断）---
    if (saveData.tagsToAdd && saveData.tagsToAdd.length > 0) {
      await this.addTags(urlEncoded, saveData.tagsToAdd).catch(() => {
        // 标签添加失败不阻断主流程
      });
    }

    // 重新获取最新的 Link 数据
    try {
      const latestLink = await this.http.get<Link>(
        `/api/links/${urlEncoded}`,
      );
      return { success: true, data: latestLink };
    } catch {
      // 如果获取失败，返回之前保存的结果
      return linkResult;
    }
  }

  /**
   * 6. 面板数据删除
   * POST /api/unmark（与 remove 同一端点，语义区分）
   */
  async deleteFromPanel(url: string): Promise<ActionResult> {
    return this.remove(url);
  }

  /**
   * 标签自动补全
   * GET /api/tags/autocomplete?q=xxx
   */
  async searchTags(
    query: string,
    limit = 10,
  ): Promise<ActionResult<Tag[]>> {
    try {
      const tags = await this.http.get<Tag[]>(
        `/api/tags/autocomplete?q=${encodeURIComponent(query)}&limit=${limit}`,
      );
      return { success: true, data: tags };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 创建分类
   * POST /api/categories
   */
  async createCategory(name: string): Promise<ActionResult<Category>> {
    try {
      const data = await this.http.post<Category>("/api/categories", {
        name,
      });
      return { success: true, data };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  // ========================
  // 辅助方法（内部使用）
  // ========================

  private async createLink(data: {
    url: string;
    title?: string;
    category?: string;
    tags?: string[];
  }): Promise<ActionResult<Link>> {
    try {
      const link = await this.http.post<Link>("/api/links", data);
      return { success: true, data: link };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  private async updateLink(
    urlEncoded: string,
    data: { title?: string; category?: string },
  ): Promise<ActionResult<Link>> {
    try {
      const link = await this.http.put<Link>(`/api/links/${urlEncoded}`, data);
      return { success: true, data: link };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  private async addTags(
    urlEncoded: string,
    tags: string[],
  ): Promise<void> {
    await this.http.post<void>(`/api/links/${urlEncoded}/tags`, { tags });
  }

  /**
   * 获取链接列表（分页）
   * GET /api/links?site=&category=&tags=&tags=&limit=&offset=
   */
  async getLinks(params?: {
    q?: string;
    site?: string;
    category?: string;
    tags?: string | string[];
    limit?: number;
    offset?: number;
  }): Promise<ActionResult<import("./types").LinkListResponse>> {
    try {
      const qs = new URLSearchParams();
      if (params?.q) qs.set("q", params.q);
      if (params?.site) qs.set("site", params.site);
      if (params?.category) qs.set("category", params.category);
      if (params?.tags) {
        if (Array.isArray(params.tags)) {
          params.tags.forEach(t => qs.append("tags", t));
        } else {
          qs.set("tags", params.tags);
        }
      }
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.offset) qs.set("offset", String(params.offset));
      const query = qs.toString();
      const url = query ? `/api/links?${query}` : "/api/links";
      const data = await this.http.get<import("./types").LinkListResponse>(url);
      return { success: true, data };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 获取站点列表
   * GET /api/sites
   */
  async getSites(): Promise<ActionResult<import("./types").SiteBrief[]>> {
    try {
      const sites = await this.http.get<import("./types").SiteBrief[]>("/api/sites");
      return { success: true, data: sites };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  // ========================
  // 站点管理
  // ========================

  /**
   * 获取单个站点详情
   * GET /api/sites/{name}
   */
  async getSite(name: string): Promise<ActionResult<import("./types").Site>> {
    try {
      const site = await this.http.get<import("./types").Site>(
        `/api/sites/${encodeURIComponent(name)}`,
      );
      return { success: true, data: site };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 创建站点
   * POST /api/sites
   */
  async createSite(site: import("./types").Site): Promise<ActionResult<import("./types").Site>> {
    try {
      const data = await this.http.post<import("./types").Site>("/api/sites", site);
      return { success: true, data };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 更新站点
   * PUT /api/sites/{name}
   */
  async updateSite(name: string, site: import("./types").Site): Promise<ActionResult<import("./types").Site>> {
    try {
      const data = await this.http.put<import("./types").Site>(
        `/api/sites/${encodeURIComponent(name)}`,
        site,
      );
      return { success: true, data };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /**
   * 删除站点
   * DELETE /api/sites/{name}
   */
  async deleteSite(name: string): Promise<ActionResult> {
    try {
      await this.http.delete<void>(`/api/sites/${encodeURIComponent(name)}`);
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }
}
