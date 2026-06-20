/// <reference types="chrome" />

/**
 * HyperMark 扩展配置管理
 *
 * 集中管理所有存储键名、默认值、UI 常量和存储操作
 */

/** 存储键名 */
const KEYS = {
  api: "hypermark_api_url",
  enable: "hypermark_enable_button",
  position: "hypermark_float_position",
  blocklist: "hypermark_blocklist",
  lastCategory: "hypermark_last_category",
} as const;

/** 默认值 */
const DEFAULTS = {
  api: "http://localhost:5000",
  enableButton: true,
} as const;

/** UI 尺寸常量 */
const UI = {
  btnSize: 44,
  panelWidth: 220,
  edgeMargin: 12,
  snapRange: 100,
  dragThreshold: 5,
  version: "v1.0.3",
} as const;

/**
 * 配置管理类
 *
 * 封装 chrome.storage.local 的读写操作，提供类型安全的配置访问
 */
export class Config {
  /** 存储键名（供外部监听等场景使用） */
  static readonly KEYS = KEYS;

  /** 默认值 */
  static readonly DEFAULTS = DEFAULTS;

  /** UI 尺寸常量 */
  static readonly UI = UI;

  /* ========== 通用读写 ========== */

  /**
   * 从 storage 读取配置
   *
   * @param key - 存储键名
   * @param fallback - 默认值
   * @returns 配置值
   */
  static async get<T>(key: string, fallback: T): Promise<T> {
    try {
      const r = await chrome.storage.local.get(key);
      return (r[key] as T) ?? fallback;
    } catch {
      return fallback;
    }
  }

  /**
   * 写入配置到 storage
   *
   * @param key - 存储键名
   * @param value - 配置值
   */
  static async set<T>(key: string, value: T): Promise<void> {
    await chrome.storage.local.set({ [key]: value });
  }

  /* ========== 业务配置 ========== */

  /** 获取后端 API 地址 */
  static async getApiUrl(): Promise<string> {
    return this.get(KEYS.api, DEFAULTS.api);
  }

  /** 获取按钮是否启用 */
  static async isButtonEnabled(): Promise<boolean> {
    return this.get(KEYS.enable, DEFAULTS.enableButton);
  }

  /* ========== 上次选中的分类 ========== */

  /** 获取上次选中的分类名 */
  static async getLastCategory(): Promise<string> {
    return this.get(KEYS.lastCategory, "");
  }

  /** 保存上次选中的分类名 */
  static async saveLastCategory(category: string): Promise<void> {
    await this.set(KEYS.lastCategory, category);
  }

  /* ========== 屏蔽列表 ========== */

  /** 获取屏蔽列表 */
  static async getBlocklist(): Promise<string[]> {
    return this.get<string[]>(KEYS.blocklist, []);
  }

  /** 保存屏蔽列表 */
  static async saveBlocklist(list: string[]): Promise<void> {
    await this.set(KEYS.blocklist, list);
  }

  /**
   * 检查域名是否被屏蔽
   *
   * @param hostname - 当前页面的 hostname
   * @param blocklist - 屏蔽列表
   * @returns 是否被屏蔽
   */
  static isBlocked(hostname: string, blocklist: string[]): boolean {
    if (blocklist.length === 0) return false;

    return blocklist.some(pattern => {
      if (pattern.startsWith("*.")) {
        // 通配符：*.example.com 匹配 sub.example.com 和 example.com
        const domain = pattern.slice(2);
        return hostname === domain || hostname.endsWith("." + domain);
      }
      return hostname === pattern;
    });
  }

  /**
   * 验证域名格式
   *
   * @param domain - 域名字符串
   * @returns 是否有效
   */
  static isValidDomain(domain: string): boolean {
    return /^(\*\.)?[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/.test(domain);
  }
}
