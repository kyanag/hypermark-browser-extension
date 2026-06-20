/**
 * HTTP 客户端
 *
 * 职责：
 * 1. 基础 URL 管理（可动态修改）
 * 2. 统一请求封装：自动添加 Content-Type，处理状态码
 * 3. 超时控制：5s 超时，超时视为服务不可用
 * 4. 错误解析：从响应 body 提取 error 字段
 */

const DEFAULT_TIMEOUT = 5000;

export class HttpClient {
  private _baseUrl: string;

  constructor(baseUrl: string = "http://localhost:5000") {
    this._baseUrl = baseUrl.replace(/\/+$/, "");
  }

  get baseUrl(): string {
    return this._baseUrl;
  }

  setBaseUrl(url: string): void {
    this._baseUrl = url.replace(/\/+$/, "");
  }

  // ========================
  // 快捷方法
  // ========================

  async get<T>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  async post<T>(path: string, body?: object): Promise<T> {
    return this.request<T>("POST", path, body);
  }

  async put<T>(path: string, body?: object): Promise<T> {
    return this.request<T>("PUT", path, body);
  }

  async delete(path: string): Promise<void> {
    return this.request<void>("DELETE", path);
  }

  async patch<T>(path: string, body?: object): Promise<T> {
    return this.request<T>("PATCH", path, body);
  }

  // ========================
  // 内部请求
  // ========================

  private async request<T>(
    method: string,
    path: string,
    body?: object,
  ): Promise<T> {
    const url = `${this._baseUrl}${path}`;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT),
    });

    if (!res.ok) {
      const errorBody = await res.json().catch(() => ({}));
      throw new Error(
        errorBody.error || errorBody.message || `请求失败: ${res.status}`,
      );
    }

    // 204 No Content
    if (res.status === 204) {
      return undefined as T;
    }

    return res.json();
  }
}
