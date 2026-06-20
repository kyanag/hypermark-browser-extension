import "../styles/popup.css";
import { Config } from "../core";

// DOM 元素
const urlDisplay = document.getElementById("url-display")!;
const blocklistBtn = document.getElementById("blocklist-btn") as HTMLButtonElement;
const blocklistBtnText = document.getElementById("blocklist-btn-text")!;
const blocklistBtnDomain = document.getElementById("blocklist-btn-domain")!;
const advancedBtn = document.getElementById("advanced-btn")!;
const advancedSection = document.getElementById("advanced-section")!;
const blocklistInput = document.getElementById("blocklist-input") as HTMLInputElement;
const addBtn = document.getElementById("add-btn")!;
const blocklistItems = document.getElementById("blocklist-items")!;
const adminBtn = document.getElementById("admin-btn")!;

let currentUrl = "";
let matchedRule: string | null = null; // 命中的通配符规则

// 向 background 查询是否被屏蔽
async function checkBlocked(hostname: string): Promise<{ blocked: boolean; rule: string | null }> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "IS_BLOCKED", hostname }, (res) => {
      resolve(res ?? { blocked: false, rule: null });
    });
  });
}

// 初始化
async function init() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab.url) {
      urlDisplay.textContent = "无法获取当前页面";
      blocklistBtn.disabled = true;
      return;
    }

    currentUrl = tab.url;
    const domain = new URL(currentUrl).hostname;
    urlDisplay.textContent = domain;

    // 等待 DOM 渲染完成后更新按钮
    requestAnimationFrame(async () => {
      await updateBlocklistBtn();
      await renderBlocklist();
    });
  } catch {
    urlDisplay.textContent = "获取页面信息失败";
    blocklistBtn.disabled = true;
  }
}

// 更新隐藏按钮状态
async function updateBlocklistBtn() {
  if (!currentUrl) return;
  try {
    const domain = new URL(currentUrl).hostname;
    const list = await Config.getBlocklist();
    const exactBlocked = Config.isBlocked(domain, list);

    // 向 background 查询是否被通配符规则命中
    const { blocked: wildcardBlocked, rule } = await checkBlocked(domain);
    matchedRule = rule;

    const blocked = exactBlocked || wildcardBlocked;

    // 如果被通配符规则命中，禁用按钮并提示
    const isWildcardOnly = wildcardBlocked && !exactBlocked;
    blocklistBtn.disabled = isWildcardOnly;
    advancedBtn.disabled = isWildcardOnly;
    if (isWildcardOnly) {
      blocklistBtn.title = `命中规则：${rule}`;
      advancedBtn.title = `已被规则 ${rule} 屏蔽`;
    } else {
      blocklistBtn.title = "";
      advancedBtn.title = "";
    }

    const text = blocked ? "在此网站显示" : "在此网站隐藏";
    blocklistBtnText.textContent = text;
    blocklistBtnDomain.textContent = ` ${domain}`;
    if (!isWildcardOnly) {
      blocklistBtn.title = domain;
    }
    blocklistBtn.classList.toggle("blocked", blocked);
  } catch { /* ignore */ }
}

// 切换当前域名的屏蔽状态
async function toggleBlocklist() {
  if (!currentUrl) return;
  try {
    const domain = new URL(currentUrl).hostname;
    const list = await Config.getBlocklist();
    const blocked = Config.isBlocked(domain, list);

    if (blocked) {
      await Config.saveBlocklist(list.filter(d => {
        if (d === domain) return false;
        if (d === `*.${domain}`) return false;
        if (d.startsWith("*.") && domain.endsWith(d.slice(1))) return false;
        return true;
      }));
    } else {
      await Config.saveBlocklist([...list, domain]);
    }

    await updateBlocklistBtn();
    await renderBlocklist();
  } catch { /* ignore */ }
}

// 切换高级输入区域
function toggleAdvanced() {
  advancedSection.classList.toggle("hidden");
  if (!advancedSection.classList.contains("hidden")) {
    // 输入框为空时自动填入当前域名
    if (!blocklistInput.value && currentUrl) {
      const domain = new URL(currentUrl).hostname;
      blocklistInput.value = domain;
    }
    blocklistInput.focus();
    blocklistInput.select();
  }
}

// 添加通配符规则
async function addBlocklistRule() {
  const domain = blocklistInput.value.trim().toLowerCase();
  if (!domain) return;

  if (!isValidBlocklistRule(domain)) {
    alert("格式无效，支持：\nexample.com\n*.example.com\n192.168.*");
    return;
  }

  const list = await Config.getBlocklist();
  if (list.includes(domain)) {
    alert("该规则已存在");
    return;
  }

  await Config.saveBlocklist([...list, domain]);
  blocklistInput.value = "";
  await renderBlocklist();
  await updateBlocklistBtn();
}

// 渲染屏蔽列表
async function renderBlocklist() {
  const list = await Config.getBlocklist();
  blocklistItems.innerHTML = "";

  if (list.length === 0) {
    blocklistItems.innerHTML = '<div class="blocklist-empty">暂无屏蔽域名</div>';
    return;
  }

  for (const domain of list) {
    const item = document.createElement("div");
    item.className = "blocklist-item";
    item.innerHTML = `<span>${domain}</span><button data-domain="${domain}">×</button>`;
    blocklistItems.appendChild(item);
  }

  blocklistItems.querySelectorAll("button").forEach(btn => {
    btn.addEventListener("click", async () => {
      const domain = (btn as HTMLElement).dataset.domain!;
      const currentList = await Config.getBlocklist();
      await Config.saveBlocklist(currentList.filter(d => d !== domain));
      await renderBlocklist();
      await updateBlocklistBtn();
    });
  });
}

// 打开管理页面
function openAdmin() {
  chrome.tabs.create({ url: chrome.runtime.getURL("admin.html") });
}

// 事件绑定
blocklistBtn.addEventListener("click", toggleBlocklist);
advancedBtn.addEventListener("click", toggleAdvanced);
addBtn.addEventListener("click", addBlocklistRule);
blocklistInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addBlocklistRule();
});
adminBtn.addEventListener("click", openAdmin);

// 验证屏蔽规则格式
function isValidBlocklistRule(rule: string): boolean {
  // 精确域名：example.com
  const domainRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
  // 通配符域名：*.example.com
  const wildcardDomainRegex = /^\*\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
  // IP 通配：支持 192.168.*、10.*.*.*、192.168.1.* 等
  const ipWildcardRegex = /^(\d{1,3}|\*)(\.(\d{1,3}|\*)){1,3}$/;

  return domainRegex.test(rule) || wildcardDomainRegex.test(rule) || ipWildcardRegex.test(rule);
}

// 启动
init();
