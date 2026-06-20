/**
 * @deprecated
 *
 * 此文件已废弃，请使用 `src/core/` 中的新 API 层：
 *
 *   import { createService } from "../core";
 *   const { service } = createService(baseUrl);
 *
 * 保留此文件仅为向后兼容，后续版本将移除。
 */

export interface Bookmark {
  url: string;
  title: string;
  createdAt: string;
  categoryId: number | null;
  hyperId: string | null;
}

export interface Category {
  id: number;
  name: string;
  parentId: number | null;
  createdAt: string;
}

export interface MessageResponse {
  error?: string;
  message?: string;
}

/**
 * @deprecated 使用 createService() 代替
 */
export class HyperMarkApi {
  private baseUrl: string;

  constructor(baseUrl: string = "http://localhost:5000") {
    this.baseUrl = baseUrl;
  }

  setBaseUrl(url: string) {
    this.baseUrl = url;
  }

  private async request<T>(path: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `请求失败: ${res.status}`);
    }

    if (res.status === 204) return {} as T;
    return res.json();
  }

  // 以下为旧版接口包装，不再维护新逻辑

  async bookmark(url: string, title?: string, categoryId?: number) {
    return this.request<MessageResponse>("/mark", {
      method: "POST",
      body: JSON.stringify({ url, title, categoryId }),
    });
  }

  async isBookmarked(url: string) {
    try {
      return await this.request(`/is_marked?url=${encodeURIComponent(url)}`);
    } catch {
      return null;
    }
  }

  async unbookmark(url: string): Promise<MessageResponse> {
    return this.request<MessageResponse>("/unmark", {
      method: "POST",
      body: JSON.stringify({ url }),
    });
  }

  async getBookmarks(categoryId?: number): Promise<Bookmark[]> {
    const params = categoryId != null ? `?categoryId=${categoryId}` : "";
    return this.request<Bookmark[]>(`/links${params}`);
  }

  async getCategories(): Promise<Category[]> {
    return this.request<Category[]>("/categories");
  }

  async createCategory(name: string, parentId?: number) {
    return this.request("/categories", {
      method: "POST",
      body: JSON.stringify({ name, parentId }),
    });
  }

  async updateCategory(id: number, name: string) {
    return this.request(`/categories/${id}`, {
      method: "PUT",
      body: JSON.stringify({ name }),
    });
  }

  async deleteCategory(id: number) {
    return this.request(`/categories/${id}`, { method: "DELETE" });
  }

  async moveCategory(id: number, newParentId: number | null) {
    return this.request(`/categories/${id}/move`, {
      method: "PATCH",
      body: JSON.stringify({ newParentId }),
    });
  }

  async moveCategoryByUrl(url: string, categoryId: number | null) {
    return this.request("/move_category", {
      method: "POST",
      body: JSON.stringify({ url, categoryId }),
    });
  }

  async addDomainCname(domain: string, cname: string) {
    return this.request("/add_domain_cname", {
      method: "POST",
      body: JSON.stringify({ domain, cname }),
    });
  }

  async addTag(url: string, tag: string) {
    return this.request("/add_tag", {
      method: "POST",
      body: JSON.stringify({ url, tag }),
    });
  }

  async mark(link: string): Promise<MessageResponse> {
    return this.request<MessageResponse>("/mark", {
      method: "POST",
      body: JSON.stringify({ link }),
    });
  }

  async unmark(link: string): Promise<MessageResponse> {
    return this.request<MessageResponse>("/unmark", {
      method: "POST",
      body: JSON.stringify({ link }),
    });
  }

  async getLinks(site?: string, tag?: string): Promise<Bookmark[]> {
    const params = new URLSearchParams();
    if (site) params.set("site", site);
    if (tag) params.set("tag", tag);
    return this.request<Bookmark[]>(`/api/links?${params}`);
  }

  async deleteLink(hyperId: string, site: string): Promise<MessageResponse> {
    return this.request<MessageResponse>("/api/links/delete", {
      method: "POST",
      body: JSON.stringify({ hyperId, site }),
    });
  }

  async getSites() {
    return this.request("/api/sites");
  }
}
