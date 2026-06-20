import { HttpClient } from "./http";
import { HyperMarkService } from "./services";
export { HttpClient } from "./http";
export { HyperMarkService } from "./services";
export * from "./types";
export * from "./config";
export { BlocklistMatcher } from "./blocklist-matcher";

/**
 * 便捷工厂函数
 *
 * 创建 HttpClient + HyperMarkService 实例
 * 如果不传 baseUrl，默认使用 http://localhost:5000
 */
export function createService(baseUrl?: string): {
  http: HttpClient;
  service: HyperMarkService;
} {
  const http = new HttpClient(baseUrl);
  const service = new HyperMarkService(http);
  return { http, service };
}
