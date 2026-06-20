// ========================
// 服务端数据模型（与 API.md 对齐）
// ========================

// 页面元信息
export interface Page {
  hyperId: string;
  site: string;
  route: string;
  std: string;
  args: Record<string, string>;
  tags: string[];
  createAt: string;
}

// 链接（核心实体）
export interface Link {
  url: string;
  title: string;
  createdAt: string;      // ISO8601
  category: string | null;
  tags: string[];
  page: Page | null;
}

// 分类
export interface Category {
  name: string;
  parentId: string | null;
  createdAt: string;
}

// 标签
export interface Tag {
  id: number;
  name: string;
  title: string;
  createdAt: string;
}

// 站点（简要）
export interface SiteBrief {
  name: string;
  title: string;
}

// 查询参数解析模式
export enum QueryParseMode {
  /** 标准查询参数：?key=value&key2=value2 */
  Standard = "Standard",
  /** 路径风格：? 后部分整体当作路径，直接用正则匹配 */
  PathStyle = "PathStyle",
}

// 路由参数
export interface RouteArg {
  /** 参数标题 */
  title: string;
  /** 字段名称 (pattern 中占位) */
  name: string;
  /** 默认值 */
  default?: string | null;
  /** 是否必须 */
  isRequired: boolean;
}

// 路由规则
export interface Route {
  /** 路由标题 */
  title: string;
  /** 路由名称 */
  name: string;
  /** URL 模式 */
  pattern: string;
  /** 路由参数说明 */
  args: RouteArg[];
  /** 标准化 URL 格式 */
  stdFormat: string;
  /** 分类标签 */
  tags: string[];
  /** 查询参数解析模式 */
  queryMode?: QueryParseMode | null;
}

// 站点（完整）
export interface Site {
  /** 站点名称（标题） */
  title: string;
  /** 站点 id，具有唯一性 */
  name: string;
  /** 主页 URL */
  homepage: string;
  /** 同站点其他域名列表 */
  domains: string[];
  /** 路由规则数组 */
  routes: Route[];
  /** 站点其他属性 */
  vars: Record<string, string>;
}

// ========================
// 功能类型
// ========================

// 收藏状态枚举（与后端 MarkStatus 对齐）
export enum MarkStatus {
  /** 未收藏 */
  No = 0,
  /** 收藏了，但原始 URL 和当前 URL 不一样（HyperId 匹配） */
  Half = 1,
  /** 收藏了，且原始 URL 和当前 URL 一模一样 */
  Full = 3,
}

// 收藏状态检查结果
export interface MarkStatusResult {
  status: MarkStatus;
  link?: Link;
}

// URL 解析结果
export interface ParseResult {
  page: Page;
  link: Link | null;
}

// 链接列表分页结果
export interface LinkListResponse {
  data: Link[];
  total: number;
  limit: number;
  offset: number;
}

// 站点匹配结果
export interface MatchResult {
  matched: boolean;
  site: string;
  route: string;
}

// ========================
// 统一操作结果
// ========================

export interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

// ========================
// 面板数据
// ========================

// 面板加载结果
export interface PanelLoadResult {
  parseResult: ParseResult;
  categories: Category[];
}

// 面板保存数据
export interface PanelSaveData {
  url: string;
  title: string;
  category?: string;
  newCategory?: string;
  tagsToAdd?: string[];
  bookmarked: boolean;
}
