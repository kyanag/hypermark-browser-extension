import "../styles/content.css";
import { createService, HyperMarkService, Category, Config, ParseResult, MarkStatus } from "../core";

(function () {
  if (document.getElementById("hm-widget-host")) return;

  const { KEYS, UI } = Config;

  type Edge = "left" | "right" | "top" | "bottom" | "top-left" | "top-right" | "bottom-left" | "bottom-right";

  /* ========== 工具函数 ========== */

  type Child = Node | string;

  function h(tag: string, attrs: Record<string, any> = {}, ...children: Child[]): any {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "className") el.className = v;
      else if (k === "style") Object.assign(el.style, v);
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v != null) el.setAttribute(k, v);
    }
    for (const c of children) {
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  function esc(s: string): string {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }

  /* ========== API 调用（使用 core/services） ========== */

  async function getService(): Promise<HyperMarkService> {
    const url = await Config.getApiUrl();
    return createService(url).service;
  }

  async function checkBookmarked(url: string): Promise<MarkStatus> {
    const service = await getService();
    const result = await service.checkMarked(url);
    if (result.success && result.data) {
      return result.data.status;
    }
    return MarkStatus.No;
  }

  async function doBookmark(url: string, title: string) {
    const service = await getService();
    return service.quickAdd(url, title);
  }

  async function doUnbookmark(url: string, force?: boolean) {
    const service = await getService();
    return service.remove(url, force);
  }

  async function loadCategories(): Promise<Category[]> {
    const { http } = createService(await Config.getApiUrl());
    try {
      return await http.get<Category[]>("/api/categories");
    } catch {
      return [];
    }
  }

  /* ========== URL 收藏状态缓存 ========== */

  interface LinkStatusCache {
    status: MarkStatus;
    category: string;
    timestamp: number;
  }

  const urlCache = new Map<string, LinkStatusCache>();
  const CACHE_TTL = 5 * 60 * 1000; // 5分钟缓存过期时间

  function getCachedStatus(url: string): LinkStatusCache | null {
    const cached = urlCache.get(url);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached;
    }
    // 过期则删除
    if (cached) {
      urlCache.delete(url);
    }
    return null;
  }

  function setCachedStatus(url: string, status: MarkStatus, category: string) {
    urlCache.set(url, { status, category, timestamp: Date.now() });
  }

  async function getLinkStatus(url: string): Promise<{ status: MarkStatus; category?: string }> {
    const service = await getService();
    const result = await service.checkMarked(url);
    if (result.success && result.data) {
      return {
        status: result.data.status,
        category: result.data.link?.category
      };
    }
    return { status: MarkStatus.No };
  }

  /* ========== 吸附计算（保留但暂不使用） ========== */

  function calcSnap(left: number, top: number, vw: number, vh: number): { x: number; y: number; edge: Edge } {
    const nearLeft = left < UI.snapRange;
    const nearRight = (vw - left - UI.btnSize) < UI.snapRange;
    const nearTop = top < UI.snapRange;
    const nearBottom = (vh - top - UI.btnSize) < UI.snapRange;

    let x = left;
    let y = top;
    let edge: Edge = "right";

    // 四角 → 按钮贴角，面板朝向视口中心弹出
    if (nearLeft && nearTop) {
      x = UI.edgeMargin; y = UI.edgeMargin; edge = "top-left";
    } else if (nearRight && nearTop) {
      x = vw - UI.btnSize - UI.edgeMargin; y = UI.edgeMargin; edge = "top-right";
    } else if (nearLeft && nearBottom) {
      x = UI.edgeMargin; y = vh - UI.btnSize - UI.edgeMargin; edge = "bottom-left";
    } else if (nearRight && nearBottom) {
      x = vw - UI.btnSize - UI.edgeMargin; y = vh - UI.btnSize - UI.edgeMargin; edge = "bottom-right";
    }
    // 只靠近上/下 → 垂直贴边，水平位置不变
    else if ((nearTop || nearBottom) && !nearLeft && !nearRight) {
      if (nearTop) { y = UI.edgeMargin; edge = "top"; }
      else { y = vh - UI.btnSize - UI.edgeMargin; edge = "bottom"; }
    }
    // 只靠近左/右 → 水平贴边，垂直位置不变
    else if ((nearLeft || nearRight) && !nearTop && !nearBottom) {
      if (nearLeft) { x = UI.edgeMargin; edge = "left"; }
      else { x = vw - UI.btnSize - UI.edgeMargin; edge = "right"; }
    }
    // 中间区域 → 往距离最近的边吸附
    else {
      const dL = left;
      const dR = vw - left - UI.btnSize;
      const dT = top;
      const dB = vh - top - UI.btnSize;
      const min = Math.min(dL, dR, dT, dB);
      if (min === dT) { y = UI.edgeMargin; edge = "top"; }
      else if (min === dB) { y = vh - UI.btnSize - UI.edgeMargin; edge = "bottom"; }
      else if (min === dL) { x = UI.edgeMargin; edge = "left"; }
      else { x = vw - UI.btnSize - UI.edgeMargin; edge = "right"; }
    }

    return { x, y, edge };
  }

  /* ========== 主 Widget ========== */

  // 向 background 查询是否被屏蔽
  async function isBlocked(hostname: string): Promise<boolean> {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "IS_BLOCKED", hostname }, (res) => {
        resolve(res?.blocked ?? false);
      });
    });
  }

  async function shouldEnable(): Promise<boolean> {
    const enabled = await Config.get(KEYS.enable, true);
    if (!enabled) return false;

    // 向 background 查询屏蔽状态
    if (await isBlocked(location.hostname)) return false;

    return true;
  }

  (async () => {
    if (!await shouldEnable()) return;
    createWidget();
  })();

  function createWidget() {
    /* ========== Toolbar 定义 ========== */

    const host = document.createElement("div");
    host.id = "hm-widget-host";
    Object.assign(host.style, {
      position: "fixed",
      right: `${UI.edgeMargin}px`,
      bottom: `${UI.edgeMargin}px`,
      zIndex: "2147483647",
    });
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });

    /* ---- 注入 CSS ---- */

    const styleEl = document.createElement("style");
    styleEl.textContent = `
:host { all: initial; }

/* Toolbar 容器：垂直布局，半透明 */
.hm-toolbar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  border-radius: 10px;
  pointer-events: auto;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  line-height: 1.4;

  /* 默认半透明：能看出有东西但不遮挡背后信息 */
  background: rgba(255, 255, 255, 0.15);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255, 255, 255, 0.2);

  /* 平滑过渡 */
  transition: background 0.3s ease, box-shadow 0.3s ease, border-color 0.3s ease;
}

/* hover toolbar 时变为正常 */
.hm-toolbar:hover {
  background: rgba(255, 255, 255, 0.95);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
  border-color: rgba(0, 0, 0, 0.08);
}

/* Toolbar 按钮 */
.hm-toolbar-btn {
  position: relative;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  cursor: pointer;
  border-radius: 8px;
  transition: background 0.15s, transform 0.1s, opacity 0.3s ease;
  user-select: none;
  -webkit-user-drag: none;
  border: none;
  background: transparent;
  padding: 0;

  /* 按钮默认也半透明 */
  opacity: 0.5;
}

/* hover toolbar 时按钮变为正常 */
.hm-toolbar:hover .hm-toolbar-btn {
  opacity: 1;
}

.hm-toolbar-btn:hover {
  background: rgba(0, 0, 0, 0.08);
  transform: scale(1.1);
}

.hm-toolbar-btn:active {
  transform: scale(0.95);
}

.hm-toolbar-btn.active {
  background: #2563eb;
  opacity: 1;
}

/* 收藏按钮状态 */
.hm-toolbar-btn[data-state="marked"] {
  background: #2563eb !important;
  opacity: 1 !important;
}
.hm-toolbar-btn[data-state="marked-half"] {
  background: repeating-linear-gradient(
    45deg,
    #2563eb,
    #2563eb 4px,
    #93c5fd 4px,
    #93c5fd 8px
  ) !important;
  opacity: 1 !important;
}
.hm-toolbar-btn[data-state="error"] {
  background: #f59e0b !important;
  opacity: 1 !important;
}

/* 加载动画 */
.hm-toolbar-btn.loading {
  position: relative;
  color: transparent !important;
  pointer-events: none;
}
.hm-toolbar-btn.loading::after {
  content: "";
  position: absolute;
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: hm-spin 0.6s linear infinite;
}
@keyframes hm-spin { to { transform: rotate(360deg); } }

/* ---- 收藏面板（右键弹出） ---- */
.hm-panel-wrap {
  position: absolute;
  bottom: 0;
  right: 100%;
  margin-right: 8px;
  width: ${UI.panelWidth}px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;
  z-index: 0;
}

.hm-toolbar.show .hm-panel-wrap {
  opacity: 1;
  pointer-events: auto;
}

/* 面板方向：根据 toolbar 位置决定 */
/* 默认：bottom-right → 面板在左边 */
.hm-toolbar[data-edge="bottom-right"] .hm-panel-wrap,
.hm-toolbar[data-edge="top-right"] .hm-panel-wrap,
.hm-toolbar[data-edge="right"] .hm-panel-wrap {
  right: 100%;
  left: auto;
  margin-right: 8px;
  margin-left: 0;
}

/* bottom-left / top-left / left → 面板在右边 */
.hm-toolbar[data-edge="bottom-left"] .hm-panel-wrap,
.hm-toolbar[data-edge="top-left"] .hm-panel-wrap,
.hm-toolbar[data-edge="left"] .hm-panel-wrap {
  right: auto;
  left: 100%;
  margin-right: 0;
  margin-left: 8px;
}

/* bottom-* → 面板在上方 */
.hm-toolbar[data-edge="bottom-left"] .hm-panel-wrap,
.hm-toolbar[data-edge="bottom-right"] .hm-panel-wrap,
.hm-toolbar[data-edge="bottom"] .hm-panel-wrap {
  bottom: 0;
  top: auto;
}

/* top-* → 面板在下方 */
.hm-toolbar[data-edge="top-left"] .hm-panel-wrap,
.hm-toolbar[data-edge="top-right"] .hm-panel-wrap,
.hm-toolbar[data-edge="top"] .hm-panel-wrap {
  bottom: auto;
  top: 0;
}

/* left / right → 面板垂直居下对齐（往上展开） */
.hm-toolbar[data-edge="left"] .hm-panel-wrap,
.hm-toolbar[data-edge="right"] .hm-panel-wrap {
  bottom: 0;
  top: auto;
}

.hm-panel {
  width: ${UI.panelWidth}px;
  box-sizing: border-box;
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  background: #fff;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-radius: 10px;
}

/* 头部行：状态 + 关闭按钮 */
.hm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.hm-status { font-size: 11px; color: #888; }
.hm-status.marked { color: #16a34a; }
.hm-close {
  background: none;
  border: none;
  font-size: 16px;
  line-height: 1;
  color: #bbb;
  cursor: pointer;
  padding: 0 2px;
}
.hm-close:hover { color: #333; }

/* 标题（文本态） */
.hm-title {
  font-weight: 600;
  font-size: 13px;
  color: #1a1a1a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 4px;
  border: 1px solid transparent;
  transition: border-color 0.15s;
}
.hm-title:hover { border-color: #e0e0e0; }

/* 标题（输入态） */
.hm-title-input {
  width: 100%;
  font-size: 13px;
  font-weight: 600;
  padding: 4px 6px;
  border: 1px solid #2563eb;
  border-radius: 4px;
  outline: none;
  box-sizing: border-box;
}

/* 分类下拉 */
.hm-select {
  width: 100%;
  padding: 5px 8px;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  font-size: 12px;
  background: #fafafa;
  color: #333;
  outline: none;
  transition: border-color 0.15s;
}
.hm-select:focus { border-color: #2563eb; }

/* 新增分类行 */
.hm-new-cat {
  display: flex;
  gap: 6px;
}
.hm-new-cat-input {
  flex: 1;
  padding: 4px 8px;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  font-size: 12px;
  outline: none;
}
.hm-new-cat-input:focus { border-color: #2563eb; }

/* Tag 容器 */
.hm-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 2px 0;
}
.hm-tag {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  background: #f0f4ff;
  color: #2563eb;
  border: 1px solid #d0dcf8;
  border-radius: 20px;
  font-size: 11px;
  cursor: pointer;
  user-select: none;
  transition: all 0.15s;
}
.hm-tag:hover { background: #e0eaff; }
.hm-tag.selected {
  background: #2563eb;
  color: #fff;
  border-color: #2563eb;
}

/* 操作按钮行 */
.hm-actions {
  display: flex;
  gap: 8px;
}
.hm-btn-confirm {
  flex: 1;
  padding: 7px 0;
}
.hm-btn-delete {
  flex: 1;
  padding: 7px 0;
  background: #fee2e2 !important;
  color: #dc2626 !important;
}
.hm-btn-delete:hover { background: #fca5a5 !important; }

.hm-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  border: none;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s, transform 0.1s;
  user-select: none;
}
.hm-action:active { transform: scale(0.96); }
.hm-action-primary { background: #2563eb; color: #fff; }
.hm-action-primary:hover { background: #1d4ed8; }
.hm-action-primary:disabled { background: #93c5fd; cursor: not-allowed; }
.hm-action-success { background: #16a34a; color: #fff; }
.hm-action-danger { background: none; color: #999; padding: 4px 8px; font-size: 11px; }
.hm-action-danger:hover { background: #fee2e2; color: #dc2626; }

.hm-divider { height: 1px; background: #eee; margin: 2px 0; }

.hm-toast {
  background: #fee2e2;
  color: #dc2626;
  border-radius: 4px;
  padding: 4px 8px;
  font-size: 11px;
  text-align: center;
  animation: hm-fadeIn 0.2s ease;
}
@keyframes hm-fadeIn {
  from { opacity: 0; transform: translateY(-4px); }
  to   { opacity: 1; transform: translateY(0); }
}
`;
    shadow.appendChild(styleEl);

    /* ========== 收藏面板（右键弹出） ========== */

    // 面板头部：收藏状态 + 关闭按钮
    const statusEl = h("div", { className: "hm-status" });
    const closeBtn = h("button", { type: "button", className: "hm-close" }, "×");
    const headerRow = h("div", { className: "hm-header" }, statusEl, closeBtn);

    // 表单（包含所有可提交字段）
    const form = document.createElement("form");
    form.className = "hm-form";

    // URL 隐藏字段
    const urlInput = h("input", { type: "hidden", name: "url", value: location.href });
    form.appendChild(urlInput);

    // Page.Title（显示用 div + 隐藏 input 提交）
    const titleEl = h("div", { className: "hm-title" }, document.title || location.hostname);
    titleEl.title = document.title || location.href;
    const titleInput = h("input", { className: "hm-title-input", type: "text", name: "title", value: document.title || "" });
    titleInput.style.display = "none";

    // 分类下拉（最后一个选项是"新增分类"）
    const catSelect = h("select", { className: "hm-select", name: "category" });
    catSelect.innerHTML = '<option value="">不分类</option>';

    // 新增分类输入框（默认隐藏）
    const newCatRow = h("div", { className: "hm-new-cat" });
    const newCatInput = h("input", { className: "hm-new-cat-input", type: "text", name: "newCategory", placeholder: "输入新分类名称" });
    newCatRow.append(newCatInput);
    newCatRow.style.display = "none";

    // 常用 Tag 列表（checkbox 隐藏，span 显示）
    const tagContainer = h("div", { className: "hm-tags" });

    // 操作按钮行
    const submitBtn = h("button", { type: "submit", className: "hm-action hm-action-primary hm-btn-confirm" }, "确认");
    const deleteBtn = h("button", { type: "button", className: "hm-action hm-action-danger hm-btn-delete" }, "删除");
    const actionRow = h("div", { className: "hm-actions" }, submitBtn, deleteBtn);

    const divider1 = h("div", { className: "hm-divider" });
    const divider2 = h("div", { className: "hm-divider" });

    form.append(
      titleEl, titleInput,
      catSelect, newCatRow,
      divider1,
      tagContainer,
      divider2,
      actionRow
    );

    const panel = h("div", { className: "hm-panel" }, headerRow, form);

    const panelWrap = h("div", { className: "hm-panel-wrap" }, panel);

    /* ========== Toolbar 按钮 ========== */

    // 收藏按钮（左键：快速收藏，右键：打开面板）
    const bookmarkBtn = h("div", { className: "hm-toolbar-btn", title: "左键：快速收藏 | 右键：打开面板" }, "📌");

    // 收藏夹按钮（左键：打开/关闭收藏夹）
    const folderBtn = h("div", { className: "hm-toolbar-btn", title: "收藏夹" }, "📁");

    // Toolbar 容器（默认在右下角）
    const toolbar = h("div", { className: "hm-toolbar", "data-edge": "bottom-right" }, panelWrap, bookmarkBtn, folderBtn);
    shadow.appendChild(toolbar);

    /* ========== 状态 ========== */

    let markStatus: MarkStatus = MarkStatus.No;
    let loading = false;
    let categories: Category[] = [];
    let selectedTags: Set<string> = new Set();
    let titleEditing = false;
    let ctrlPressed = false;

    // Ctrl 键监听（用于 half 状态下强制删除/收藏）
    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        ctrlPressed = true;
        if (markStatus === MarkStatus.Half) {
          render();
        }
      }
    });
    document.addEventListener('keyup', (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        ctrlPressed = false;
        if (markStatus === MarkStatus.Half) {
          render();
        }
      }
    });

    // 常用 Tag 定义
    const COMMON_TAGS = ["收藏", "待读", "重要", "参考", "教程"];

    /* ========== 渲染 ========== */

    function render() {
      if (!serverAlive) {
        statusEl.textContent = "未连接";
        statusEl.className = "hm-status";
        submitBtn.textContent = "收藏";
        submitBtn.className = "hm-action hm-action-primary hm-btn-confirm";
        submitBtn.disabled = true;
        deleteBtn.style.display = "none";
        bookmarkBtn.dataset.state = "error";
      } else if (markStatus === MarkStatus.Full) {
        statusEl.textContent = "已收藏";
        statusEl.className = "hm-status marked";
        submitBtn.textContent = "确认";
        submitBtn.className = "hm-action hm-action-primary hm-btn-confirm";
        submitBtn.disabled = false;
        deleteBtn.style.display = "";
        deleteBtn.disabled = false;
        deleteBtn.style.opacity = "1";
        deleteBtn.style.cursor = "pointer";
        bookmarkBtn.dataset.state = "marked";
      } else if (markStatus === MarkStatus.Half) {
        statusEl.textContent = "已收藏(标准URL匹配)";
        statusEl.className = "hm-status marked";
        submitBtn.textContent = "确认";
        submitBtn.className = "hm-action hm-action-primary hm-btn-confirm";
        submitBtn.disabled = false;
        deleteBtn.style.display = "";
        // half 状态下，Ctrl 按下才可点击删除
        deleteBtn.disabled = !ctrlPressed;
        deleteBtn.style.opacity = ctrlPressed ? "1" : "0.5";
        deleteBtn.style.cursor = ctrlPressed ? "pointer" : "not-allowed";
        bookmarkBtn.dataset.state = "marked-half";
      } else {
        statusEl.textContent = "未收藏";
        statusEl.className = "hm-status";
        submitBtn.textContent = "收藏";
        submitBtn.className = "hm-action hm-action-primary hm-btn-confirm";
        submitBtn.disabled = false;
        deleteBtn.style.display = "none";
        delete bookmarkBtn.dataset.state;
      }

      if (loading) {
        submitBtn.classList.add("loading");
        submitBtn.disabled = true;
        bookmarkBtn.classList.add("loading");
      } else {
        submitBtn.classList.remove("loading");
        submitBtn.disabled = !serverAlive;
        bookmarkBtn.classList.remove("loading");
      }
    }

    function renderCategories() {
      const currentVal = catSelect.value;
      catSelect.innerHTML = '<option value="">不分类</option>' +
        categories.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("") +
        '<option value="__new__">＋ 新增分类</option>';
      if (currentVal && (categories.some(c => c.name === currentVal) || currentVal === "__new__")) {
        catSelect.value = currentVal;
      }
    }

    function renderTags() {
      tagContainer.innerHTML = "";
      for (const tag of COMMON_TAGS) {
        const el = document.createElement("span");
        el.className = "hm-tag" + (selectedTags.has(tag) ? " selected" : "");
        el.textContent = tag;
        el.addEventListener("click", (e: Event) => {
          e.stopPropagation();
          if (selectedTags.has(tag)) {
            selectedTags.delete(tag);
            el.classList.remove("selected");
          } else {
            selectedTags.add(tag);
            el.classList.add("selected");
          }
        });
        tagContainer.appendChild(el);
      }
    }

    /* ========== 标题编辑 ========== */

    function startTitleEdit() {
      titleEditing = true;
      titleEl.style.display = "none";
      titleInput.style.display = "";
      titleInput.value = titleEl.textContent || "";
      titleInput.focus();
      titleInput.select();
    }

    function finishTitleEdit() {
      titleEditing = false;
      const val = titleInput.value.trim();
      if (val) {
        titleEl.textContent = val;
        titleEl.title = val;
      }
      titleEl.style.display = "";
      titleInput.style.display = "none";
    }

    titleEl.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      if (!titleEditing) startTitleEdit();
    });
    titleInput.addEventListener("keydown", (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter") finishTitleEdit();
      if (e.key === "Escape") {
        titleInput.value = titleEl.textContent || "";
        finishTitleEdit();
      }
    });
    titleInput.addEventListener("blur", (e: FocusEvent) => {
      e.stopPropagation();
      finishTitleEdit();
    });

    /* ========== 操作 ========== */

    async function toggleBookmark(e?: MouseEvent) {
      if (loading) return;
      loading = true;
      render();

      const formData = new FormData(form);
      const url = location.href;
      const title = formData.get("title") as string;

      // Ctrl + 点击：强制收藏当前 URL（用于 Half 状态）
      const forceMark = e?.ctrlKey && markStatus === MarkStatus.Half;

      if (forceMark || markStatus === MarkStatus.No) {
        const result = await doBookmark(url, title);
        if (result.success) {
          markStatus = MarkStatus.Full;
          showPanel();
        } else showToast(result.error || "收藏失败");
      } else {
        const result = await doUnbookmark(url);
        if (result.success) markStatus = MarkStatus.No;
        else showToast(result.error || "取消失败");
      }

      loading = false;
      render();
    }

    // 表单提交：收集数据 → 调用 service.save()
    async function confirmChanges() {
      if (loading) return;

      const formData = new FormData(form);
      const category = catSelect.value !== "__new__"
        ? (formData.get("category") as string)
        : undefined;
      const newCategory = catSelect.value === "__new__"
        ? (formData.get("newCategory") as string)
        : undefined;

      // 如果是新增分类但没有输入名称
      if (catSelect.value === "__new__" && !newCategory) {
        showToast("请输入分类名称");
        return;
      }

      loading = true;
      render();

      const service = await getService();
      const result = await service.save({
        url: formData.get("url") as string,
        title: formData.get("title") as string,
        category,
        newCategory,
        tagsToAdd: selectedTags.size > 0 ? [...selectedTags] : undefined,
        bookmarked: markStatus !== MarkStatus.No,
      });

      if (!result.success) {
        showToast(result.error || "操作失败");
      } else {
        markStatus = MarkStatus.Full;
        // 保存选中的分类
        if (category) {
          await Config.saveLastCategory(category);
        }
        // 刷新分类列表
        categories = await loadCategories();
        renderCategories();
        showToast("已保存");
      }

      loading = false;
      render();
      setTimeout(hidePanel, 800);
    }

    async function removeBookmark() {
      if (loading) return;
      loading = true;
      render();

      // half 状态下需要 Ctrl 键才能删除，且 force 为 true
      const isHalf = markStatus === MarkStatus.Half;
      const force = isHalf && ctrlPressed;

      const result = await doUnbookmark(location.href, force);
      if (result.success) {
        markStatus = MarkStatus.No;
        hidePanel();
      } else showToast(result.error || "删除失败");

      loading = false;
      render();
    }

    function handleCategoryChange() {
      if (catSelect.value === "__new__") {
        newCatRow.style.display = "flex";
        newCatInput.focus();
        return;
      }
      // 选择普通分类：不做即时切换，由"确认"统一处理
    }

    newCatInput.addEventListener("keydown", (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter") confirmChanges();
      if (e.key === "Escape") {
        newCatRow.style.display = "none";
        catSelect.value = "";
      }
    });

    function showToast(msg: string) {
      panel.querySelector(".hm-toast")?.remove();
      const toast = document.createElement("div");
      toast.className = "hm-toast";
      toast.textContent = msg;
      form.insertBefore(toast, actionRow);
      setTimeout(() => toast.remove(), 2500);
    }

    /* ========== 面板打开/隐藏逻辑 ========== */

    async function showPanel() {
      toolbar.classList.add("show");
      // 恢复上次选中的分类
      const lastCategory = await Config.getLastCategory();
      if (lastCategory && categories.some(c => c.name === lastCategory)) {
        catSelect.value = lastCategory;
      }
    }

    function hidePanel() {
      toolbar.classList.remove("show");
    }

    // 点击页面其他地方隐藏面板
    document.addEventListener("mousedown", (e) => {
      if (!host.contains(e.target as Node)) {
        hidePanel();
      }
    }, true);

    /* ========== 事件绑定 ========== */

    // 收藏按钮：左键点击 → 快速收藏/取消（Alt+点击在 Half 状态下强制收藏）
    bookmarkBtn.addEventListener("click", (e: MouseEvent) => {
      e.stopPropagation();
      toggleBookmark(e);
    });

    // 收藏按钮：右键点击 → 打开面板
    bookmarkBtn.addEventListener("contextmenu", (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      showPanel();
    });

    // 表单提交事件
    form.addEventListener("submit", (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      confirmChanges();
    });

    deleteBtn.addEventListener("click", (e: Event) => { e.stopPropagation(); removeBookmark(); });
    closeBtn.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      hidePanel();
    });
    catSelect.addEventListener("change", (e: Event) => { e.stopPropagation(); handleCategoryChange(); });

    panel.addEventListener("mousedown", (e: MouseEvent) => e.stopPropagation());
    panel.addEventListener("mouseup", (e: MouseEvent) => e.stopPropagation());
    panelWrap.addEventListener("mousedown", (e: MouseEvent) => e.stopPropagation());

    /* ========== 拖拽逻辑 ========== */

    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let hostX = 0;
    let hostY = 0;
    let justDragged = false;

    function getRect(): { left: number; top: number } {
      const r = host.getBoundingClientRect();
      return { left: r.left, top: r.top };
    }

    function updateHost(x: number, y: number) {
      host.style.left = `${x}px`;
      host.style.top = `${y}px`;
      host.style.right = 'auto';
      host.style.bottom = 'auto';
      hostX = x;
      hostY = y;
    }

    // 计算 Toolbar 尺寸（用于吸附计算）
    function getToolbarSize(): { width: number; height: number } {
      const rect = toolbar.getBoundingClientRect();
      return { width: rect.width || 48, height: rect.height || 84 };
    }

    // 吸附计算（适配 Toolbar 尺寸）
    function calcToolbarSnap(left: number, top: number, vw: number, vh: number): { x: number; y: number; edge: Edge } {
      const { width: tw, height: th } = getToolbarSize();
      const margin = UI.edgeMargin;
      const snapRange = UI.snapRange;

      const nearLeft = left < snapRange;
      const nearRight = (vw - left - tw) < snapRange;
      const nearTop = top < snapRange;
      const nearBottom = (vh - top - th) < snapRange;

      let x = left;
      let y = top;
      let edge: Edge = "right";

      // 四角
      if (nearLeft && nearTop) {
        x = margin; y = margin; edge = "top-left";
      } else if (nearRight && nearTop) {
        x = vw - tw - margin; y = margin; edge = "top-right";
      } else if (nearLeft && nearBottom) {
        x = margin; y = vh - th - margin; edge = "bottom-left";
      } else if (nearRight && nearBottom) {
        x = vw - tw - margin; y = vh - th - margin; edge = "bottom-right";
      }
      // 只靠近上/下
      else if ((nearTop || nearBottom) && !nearLeft && !nearRight) {
        if (nearTop) { y = margin; edge = "top"; }
        else { y = vh - th - margin; edge = "bottom"; }
      }
      // 只靠近左/右
      else if ((nearLeft || nearRight) && !nearTop && !nearBottom) {
        if (nearLeft) { x = margin; edge = "left"; }
        else { x = vw - tw - margin; edge = "right"; }
      }
      // 中间区域 → 往距离最近的边吸附
      else {
        const dL = left;
        const dR = vw - left - tw;
        const dT = top;
        const dB = vh - top - th;
        const min = Math.min(dL, dR, dT, dB);
        if (min === dT) { y = margin; edge = "top"; }
        else if (min === dB) { y = vh - th - margin; edge = "bottom"; }
        else if (min === dL) { x = margin; edge = "left"; }
        else { x = vw - tw - margin; edge = "right"; }
      }

      // 设置面板方向
      toolbar.dataset.edge = edge;

      return { x, y, edge };
    }

    // 拖拽样式
    const dragStyle = document.createElement("style");
    dragStyle.textContent = `
.hm-toolbar.dragging {
  opacity: 0.8 !important;
  background: rgba(255, 255, 255, 0.95) !important;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25) !important;
  transition: none !important;
}
`;
    shadow.appendChild(dragStyle);

    // 拖拽事件绑定（在第一个按钮上触发）
    bookmarkBtn.addEventListener("mousedown", (e: MouseEvent) => {
      if (loading || e.button !== 0) return;

      const rect = getRect();
      dragStartX = e.clientX - rect.left;
      dragStartY = e.clientY - rect.top;

      let moved = false;
      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - e.clientX;
        const dy = ev.clientY - e.clientY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (!moved && dist < UI.dragThreshold) return;

        moved = true;
        if (!isDragging) {
          isDragging = true;
          toolbar.classList.add("dragging");
          hidePanel();
        }
        updateHost(ev.clientX - dragStartX, ev.clientY - dragStartY);
      };

      const onUp = () => {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        isDragging = false;

        if (moved) {
          justDragged = true;
          const snapped = calcToolbarSnap(hostX, hostY, window.innerWidth, window.innerHeight);
          updateHost(snapped.x, snapped.y);
          toolbar.classList.remove("dragging");

          // 保存位置
          try {
            chrome.storage.local.set({
              [KEYS.position]: { x: snapped.x, y: snapped.y, edge: snapped.edge }
            });
          } catch { /* ignore */ }

          // 防止拖拽后触发点击
          setTimeout(() => { justDragged = false; }, 100);
        }
      };

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });

    // 收藏按钮点击时检查是否刚拖拽完
    bookmarkBtn.addEventListener("click", (e: MouseEvent) => {
      if (justDragged) {
        e.stopPropagation();
        justDragged = false;
        return;
      }
    }, true); // 使用捕获阶段，优先于其他点击事件

    /* ========== Iframe 收藏夹 ========== */

    let sidebarIframe: HTMLIFrameElement | null = null;
    let sidebarResizer: HTMLDivElement | null = null;
    let sidebarVisible = false;
    const SIDEBAR_MIN_WIDTH = 320;

    // 检测当前站点（简化版，从 URL 提取）
    function detectSite(url: string): string {
      try {
        const u = new URL(url);
        return u.hostname;
      } catch {
        return '';
      }
    }

    let currentSite = detectSite(location.href);

    // 收藏夹按钮：左键点击 → 打开/关闭收藏夹
    folderBtn.addEventListener("click", (e: MouseEvent) => {
      e.stopPropagation();
      toggleSidebar();
    });

    function toggleSidebar() {
      if (sidebarVisible) {
        hideSidebar();
      } else {
        showSidebar();
      }
    }

    function showSidebar() {
      if (!sidebarIframe) {
        // 创建 iframe
        sidebarIframe = document.createElement('iframe');
        sidebarIframe.id = 'hm-sidebar-iframe';

        // 设置 URL 参数
        const params = new URLSearchParams({
          site: currentSite || '',
          url: location.href,
          title: document.title
        });

        sidebarIframe.src = chrome.runtime.getURL(
          `embed_hypermark.html?${params.toString()}`
        );

        // 样式设置
        Object.assign(sidebarIframe.style, {
          position: 'fixed',
          top: '0',
          right: '0',
          width: '320px',
          height: '100vh',
          border: 'none',
          zIndex: '2147483646',  // 低于 toolbar 的 2147483647
          boxShadow: '-2px 0 8px rgba(0, 0, 0, 0.1)',
          transition: 'transform 0.3s ease',
          transform: 'translateX(100%)' // 初始隐藏在右侧外
        });

        // 创建拖动手柄
        sidebarResizer = document.createElement('div');
        Object.assign(sidebarResizer.style, {
          position: 'fixed',
          top: '0',
          right: '320px',
          width: '5px',
          height: '100vh',
          cursor: 'col-resize',
          zIndex: '2147483647',
          background: 'transparent'
        });

        // 拖动逻辑
        sidebarResizer.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const startX = e.clientX;
          const startWidth = sidebarIframe!.offsetWidth;
          sidebarIframe!.style.transition = 'none';
          // 拖动时禁用 iframe 的 pointer-events，防止事件被截获
          sidebarIframe!.style.pointerEvents = 'none';

          const onMouseMove = (e: MouseEvent) => {
            e.preventDefault();
            const diff = startX - e.clientX;
            const newWidth = Math.max(SIDEBAR_MIN_WIDTH, startWidth + diff);
            sidebarIframe!.style.width = newWidth + 'px';
            sidebarResizer!.style.right = newWidth + 'px';
          };

          const onMouseUp = () => {
            sidebarIframe!.style.pointerEvents = '';
            sidebarIframe!.style.transition = 'transform 0.3s ease';
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
          };

          document.addEventListener('mousemove', onMouseMove);
          document.addEventListener('mouseup', onMouseUp);
        });

        document.body.appendChild(sidebarResizer);
        document.body.appendChild(sidebarIframe);

        // 等待 iframe 加载完成后显示
        sidebarIframe.onload = () => {
          requestAnimationFrame(() => {
            if (sidebarIframe) {
              sidebarIframe.style.transform = 'translateX(0)';
              if (sidebarResizer) sidebarResizer.style.display = 'block';
            }
          });
        };
      } else {
        // 已存在，直接显示
        sidebarIframe.style.transform = 'translateX(0)';
        if (sidebarResizer) sidebarResizer.style.display = 'block';
      }

      sidebarVisible = true;
      folderBtn.classList.add('active');
    }

    function hideSidebar() {
      if (sidebarIframe) {
        sidebarIframe.style.transform = 'translateX(100%)';
      }
      if (sidebarResizer) {
        sidebarResizer.style.display = 'none';
      }
      sidebarVisible = false;
      folderBtn.classList.remove('active');
    }

    // SPA URL 变化检测
    let lastUrl = location.href;

    // hyperId 缓存（收藏按钮 hover 显示用，URL 变化时清除）
    let hyperIdCache: string | null = null;
    let hyperIdFetching = false;

    function handleUrlChange() {
      if (location.href === lastUrl) return;
      lastUrl = location.href;

      // URL 变化时清除 hyperId 缓存
      hyperIdCache = null;

      // 更新当前站点
      const newSite = detectSite(location.href);
      if (newSite !== currentSite) {
        currentSite = newSite;

        // 通知 iframe 更新（如果已打开）
        if (sidebarIframe && sidebarVisible) {
          sidebarIframe.contentWindow?.postMessage({
            type: 'HYPERMARK_SITE_CHANGE',
            site: currentSite,
            url: location.href,
            title: document.title
          }, '*');
        }
      }
    }

    function setupUrlChangeDetection() {
      // 监听 popstate（浏览器前进/后退）
      window.addEventListener('popstate', handleUrlChange);

      // 监听 pushState/replaceState（SPA 路由切换）
      const originalPushState = history.pushState;
      const originalReplaceState = history.replaceState;

      history.pushState = function (...args) {
        originalPushState.apply(this, args);
        handleUrlChange();
      };

      history.replaceState = function (...args) {
        originalReplaceState.apply(this, args);
        handleUrlChange();
      };
    }

    // 页面卸载时清理 iframe
    window.addEventListener('beforeunload', () => {
      if (sidebarResizer) {
        sidebarResizer.remove();
        sidebarResizer = null;
      }
      if (sidebarIframe) {
        sidebarIframe.remove();
        sidebarIframe = null;
      }
    });

    /* ========== 收藏按钮 Hover 显示 HyperId ========== */

    async function fetchHyperId(): Promise<string | null> {
      if (hyperIdCache !== null) return hyperIdCache;
      if (hyperIdFetching) return null;
      hyperIdFetching = true;
      try {
        const apiUrl = await Config.getApiUrl();
        const { http } = createService(apiUrl);
        const result = await http.get<ParseResult>(
          `/api/parse?url=${encodeURIComponent(location.href)}`
        );
        hyperIdCache = result.page?.hyperId ?? null;
        return hyperIdCache;
      } catch {
        return null;
      } finally {
        hyperIdFetching = false;
      }
    }

    const BOOKMARK_TITLE_DEFAULT = "左键：快速收藏 | 右键：打开面板\nCtrl+左键：强制收藏当前URL";

    bookmarkBtn.addEventListener("mouseenter", () => {
      if (hyperIdCache) {
        bookmarkBtn.title = `${BOOKMARK_TITLE_DEFAULT}\nhyperId: ${hyperIdCache}`;
        return;
      }
      bookmarkBtn.title = `${BOOKMARK_TITLE_DEFAULT}\nhyperId: 加载中...`;
      fetchHyperId().then((id) => {
        bookmarkBtn.title = id
          ? `${BOOKMARK_TITLE_DEFAULT}\nhyperId: ${id}`
          : BOOKMARK_TITLE_DEFAULT;
      });
    });

    bookmarkBtn.addEventListener("mouseleave", () => {
      // 恢复默认 title（含缓存的 hyperId）
      bookmarkBtn.title = hyperIdCache
        ? `${BOOKMARK_TITLE_DEFAULT}\nhyperId: ${hyperIdCache}`
        : BOOKMARK_TITLE_DEFAULT;
    });

    /* ========== 链接 Hover 状态显示 ========== */

    const linkStatusBar = document.createElement('div');
    linkStatusBar.id = 'hm-link-status';
    Object.assign(linkStatusBar.style, {
      position: 'fixed',
      bottom: '0',
      right: '0',
      padding: '2px 8px',
      background: '#f9fafb',
      borderTop: '1px solid #e5e7eb',
      borderLeft: '1px solid #e5e7eb',
      fontSize: '12px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      color: '#374151',
      zIndex: '2147483647',
      opacity: '0',
      transition: 'opacity 0.15s ease',
      pointerEvents: 'none',
      maxWidth: '300px',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    });
    document.body.appendChild(linkStatusBar);

    let hoverTimer: ReturnType<typeof setTimeout> | null = null;
    let currentHoverUrl: string | null = null;

    function showLinkStatus(status: string, category: string) {
      const text = category ? `${status} : ${category}` : status;
      linkStatusBar.textContent = text;
      linkStatusBar.style.opacity = '1';
    }

    function hideLinkStatus() {
      linkStatusBar.style.opacity = '0';
    }

    function setupLinkHoverDetection() {
      // 使用事件委托，监听整个文档
      document.addEventListener('mouseover', (e) => {
        const link = (e.target as HTMLElement).closest('a[href]') as HTMLAnchorElement | null;
        if (!link || !link.href) return;

        // 忽略锚点链接和 javascript: 链接
        if (link.href.startsWith('#') || link.href.startsWith('javascript:')) return;

        // 清除之前的定时器
        if (hoverTimer) {
          clearTimeout(hoverTimer);
        }

        currentHoverUrl = link.href;

        // 300ms 防抖
        hoverTimer = setTimeout(async () => {
          // 确认鼠标仍在同一链接上
          if (currentHoverUrl !== link.href) return;

          const url = link.href;

          // 检查缓存
          const cached = getCachedStatus(url);
          if (cached) {
            const statusText = cached.status === MarkStatus.Full ? '✓ 已收藏'
              : cached.status === MarkStatus.Half ? '✓ 已收藏(标准URL匹配)'
              : '○ 未收藏';
            showLinkStatus(statusText, cached.category);
            return;
          }

          // 显示加载状态
          showLinkStatus('⏳ 检查中...', '');

          try {
            const { status, category } = await getLinkStatus(url);

            // 再次确认鼠标仍在同一链接上
            if (currentHoverUrl !== url) return;

            const statusText = status === MarkStatus.Full ? '✓ 已收藏'
              : status === MarkStatus.Half ? '✓ 已收藏(标准URL匹配)'
              : '○ 未收藏';
            const categoryText = category || '';

            // 更新缓存
            setCachedStatus(url, status, categoryText);

            // 显示状态
            showLinkStatus(statusText, categoryText);
          } catch {
            if (currentHoverUrl === url) {
              showLinkStatus('⚠ 检查失败', '');
            }
          }
        }, 300);
      });

      document.addEventListener('mouseout', (e) => {
        const link = (e.target as HTMLElement).closest('a[href]');
        if (link) {
          // 清除定时器
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = null;
          }
          currentHoverUrl = null;

          // 隐藏状态栏
          hideLinkStatus();
        }
      });
    }

    // 页面卸载时清理资源
    window.addEventListener('beforeunload', () => {
      if (hoverTimer) {
        clearTimeout(hoverTimer);
      }
      urlCache.clear();
      linkStatusBar.remove();
    });

    /* ========== 健康状态监听 ========== */

    let serverAlive = true;

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === "HEALTH_STATUS") {
        const wasAlive = serverAlive;
        serverAlive = msg.alive;
        if (serverAlive !== wasAlive) render();
      }
      // 监听分类数据更新
      if (msg.type === "CATEGORIES_UPDATED") {
        categories = msg.categories;
        renderCategories();
      }
      // 监听屏蔽列表变化，如果当前域名被屏蔽则移除 widget
      if (msg.type === "BLOCKLIST_CHANGED") {
        const blocklist = msg.blocklist as string[] || [];
        if (Config.isBlocked(location.hostname, blocklist)) {
          host.remove();
        }
      }
    });

    // 初始化时向后台查询当前健康状态
    chrome.runtime.sendMessage({ type: "GET_HEALTH_STATUS" }, (res) => {
      if (res) {
        serverAlive = res.alive;
        render();
      }
    });

    /* ========== 初始化 ========== */

    async function init() {
      // 恢复保存的位置
      try {
        const saved = await chrome.storage.local.get(KEYS.position);
        const pos = saved[KEYS.position] as { x: number; y: number; edge: Edge } | undefined;
        if (pos) {
          updateHost(pos.x, pos.y);
          if (pos.edge) {
            toolbar.dataset.edge = pos.edge;
          }
        }
      } catch { /* ignore */ }

      markStatus = await checkBookmarked(location.href);
      render();

      categories = await loadCategories();
      renderCategories();
      renderTags();

      // 初始化链接 hover 检测
      setupLinkHoverDetection();

      // 初始化 URL 变化检测（SPA 支持）
      setupUrlChangeDetection();
    }

    init();
  } // end createWidget
})();
