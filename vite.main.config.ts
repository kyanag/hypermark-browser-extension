/**
 * 主构建配置（popup、background、domain-select）
 *
 * - popup / domain-select: HTML 入口，通过 <script type="module"> 加载 ESM
 * - background: service worker，manifest 中 type: "module" 声明为 ESM
 */
import { defineConfig } from "vite";
import { resolve } from "path";
import { copyFileSync, mkdirSync, existsSync, readFileSync, writeFileSync, unlinkSync } from "fs";

// 生成最终的 manifest.json
function createManifest() {
  return {
    manifest_version: 3,
    name: "HyperMark",
    version: "1.0.0",
    description: "网页收藏工具 - 一键标记和管理",
    icons: {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png",
    },
    permissions: ["activeTab", "storage", "tabs", "contextMenus", "notifications"],
    host_permissions: ["<all_urls>"],
    action: {
      default_popup: "popup.html",
      default_icon: {
        "16": "icons/icon16.png",
        "48": "icons/icon48.png",
        "128": "icons/icon128.png",
      },
      default_title: "HyperMark",
    },
    background: {
      service_worker: "background.js",
      type: "module",
    },
    content_scripts: [
      {
        matches: ["<all_urls>"],
        js: ["content.js"],
        run_at: "document_idle",
      },
    ],
    web_accessible_resources: [
      {
        resources: ["embed_hypermark.html"],
        matches: ["<all_urls>"],
      },
    ],
  };
}

// 构建后处理
function postBuildPlugin() {
  return {
    name: "hypermark-post-build",
    closeBundle() {
      if (!existsSync("dist")) mkdirSync("dist", { recursive: true });

      // 复制图标到 dist/icons
      if (!existsSync("dist/icons")) mkdirSync("dist/icons", { recursive: true });
      for (const size of [16, 48, 128]) {
        copyFileSync(`public/icons/icon${size}.png`, `dist/icons/icon${size}.png`);
      }

      // 清理不再需要的文件
      if (existsSync("dist/petite-vue.js")) {
        unlinkSync("dist/petite-vue.js");
      }
      if (existsSync("dist/alpine.min.js")) {
        unlinkSync("dist/alpine.min.js");
      }

      // 把 popup.html 移到 dist 根
      const srcHtml = "dist/src/popup/popup.html";
      const destHtml = "dist/popup.html";
      if (existsSync(srcHtml)) {
        let html = readFileSync(srcHtml, "utf-8");
        html = html.replace(/\.\.\/\.\.\//g, "");
        html = html.replace(/\.\.\/\.\.\/assets\//g, "assets/");
        html = html.replace('./popup.ts', './popup.js');
        writeFileSync(destHtml, html);
      }

      // 把 domain-select.html 移到 dist 根
      const srcDomainHtml = "dist/src/domain-select/domain-select.html";
      const destDomainHtml = "dist/domain-select.html";
      if (existsSync(srcDomainHtml)) {
        let html = readFileSync(srcDomainHtml, "utf-8");
        html = html.replace(/\.\.\/\.\.\//g, "");
        html = html.replace(/\.\.\/\.\.\/assets\//g, "assets/");
        html = html.replace('./domain-select.ts', './domain-select.js');
        writeFileSync(destDomainHtml, html);
      }

      // 把 admin.html 移到 dist 根
      const srcAdminHtml = "dist/src/admin/admin.html";
      const destAdminHtml = "dist/admin.html";
      if (existsSync(srcAdminHtml)) {
        let html = readFileSync(srcAdminHtml, "utf-8");
        html = html.replace(/\.\.\/\.\.\//g, "");
        html = html.replace(/\.\.\/\.\.\/assets\//g, "assets/");
        html = html.replace('./admin.ts', './admin.js');
        writeFileSync(destAdminHtml, html);
      }

      // 把 embed_hypermark.html 移到 dist 根
      const srcEmbedHtml = "dist/src/embed/embed_hypermark.html";
      const destEmbedHtml = "dist/embed_hypermark.html";
      if (existsSync(srcEmbedHtml)) {
        let html = readFileSync(srcEmbedHtml, "utf-8");
        html = html.replace(/\.\.\/\.\.\//g, "");
        html = html.replace(/\.\.\/\.\.\/assets\//g, "assets/");
        html = html.replace('./embed_hypermark.ts', './embed_hypermark.js');
        writeFileSync(destEmbedHtml, html);
      }

      // 生成 manifest
      writeFileSync("dist/manifest.json", JSON.stringify(createManifest(), null, 2));
      console.log("Post-build: manifest generated, icons copied to dist/");
    },
  };
}

export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "src/popup/popup.html"),
        background: resolve(__dirname, "src/background/background.ts"),
        "domain-select": resolve(__dirname, "src/domain-select/domain-select.html"),
        admin: resolve(__dirname, "src/admin/admin.html"),
        embed: resolve(__dirname, "src/embed/embed_hypermark.html"),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === "background") return "background.js";
          if (chunkInfo.name === "popup") return "popup.js";
          if (chunkInfo.name === "domain-select") return "domain-select.js";
          if (chunkInfo.name === "admin") return "admin.js";
          if (chunkInfo.name === "embed") return "embed_hypermark.js";
          return "assets/[name]-[hash].js";
        },
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
    outDir: "dist",
    emptyOutDir: false,
  },
  plugins: [postBuildPlugin()],
});
