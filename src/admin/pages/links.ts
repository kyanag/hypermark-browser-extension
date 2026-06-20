/**
 * 链接管理页面模块
 */
import type { Link } from "../../core/types";
import { service, categories, sites, allTags } from "../shared/state";
import { escapeHtml, formatDate, showToast } from "../shared/utils";

// 页面状态
let currentPage = 1;
const pageSize = 20;
let totalLinks = 0;
let allLinks: Link[] = [];
let selectedUrls = new Set<string>();
let selectedTags: Set<string> = new Set();
let routesCache: Map<string, string[]> = new Map();

// DOM 元素（延迟初始化）
let el: ReturnType<typeof getElements>;

function getElements() {
  return {
    filterKeyword: document.getElementById("filter-keyword") as HTMLInputElement,
    filterCategory: document.getElementById("filter-category") as HTMLSelectElement,
    filterSite: document.getElementById("filter-site") as HTMLSelectElement,
    filterRoute: document.getElementById("filter-route") as HTMLSelectElement,
    filterTagsContainer: document.getElementById("filter-tags-container")!,
    filterTagsSelected: document.getElementById("filter-tags-selected")!,
    filterTagsDropdown: document.getElementById("filter-tags-dropdown")!,
    filterTagsSearch: document.getElementById("filter-tags-search") as HTMLInputElement,
    filterTagsList: document.getElementById("filter-tags-list")!,
    selectAll: document.getElementById("select-all") as HTMLInputElement,
    linksTbody: document.getElementById("links-tbody")!,
    pagination: document.getElementById("pagination")!,
    batchBar: document.getElementById("batch-bar")!,
    selectedCount: document.getElementById("selected-count")!,
    batchDeleteBtn: document.getElementById("batch-delete-btn")!,
    batchMoveBtn: document.getElementById("batch-move-btn")!,
    clearSelectionBtn: document.getElementById("clear-selection-btn")!,
    moveModal: document.getElementById("move-modal")!,
    moveCategory: document.getElementById("move-category") as HTMLSelectElement,
    moveCancelBtn: document.getElementById("move-cancel-btn")!,
    moveConfirmBtn: document.getElementById("move-confirm-btn")!,
    deleteModal: document.getElementById("delete-modal")!,
    deleteCount: document.getElementById("delete-count")!,
    deleteCancelBtn: document.getElementById("delete-cancel-btn")!,
    deleteConfirmBtn: document.getElementById("delete-confirm-btn")!,
  };
}

/** 初始化（首次加载） */
export async function init() {
  el = getElements();
  bindEvents();
  updateCategorySelects();
  renderSiteOptions();
  await loadLinks();
}

/** 进入页面 */
export function enter() {
  // 切换到此页面时刷新数据（可选）
}

/** 离开页面 */
export function leave() {
  closeTagDropdown();
}

// ---- 事件绑定 ----

function bindEvents() {
  // 筛选变化
  let keywordTimer: number;
  el.filterKeyword.addEventListener("input", () => {
    clearTimeout(keywordTimer);
    keywordTimer = window.setTimeout(() => {
      currentPage = 1;
      loadLinks();
    }, 300);
  });

  el.filterCategory.addEventListener("change", () => {
    currentPage = 1;
    loadLinks();
  });

  el.filterSite.addEventListener("change", async () => {
    const site = el.filterSite.value;
    await loadRoutes(site);
    currentPage = 1;
    loadLinks();
  });

  el.filterRoute.addEventListener("change", () => {
    currentPage = 1;
    loadLinks();
  });

  // Tag 筛选组件
  initTagFilter();

  // 全选
  el.selectAll.addEventListener("change", () => {
    const checked = el.selectAll.checked;
    allLinks.forEach(link => {
      if (checked) {
        selectedUrls.add(link.url);
      } else {
        selectedUrls.delete(link.url);
      }
    });
    updateSelectionUI();
    renderLinks();
  });

  // 批量操作按钮
  el.batchDeleteBtn.addEventListener("click", showDeleteModal);
  el.batchMoveBtn.addEventListener("click", showMoveModal);
  el.clearSelectionBtn.addEventListener("click", clearSelection);

  // 模态框按钮
  el.moveCancelBtn.addEventListener("click", () => hideModal("move-modal"));
  el.moveConfirmBtn.addEventListener("click", batchMove);
  el.deleteCancelBtn.addEventListener("click", () => hideModal("delete-modal"));
  el.deleteConfirmBtn.addEventListener("click", batchDelete);
}

// ---- 分类相关 ----

function updateCategorySelects() {
  updateCategorySelect(el.filterCategory, "全部分类");
  updateCategorySelect(el.moveCategory, "无分类");
}

function updateCategorySelect(select: HTMLSelectElement, defaultText: string) {
  const currentValue = select.value;
  select.innerHTML = `<option value="">${defaultText}</option>`;
  categories.forEach(cat => {
    const option = document.createElement("option");
    option.value = cat.name;
    option.textContent = cat.name;
    select.appendChild(option);
  });
  select.value = currentValue;
}

// ---- 站点相关 ----

function renderSiteOptions() {
  el.filterSite.innerHTML = '<option value="">全部站点</option>';
  sites.forEach(site => {
    const option = document.createElement("option");
    option.value = site.name;
    option.textContent = site.title || site.name;
    el.filterSite.appendChild(option);
  });
}

// ---- Tag 筛选组件 ----

function initTagFilter() {
  el.filterTagsSelected.addEventListener("click", () => {
    const isOpen = el.filterTagsDropdown.style.display !== "none";
    closeTagDropdown();
    if (!isOpen) {
      el.filterTagsDropdown.style.display = "flex";
      renderTagOptions();
      el.filterTagsSearch.focus();
    }
  });

  el.filterTagsSearch.addEventListener("input", () => {
    renderTagOptions();
  });

  document.addEventListener("click", (e) => {
    if (!el.filterTagsContainer.contains(e.target as Node)) {
      closeTagDropdown();
    }
  });
}

function closeTagDropdown() {
  el.filterTagsDropdown.style.display = "none";
  el.filterTagsSearch.value = "";
}

function renderTagOptions() {
  const search = el.filterTagsSearch.value.trim().toLowerCase();
  const filteredTags = search
    ? allTags.filter(t => t.name.toLowerCase().includes(search) || t.title.toLowerCase().includes(search))
    : allTags;

  el.filterTagsList.innerHTML = filteredTags.map(tag => `
    <label class="tag-option">
      <input type="checkbox" value="${escapeHtml(tag.name)}" ${selectedTags.has(tag.name) ? 'checked' : ''}>
      <span>${escapeHtml(tag.title || tag.name)}</span>
    </label>
  `).join("");

  el.filterTagsList.querySelectorAll("input").forEach(cb => {
    cb.addEventListener("change", (e) => {
      const tag = (e.target as HTMLInputElement).value;
      if ((e.target as HTMLInputElement).checked) {
        selectedTags.add(tag);
      } else {
        selectedTags.delete(tag);
      }
      renderSelectedTags();
      currentPage = 1;
      loadLinks();
    });
  });
}

function renderSelectedTags() {
  el.filterTagsSelected.innerHTML = Array.from(selectedTags).map(tag => {
    const tagInfo = allTags.find(t => t.name === tag);
    const display = tagInfo?.title || tag;
    return `
      <span class="tag-item">
        <span>${escapeHtml(display)}</span>
        <span class="tag-remove" data-tag="${escapeHtml(tag)}">&times;</span>
      </span>
    `;
  }).join("");

  el.filterTagsSelected.querySelectorAll(".tag-remove").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const tag = (e.target as HTMLElement).dataset.tag!;
      selectedTags.delete(tag);
      renderSelectedTags();
      renderTagOptions();
      currentPage = 1;
      loadLinks();
    });
  });
}

// ---- 路由相关 ----

async function loadRoutes(site: string) {
  el.filterRoute.innerHTML = '<option value="">全部路由</option>';
  el.filterRoute.disabled = true;

  if (!site) return;

  if (routesCache.has(site)) {
    renderRouteOptions(routesCache.get(site)!);
    return;
  }

  try {
    const result = await service.getLinks({ site, limit: 1000 });
    if (result.success && result.data) {
      const routes = [...new Set(
        result.data.data
          .map(link => link.page?.route)
          .filter(Boolean)
      )] as string[];
      routesCache.set(site, routes);
      renderRouteOptions(routes);
    }
  } catch {
    // 忽略错误
  }
}

function renderRouteOptions(routes: string[]) {
  el.filterRoute.innerHTML = '<option value="">全部路由</option>';
  routes.forEach(route => {
    const option = document.createElement("option");
    option.value = route;
    option.textContent = route;
    el.filterRoute.appendChild(option);
  });
  el.filterRoute.disabled = false;
}

// ---- 链接列表 ----

async function loadLinks() {
  const keyword = el.filterKeyword.value.trim();
  const category = el.filterCategory.value;
  const site = el.filterSite.value;
  const route = el.filterRoute.value;

  const params: any = {
    limit: pageSize,
    offset: (currentPage - 1) * pageSize,
  };
  if (keyword) params.q = keyword;
  if (category) params.category = category;
  if (site) params.site = site;
  if (selectedTags.size > 0) {
    params.tags = Array.from(selectedTags);
  }

  const result = await service.getLinks(params);

  if (result.success && result.data) {
    allLinks = result.data.data;
    totalLinks = result.data.total;

    if (route) {
      allLinks = allLinks.filter(link => link.page?.route === route);
    }

    renderLinks();
    renderPagination();
  } else {
    el.linksTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-5">加载失败</td></tr>';
  }
}

function renderLinks() {
  if (allLinks.length === 0) {
    el.linksTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-5">暂无链接</td></tr>';
    return;
  }

  el.linksTbody.innerHTML = allLinks.map(link => `
    <tr>
      <td>
        <input type="checkbox" class="form-check-input link-checkbox" data-url="${escapeHtml(link.url)}" ${selectedUrls.has(link.url) ? 'checked' : ''}>
      </td>
      <td class="link-title-cell">
        <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(link.title)}&#10;${escapeHtml(link.url)}">${escapeHtml(link.title)}</a>
        ${link.page?.hyperId ? `<div class="hyperid text-muted small" title="${escapeHtml(link.page.hyperId)}">${escapeHtml(link.page.hyperId)}</div>` : ''}
      </td>
      <td>${link.category ? `<span class="badge bg-secondary">${escapeHtml(link.category)}</span>` : '-'}</td>
      <td>${link.page?.site ? escapeHtml(link.page.site) : '-'}</td>
      <td>${link.page?.route ? escapeHtml(link.page.route) : '-'}</td>
      <td>${formatDate(link.createdAt)}</td>
      <td>
        <button class="btn btn-outline-secondary btn-sm delete-btn" data-url="${escapeHtml(link.url)}">删除</button>
      </td>
    </tr>
  `).join("");

  // 绑定 checkbox 事件
  el.linksTbody.querySelectorAll(".link-checkbox").forEach(cb => {
    cb.addEventListener("change", (e) => {
      const url = (e.target as HTMLInputElement).dataset.url!;
      if ((e.target as HTMLInputElement).checked) {
        selectedUrls.add(url);
      } else {
        selectedUrls.delete(url);
      }
      updateSelectionUI();
    });
  });

  // 绑定删除按钮
  el.linksTbody.querySelectorAll(".delete-btn").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      const url = (e.target as HTMLButtonElement).dataset.url!;
      if (confirm("确定要删除这个链接吗？")) {
        await deleteLink(url);
      }
    });
  });
}

// ---- 分页 ----

function renderPagination() {
  const totalPages = Math.ceil(totalLinks / pageSize);
  if (totalPages <= 1) {
    el.pagination.innerHTML = "";
    return;
  }

  let html = '<ul class="pagination mb-0">';
  html += `<li class="page-item ${currentPage === 1 ? 'disabled' : ''}"><a class="page-link" href="#" data-page="${currentPage - 1}">上一页</a></li>`;

  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
      html += `<li class="page-item ${i === currentPage ? 'active' : ''}"><a class="page-link" href="#" data-page="${i}">${i}</a></li>`;
    } else if (i === currentPage - 3 || i === currentPage + 3) {
      html += '<li class="page-item disabled"><span class="page-link">...</span></li>';
    }
  }

  html += `<li class="page-item ${currentPage === totalPages ? 'disabled' : ''}"><a class="page-link" href="#" data-page="${currentPage + 1}">下一页</a></li>`;
  html += '</ul>';

  el.pagination.innerHTML = html;

  el.pagination.querySelectorAll(".page-link").forEach(link => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const page = parseInt((e.target as HTMLElement).dataset.page!);
      if (page && page !== currentPage) {
        currentPage = page;
        loadLinks();
      }
    });
  });
}

// ---- 选择与批量操作 ----

function updateSelectionUI() {
  const count = selectedUrls.size;
  el.batchBar.style.display = count > 0 ? "flex" : "none";
  el.selectedCount.textContent = String(count);

  const allChecked = allLinks.length > 0 && allLinks.every(link => selectedUrls.has(link.url));
  el.selectAll.checked = allChecked;
}

function clearSelection() {
  selectedUrls.clear();
  el.selectAll.checked = false;
  updateSelectionUI();
  renderLinks();
}

function showDeleteModal() {
  el.deleteCount.textContent = String(selectedUrls.size);
  showModal("delete-modal");
}

function showMoveModal() {
  showModal("move-modal");
}

function showModal(id: string) {
  document.getElementById(id)!.classList.add("show");
}

function hideModal(id: string) {
  document.getElementById(id)!.classList.remove("show");
}

async function batchDelete() {
  hideModal("delete-modal");

  const urls = Array.from(selectedUrls);
  let successCount = 0;

  for (const url of urls) {
    const result = await service.remove(url);
    if (result.success) {
      successCount++;
    }
  }

  showToast(`成功删除 ${successCount} 个链接`);
  clearSelection();
  await loadLinks();
}

async function batchMove() {
  hideModal("move-modal");

  const category = el.moveCategory.value;
  const urls = Array.from(selectedUrls);
  let successCount = 0;

  for (const url of urls) {
    const link = allLinks.find(l => l.url === url);
    if (link) {
      const result = await (service as any).save({
        url: link.url,
        title: link.title,
        category: category || undefined,
        bookmarked: true,
      });
      if (result.success) {
        successCount++;
      }
    }
  }

  showToast(`成功移动 ${successCount} 个链接`);
  clearSelection();
  await loadLinks();
}

async function deleteLink(url: string) {
  const result = await service.remove(url);
  if (result.success) {
    showToast("删除成功");
    selectedUrls.delete(url);
    updateSelectionUI();
    await loadLinks();
  } else {
    showToast("删除失败");
  }
}
