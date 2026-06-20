# HyperMark

<p align="center">
  <img src="icons/icon128.png" alt="HyperMark Logo" width="128" height="128">
</p>

<p align="center">
  <strong>网页收藏工具 - 一键标记和管理你的网页收藏</strong>
</p>

<p align="center">
  <a href="#功能特性">功能特性</a> •
  <a href="#安装">安装</a> •
  <a href="#配置">配置</a> •
  <a href="#使用方法">使用方法</a> •
  <a href="#开发">开发</a> •
  <a href="#api-接口">API 接口</a>
</p>

---

## 功能特性

### 📌 核心功能
- **一键收藏**：点击浮动按钮即可快速收藏当前网页
- **智能 URL 匹配**：支持精确 URL 匹配和 HyperId 标准化匹配
- **分类管理**：支持创建和选择分类，方便组织收藏
- **标签系统**：内置常用标签（收藏、待读、重要、参考、教程），支持自定义

### 🎨 界面特性
- **浮动工具栏**：可拖拽的浮动按钮，自动吸附到屏幕边缘
- **半透明设计**：默认半透明不遮挡内容，hover 时显示完整界面
- **收藏面板**：右键点击按钮打开详细编辑面板
- **收藏夹侧边栏**：在页面内嵌入收藏夹，支持宽度调整

### 🔗 智能功能
- **链接状态悬浮**：鼠标悬停在页面链接上时显示收藏状态
- **SPA 支持**：自动检测单页应用的 URL 变化
- **域名映射**：通过右键菜单将域名映射到站点
- **屏蔽列表**：支持配置不显示浮动按钮的域名列表

### ⚙️ 后台服务
- **健康检查**：定期检查后端服务状态
- **分类同步**：自动同步分类数据到所有标签页
- **右键菜单**：支持通过右键菜单快速执行域名映射

## 安装

### 前置要求

- Node.js >= 16
- npm 或 pnpm
- Chrome 浏览器

### 安装步骤

1. **克隆项目**
   ```bash
   git clone https://github.com/your-username/hypermark-extension.git
   cd hypermark-extension
   ```

2. **安装依赖**
   ```bash
   npm install
   ```

3. **构建项目**
   ```bash
   npm run build
   ```

4. **加载扩展**
   - 打开 Chrome 浏览器，访问 `chrome://extensions/`
   - 开启「开发者模式」
   - 点击「加载已解压的扩展程序」
   - 选择项目的 `dist` 目录

## 配置

### 后端 API

HyperMark 需要配合后端 API 服务使用。默认 API 地址为 `http://localhost:5000`。

在扩展的选项页面中可以修改 API 地址。

### 存储键名

| 键名 | 说明 | 默认值 |
|------|------|--------|
| `hypermark_api_url` | 后端 API 地址 | `http://localhost:5000` |
| `hypermark_enable_button` | 是否启用浮动按钮 | `true` |
| `hypermark_float_position` | 浮动按钮位置 | 右下角 |
| `hypermark_blocklist` | 域名屏蔽列表 | `[]` |
| `hypermark_last_category` | 上次选中的分类 | `""` |

## 使用方法

### 收藏网页

1. **快速收藏**
   - 左键点击浮动按钮 📌
   - 首次点击会收藏当前页面
   - 再次点击会取消收藏

2. **详细编辑**
   - 右键点击浮动按钮打开编辑面板
   - 可以修改标题、选择分类、添加标签
   - 点击「确认」保存修改

3. **删除收藏**
   - 在编辑面板中点击「删除」按钮
   - 对于「半匹配」状态的收藏，需要按住 Ctrl 键才能删除

### 浮动按钮状态

| 状态 | 图标样式 | 说明 |
|------|----------|------|
| 未收藏 | 默认样式 | 当前页面未收藏 |
| 已收藏 | 蓝色背景 | 当前 URL 精确匹配已收藏 |
| 半匹配 | 蓝色条纹 | HyperId 匹配但 URL 不同 |
| 错误 | 橙色背景 | 后端服务不可用 |

### 收藏夹侧边栏

- 点击浮动按钮中的 📁 图标打开收藏夹
- 支持拖动调整宽度
- 显示当前站点的收藏列表

### 链接状态悬浮

鼠标悬停在页面上的链接时，页面底部会显示该链接的收藏状态：
- ✓ 已收藏
- ✓ 已收藏(标准URL匹配)
- ○ 未收藏

### 域名映射

1. 选中文本或右键点击链接
2. 选择「域名映射到...」菜单
3. 选择目标站点或点击「其他...」手动输入

## 开发

### 开发模式

```bash
# 启动开发模式（自动监听文件变化）
npm run dev
```

### 构建

```bash
# 生产构建
npm run build
```

### 项目结构

```
hypermark-extension/
├── src/
│   ├── admin/           # 管理后台页面
│   │   ├── pages/       # 各管理页面
│   │   ├── shared/      # 共享状态和工具
│   │   └── admin.ts     # 管理页面入口
│   ├── background/      # 后台 Service Worker
│   │   └── background.ts
│   ├── content/         # 内容脚本（注入页面）
│   │   └── content.ts   # 浮动按钮和收藏面板
│   ├── core/            # 核心模块
│   │   ├── config.ts    # 配置管理
│   │   ├── http.ts      # HTTP 客户端
│   │   ├── services.ts  # 业务服务
│   │   └── types.ts     # 类型定义
│   ├── domain-select/   # 域名选择弹窗
│   ├── embed/           # 嵌入式收藏夹
│   ├── popup/           # 扩展弹窗
│   ├── shared/          # 共享工具
│   └── styles/          # 样式文件
├── icons/               # 扩展图标
├── public/              # 静态资源
├── scripts/             # 构建脚本
├── manifest.json        # 扩展清单
├── package.json
├── tsconfig.json
├── vite.content.config.ts
└── vite.main.config.ts
```

### 技术栈

- **TypeScript** - 类型安全的 JavaScript
- **Vite** - 快速构建工具
- **Chrome Extension Manifest V3** - 最新扩展规范
- **Alpine.js / petite-vue** - 轻量级 UI 框架
- **Bootstrap 5** - CSS 框架（管理后台）

## API 接口

HyperMark 依赖后端 API 服务，以下是主要接口：

### 收藏相关

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/is_marked?url={url}` | 检查 URL 是否已收藏 |
| `POST` | `/api/mark` | 收藏页面 |
| `POST` | `/api/unmark` | 取消收藏 |
| `GET` | `/api/parse?url={url}` | 解析 URL |

### 链接管理

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/links` | 获取链接列表 |
| `POST` | `/api/links` | 创建链接 |
| `PUT` | `/api/links/{url}` | 更新链接 |
| `DELETE` | `/api/links/{url}` | 删除链接 |

### 分类和标签

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/categories` | 获取分类列表 |
| `POST` | `/api/categories` | 创建分类 |
| `GET` | `/api/tags/autocomplete?q={query}` | 标签自动补全 |

### 站点管理

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/sites` | 获取站点列表 |
| `GET` | `/api/sites/{name}` | 获取站点详情 |
| `POST` | `/api/sites` | 创建站点 |
| `PUT` | `/api/sites/{name}` | 更新站点 |
| `DELETE` | `/api/sites/{name}` | 删除站点 |
| `POST` | `/api/domain-cnames` | 域名映射 |

## 权限说明

| 权限 | 用途 |
|------|------|
| `activeTab` | 访问当前标签页信息 |
| `storage` | 存储配置和缓存数据 |
| `tabs` | 与标签页通信 |
| `contextMenus` | 创建右键菜单 |
| `notifications` | 显示系统通知 |
| `<all_urls>` | 在所有网站上运行内容脚本 |

## 常见问题

### 浮动按钮不显示

1. 检查后端 API 是否正常运行
2. 确认 API 地址配置正确
3. 检查当前域名是否在屏蔽列表中

### 收藏失败

1. 检查网络连接
2. 确认后端服务健康状态
3. 查看浏览器控制台错误信息

### 如何自定义标签

目前标签是硬编码的常用标签。如需自定义，可以修改 `src/content/content.ts` 中的 `COMMON_TAGS` 数组。

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request！

## 作者

[kyanag](https://github.com/your-username)

---

<p align="center">
  Made with ❤️ by HyperMark Team
</p>
