/**
 * 屏蔽列表匹配器
 *
 * 预编译通配符规则为正则表达式，支持缓存，提升匹配性能
 */

export class BlocklistMatcher {
  private exactSet: Set<string>;
  private rules: Array<{ rule: string; regex: RegExp }>;
  private cache: Map<string, string | null>;

  constructor(blocklist: string[]) {
    this.exactSet = new Set();
    this.rules = [];
    this.cache = new Map();

    for (const rule of blocklist) {
      const trimmed = rule.trim().toLowerCase();
      if (!trimmed) continue;

      if (trimmed.includes('*') || /-\d/.test(trimmed)) {
        const regex = this.toRegex(trimmed);
        if (regex) this.rules.push({ rule: trimmed, regex });
      } else {
        this.exactSet.add(trimmed);
      }
    }
  }

  /**
   * 检查域名是否被屏蔽
   * @returns 命中的规则，未命中返回 null
   */
  match(hostname: string): string | null {
    hostname = hostname.toLowerCase();

    // 1. 查缓存
    if (this.cache.has(hostname)) {
      return this.cache.get(hostname)!;
    }

    // 2. 精确匹配 O(1)
    if (this.exactSet.has(hostname)) {
      this.cache.set(hostname, hostname);
      return hostname;
    }

    // 3. 检查父域名（*.example.com 匹配 example.com）
    const parts = hostname.split('.');
    for (let i = 1; i < parts.length; i++) {
      const parent = parts.slice(i).join('.');
      const wildcard = `*.${parent}`;
      if (this.exactSet.has(wildcard)) {
        this.cache.set(hostname, wildcard);
        return wildcard;
      }
    }

    // 4. 通配符匹配
    const matched = this.rules.find(r => r.regex.test(hostname));
    const result = matched ? matched.rule : null;
    this.cache.set(hostname, result);
    return result;
  }

  /**
   * 将通配符规则转为正则表达式
   *
   * 支持格式：
   * - *.example.com（域名通配）
   * - example.*
   * - 192.168.*（IP 通配，* 匹配剩余段）
   * - 10.*.*.*
   */
  private toRegex(rule: string): RegExp | null {
    try {
      // 判断是否为 IP 通配符模式（仅包含数字、点和星号）
      const isIpPattern = /^[\d.*]+$/.test(rule);

      if (isIpPattern) {
        return this.toIpRegex(rule);
      }

      return this.toDomainRegex(rule);
    } catch {
      return null;
    }
  }

  /** 域名模式：* 匹配单段 */
  private toDomainRegex(rule: string): RegExp {
    let regexStr = '';

    for (let i = 0; i < rule.length; i++) {
      const char = rule[i];

      if (char === '*') {
        regexStr += '[^.]+';
      } else if (char === '.') {
        regexStr += '\\.';
      } else if (char === '-' && i > 0 && i < rule.length - 1) {
        const before = rule[i - 1];
        const afterMatch = rule.slice(i + 1).match(/^\d+/);
        if (before && afterMatch && /^\d$/.test(before)) {
          const after = afterMatch[0];
          regexStr = regexStr.slice(0, -1);
          regexStr += `(${before}-${after}|${before}|${after})`;
          i += after.length;
          continue;
        }
        regexStr += '-';
      } else {
        regexStr += char;
      }
    }

    return new RegExp(`^${regexStr}$`, 'i');
  }

  /** IP 模式：末尾的 * 匹配剩余所有段 */
  private toIpRegex(rule: string): RegExp {
    const segments = rule.split('.');
    let regexStr = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];

      if (seg === '*') {
        if (i === segments.length - 1) {
          // 末尾的 *：匹配剩余段（如 192.168.* 匹配 192.168.x.x）
          regexStr += '(\\d+\\.)*\\d+';
        } else {
          // 中间的 *：匹配单段数字
          regexStr += '\\d+';
        }
      } else {
        regexStr += seg;
      }

      if (i < segments.length - 1) {
        regexStr += '\\.';
      }
    }

    return new RegExp(`^${regexStr}$`, 'i');
  }
}
