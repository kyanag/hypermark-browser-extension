/**
 * 设置页面模块
 */
import { Config } from "../../core";
import { showToast } from "../shared/utils";

// DOM 元素
let el: ReturnType<typeof getElements>;

function getElements() {
  return {
    enableToggle: document.getElementById("enable-toggle") as HTMLInputElement,
    apiUrlInput: document.getElementById("api-url") as HTMLInputElement,
    blocklistTextarea: document.getElementById("blocklist") as HTMLTextAreaElement,
    saveBtn: document.getElementById("save-btn") as HTMLButtonElement,
  };
}

/** 初始化（首次加载） */
export async function init() {
  el = getElements();
  el.saveBtn.addEventListener("click", saveSettings);
  await loadSettings();
}

/** 进入页面 */
export function enter() {
  // 切换到设置页面时刷新数据
  loadSettings();
}

/** 离开页面 */
export function leave() {
  // 无需清理
}

// ---- 设置相关 ----

async function loadSettings() {
  el.enableToggle.checked = await Config.isButtonEnabled();
  el.apiUrlInput.value = await Config.getApiUrl();
  const blocklist = await Config.getBlocklist();
  el.blocklistTextarea.value = blocklist.join("\n");
}

async function saveSettings() {
  await Config.set(Config.KEYS.enable, el.enableToggle.checked);
  await Config.set(Config.KEYS.api, el.apiUrlInput.value.trim() || Config.DEFAULTS.api);

  const list = el.blocklistTextarea.value
    .split("\n")
    .map(s => s.trim().toLowerCase())
    .filter(s => s && Config.isValidDomain(s));
  const blocklist = [...new Set(list)];
  await Config.saveBlocklist(blocklist);
  el.blocklistTextarea.value = blocklist.join("\n");

  showToast("设置已保存");
}
