/*
 * Copyright 2022 Nightingale Team
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */
import { defineConfig } from "vite";
import reactRefresh from "@vitejs/plugin-react-refresh";
import { md } from "./plugins/md";
import plusResolve from "./plugins/plusResolve";
import { visualizer } from "rollup-plugin-visualizer";
const reactSvgPlugin = require("./plugins/svg");
const path = require("path");

const chunk2 = [
  "@codemirror/autocomplete",
  "@codemirror/highlight",
  "@codemirror/lint",
  "@codemirror/language",
  "@codemirror/state",
  "@codemirror/view",
  "codemirror-promql",
  "@codemirror/basic-setup",
  "@codemirror/stream-parser",
  "@codemirror/legacy-modes/mode/toml",
];
const chunk3 = ["react-ace"];
const chunk1 = [
  "react",
  "react-router-dom",
  "react-dom",
  "moment",
  "@ant-design/icons",
  "umi-request",
  "lodash",
  "react-grid-layout",
  "d3",
  "ahooks",
  "color",
];
const antdChunk = ["antd"];
const x6Chunk = [
  "@antv/x6",
  "@antv/x6-plugin-dnd",
  "@antv/x6-plugin-history",
  "@antv/x6-plugin-selection",
  "@antv/x6-plugin-snapline",
  "@antv/x6-plugin-clipboard",
  "@antv/x6-plugin-transform",
];
const antvChunk = ["@ant-design/graphs", "@ant-design/plots"];
const echartsChunk = ["echarts"];
const carbonChunk = ["carbon-components", "carbon-components-react", "carbon-icons"];
const docExportChunk = ["jspdf", "html2canvas", "jszip"];
const markdownSyntaxChunk = [
  "react-syntax-highlighter",
  "react-markdown",
  "marked",
  "rehype-raw",
  "remark-gfm",
  "dompurify",
];
const monacoChunk = ["@fc-components/monaco-editor"];
const g2Chunk = ["@antv/g2"];
const baseUrl = "http://20.25.102.244:17000/";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // 生产构建时移除 console / debugger
  esbuild: {
    drop: mode === "production" ? ["console", "debugger"] : [],
  },
  plugins: [
    md(),
    reactRefresh(),
    plusResolve(),
    reactSvgPlugin({ defaultExport: "component" }),
  ],
  define: {},
  resolve: {
    alias: [
      {
        find: "@",
        replacement: "/src",
      },
      // 垫片：vite 2 不认 package.json imports 字段，升 vite 后删
      // vfile@6（streamdown → remark/unified 链带进来）用 "#minpath"/"#minproc"/"#minurl"
      // 这种包内子路径导入，vite 2.9.17 自带的 rollup 解析不了，这里手工指到浏览器分支的文件。
      // 用精确正则（^...$），避免误伤别的 # 开头的东西。
      {
        find: /^#minpath$/,
        replacement: path.resolve(__dirname, "node_modules/vfile/lib/minpath.browser.js"),
      },
      // 垫片：vite 2 不认 package.json imports 字段，升 vite 后删
      {
        find: /^#minproc$/,
        replacement: path.resolve(__dirname, "node_modules/vfile/lib/minproc.browser.js"),
      },
      // 垫片：vite 2 不认 package.json imports 字段，升 vite 后删
      {
        find: /^#minurl$/,
        replacement: path.resolve(__dirname, "node_modules/vfile/lib/minurl.browser.js"),
      },
    ],
  },
  server: {
    proxy: {
      // "/api/takin/bigscreen": {
      //   target: "http://7.59.10.66:17000/",
      //   // target: 'http://10.0.20.164:17000/',
      //   changeOrigin: true,
      // },
      "/api/takin/xh/": {
        target: baseUrl,
        // target: 'http://10.0.20.164:17000/',
        changeOrigin: true,
      },
      "/api/takin-plus": {
        // target: 'http://10.206.16.17:17001/',
        target: baseUrl,
        // target: 'http://10.0.20.164:17000/',
        changeOrigin: true,
      },
      "/api/takin/proxy": {
        //target: 'http://192.168.20.19:17000/',
        target: baseUrl,
        // target: 'http://10.0.20.164:17000/',
        changeOrigin: true,
      },
      "/api/takin/datasource": {
        //target: 'http://192.168.20.19:17000/',
        target: baseUrl,
        // target: 'http://10.0.20.164:17000/',
        changeOrigin: true,
      },
      "/api/takin": {
        //target: 'http://192.168.20.19:17000/',
        target: baseUrl,
        // target: 'http://10.0.20.164:17000/',
        changeOrigin: true,
      },
      "/api/fc-brain": {
        // target: 'http://10.206.16.17:28000/',
        target: baseUrl,
        // target: 'http://10.0.20.164:17000/',
        changeOrigin: true,
      },
      "sxxcTask/biz": {
        // 资源分析模块（sxxc 健康报告）后端服务
        target: "http://172.16.20.11:17000/",
        changeOrigin: true,
      },
      "/sxxcTask": {
        // target: 'http://10.0.20.212:8086/',
        target: baseUrl,
        // target: 'http://172.22.1.184:8086/',
        changeOrigin: true,
        // rewrite: path => path.replace(/^\/sxxcTask/, '')
      },
      "/chat": {
        target: baseUrl,
        // target: 'http://10.0.23.134:17000/',
        changeOrigin: true,
      },
      "/v1": {
        // target: 'http://10.250.250.24:18000/',
        target: baseUrl,
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    exclude: x6Chunk,
    // echarts 体积较大，若运行时才被发现会触发二次预构建并阻塞请求，这里提前声明
    include: ["echarts", "crypto-js"],
  },
  build: {
    target: "chrome63",
    outDir: "pub",
    chunkSizeWarningLimit: 650,
    sourcemap: false,
    rollupOptions: {
      // 体积分析可视化插件仅按需启用（ANALYZE=true），避免拖慢常规打包并额外产出 stats.html
      plugins: process.env.ANALYZE === "true" ? [visualizer()] : [],
      output: {
        manualChunks: {
          vendor: chunk1,
          vendor1: chunk2,
          vendor2: chunk3,
          antdChunk: antdChunk,
          x6Chunk: x6Chunk,
          antvChunk: antvChunk,
          echartsChunk: echartsChunk,
          carbonChunk: carbonChunk,
          docExportChunk: docExportChunk,
          markdownSyntaxChunk: markdownSyntaxChunk,
          monacoChunk: monacoChunk,
          g2Chunk: g2Chunk,
        },
      },
    },
  },
  css: {
    preprocessorOptions: {
      less: {
        additionalData: `@import "/src/global.variable.less";`,
        javascriptEnabled: true,
        modifyVars: {
          "primary-color": "#0A4B9D",
          "primary-background": "#F0ECF9",
          "disabled-color": "rgba(0, 0, 0, 0.5)",
          "tabs-ink-bar-color": "linear-gradient(to right, #9F4CFC, #0019F4 )",
          "font-size-base": "12px",
          "menu-item-font-size": "14px",
          "radio-button-checked-bg": "#EAE6F3",
          "form-item-margin-bottom": "18px",
          "font-family":
            'Monda-Regular,PingFangSC-Regular,microsoft yahei ui,microsoft yahei,simsun,"sans-serif"',
          "text-color": "#767676",
          "table-row-hover-bg": "#EAE8F2",
          "table-header-bg": "#f0f0f0",
          "select-selection-item-bg": "#EAE6F3",
          "select-selection-item-border-color": "#6C53B1",
          "menu-item-color": "#8C8C8C",
          "menu-inline-submenu-bg": "#f0f0f0",
          "menu-bg": "#f0f0f0",
          "checkbox-check-bg": "#fff",
          "checkbox-check-color": "#6C53B1",
          "checkbox-color": "fade(@checkbox-check-color, 10)",
          "btn-padding-horizontal-base": "12px",
        },
      },
    },
  },
}));
