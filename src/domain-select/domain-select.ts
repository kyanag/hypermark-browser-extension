import './domain-select.css';

const sourceDomainEl = document.getElementById("source-domain")!;
const siteListContainer = document.getElementById("site-list-container")!;
const manualDomainInput = document.getElementById("manual-domain") as HTMLInputElement;
const submitBtn = document.getElementById("submit-btn") as HTMLButtonElement;
const closeBtn = document.getElementById("close-btn")!;
const toastEl = document.getElementById("toast")!;

let selectDomain: string = "";

// 发送消息到 background
function sendMessage(type: string, data: Record<string, unknown> = {}): Promise<{ success: boolean; data?: unknown; error?: string }> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, ...data }, resolve);
  });
}

// 显示提示
function showToast(msg: string, duration = 2000) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  setTimeout(() => toastEl.classList.remove("show"), duration);
}

// 渲染站点列表
function renderSiteList(sites: Array<{ name: string; title: string }>) {
  if (!sites.length) {
    siteListContainer.innerHTML = '<div class="loading">暂无站点</div>';
    return;
  }

  let html = '<div class="site-list">';
  // 只显示前 5 个
  const displaySites = sites.slice(0, 5);

  html += displaySites
    .map(
      (s) => `
    <div class="site-item" data-site="${esc(s.name)}">
      <span class="site-title">${esc(s.title || s.name)}</span>
      <span class="site-domain">${esc(s.name)}</span>
    </div>`
    )
    .join("");

  if (sites.length > 5) {
    html += `<div style="text-align:center;color:#999;font-size:12px;margin-top:4px;">共 ${sites.length} 个站点，可通过下方手动输入</div>`;
  }

  html += "</div>";
  siteListContainer.innerHTML = html;

  // 绑定点击事件
  siteListContainer.querySelectorAll(".site-item").forEach((item) => {
    item.addEventListener("click", async () => {
      const siteName = (item as HTMLElement).dataset.site!;
      await doMapDomain(siteName);
    });
  });
}

// 执行映射
async function doMapDomain(siteName: string) {
  submitBtn.disabled = true;
  submitBtn.textContent = "映射中...";

  const res = await sendMessage("ADD_DOMAIN_CNAME", {
    domain: selectDomain,
    cname: siteName,
  });

  if (res.success) {
    showToast(`已将 ${selectDomain} 映射到 ${siteName}`);
    setTimeout(() => window.close(), 1500);
  } else {
    showToast(res.error || "映射失败", 3000);
  }

  submitBtn.disabled = false;
  submitBtn.textContent = "映射";
}

// 加载数据
async function init() {
  // 读取暂存的源域名
  const result = await chrome.storage.local.get("hypermark_select_domain");
  selectDomain = (result["hypermark_select_domain"] as string) || "";
  sourceDomainEl.textContent = selectDomain || "-";

  // 读取暂存的站点列表
  const sitesResult = await chrome.storage.local.get("hypermark_select_sites");
  const sites = (sitesResult["hypermark_select_sites"] as Array<{ name: string; title: string }>) || [];

  if (sites.length) {
    renderSiteList(sites);
  } else {
    // 通过 background 获取
    const res = await sendMessage("GET_SITES");
    if (res.success && Array.isArray(res.data)) {
      renderSiteList(res.data as Array<{ name: string; title: string }>);
    } else {
      siteListContainer.innerHTML = '<div class="loading">获取站点失败</div>';
    }
  }
}

// 手动输入提交
submitBtn.addEventListener("click", async () => {
  const cname = manualDomainInput.value.trim();
  if (!cname) {
    showToast("请输入目标域名");
    return;
  }
  if (!selectDomain) {
    showToast("未获取到源域名");
    return;
  }
  await doMapDomain(cname);
});

// 回车键提交
manualDomainInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitBtn.click();
});

// 关闭按钮
closeBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "CLOSE_DOMAIN_SELECT" });
  window.close();
});

function esc(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

init();
