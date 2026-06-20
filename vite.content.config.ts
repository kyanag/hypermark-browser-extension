/**
 * Content 脚本构建配置
 *
 * Chrome content scripts 不支持 ES modules（import 语句），
 * 必须输出为 IIFE 格式的单文件 bundle。
 */
import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: {
        content: resolve(__dirname, "src/content/content.ts"),
      },
      output: {
        entryFileNames: "content.js",
        format: "iife",
      },
    },
    outDir: "dist",
    emptyOutDir: false,
  },
});
