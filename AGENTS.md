---
trigger: always_on
description: 工业云前端活跃子仓 project/frontend（常驻 ln-server-gyy · /api/takin/*）防本机 OOM 禁跑 vite build 铁律、20 号机隔离打包、双云 ≡ 拆行与 React17/TS4.3/AntD4 编码红线
---

# `project/frontend` 工业云前端子仓工程约束（`ln-server-gyy` · 陕数工业云“气”前线仓）

一律使用新加坡简体中文；代码、命令、路径、标识符、技术术语保持原文。跨仓总纲与分域规范已硬链至 `.agents/rules/00~08-*.md`，本文件仅定义前端活跃树专属硬约束。

---

## 一、多树职责、`project/frontend` 删分支避坑、跨分支查架构与防冲撞

1. **多树职责与 `PS3=OFF`**：本目录 `project/frontend/` 为工业云前端活动开发树，常驻检出 **`ln-server-gyy`**（`PS3=OFF`）；`../../frontend-AI-move/pub/` 为前端 Git 对象母库（常驻 `release-v2.0-n9e`，**严禁改动其工作树文件**）；`../../frontend-AI-move/fe/` 为上游夜莺**只读参考仓**（**严禁修改业务代码**）。
2. **常驻树保护与删分支避坑**：**严禁在 `project/frontend` 或 `pub` 常驻树执行 `git checkout / switch / stash / reset`**，复杂合流一律建 `/tmp/wt-fe-<task>` 临时树。临时分支快进并入 `ln-server-gyy` 后，**必须在 `project/frontend/` 下执行 `git branch -d`**（在 `pub/` 下删会因未合入 `release-v2.0-n9e` 报错 `not fully merged`）。推/合流公司 `gitlab`（`project/shanshu-gongyeyun`）前**必先 `git fetch gitlab`** 无损保留同事提交（如 OID 导出 `9e0d918d`、研发云大盘 `9ed39f2a`），严禁强推覆盖。
3. **跨分支查架构文档**：`ARCHITECTURE.md` 与 `doc-deepwiki/` 仅存于 `release-v2.0-n9e` 分支（本活跃树内不存在），定位模块须跑 **`GIT_OPTIONAL_LOCKS=0 git show release-v2.0-n9e:ARCHITECTURE.md`** 或只读查 `../../frontend-AI-move/pub/doc-deepwiki/`。

---

## 二、【防本机 OOM 最高铁律】本机仅跑轻量校验 vs 全量打包唯一走 `20` 号机

1. **本机 `136` 离线 Node（`v24.16.0`）仅跑 `tsc` 与单文件 Jest（绝对禁跑 `vite build`！）**：
   - 本机 `136` `Swap: 0`；`package.json` 无 `lint` 脚本（禁臆造 `npm run lint`），`jest.config.ts` **仅认 `*.test.ts(x)`**（不匹配 `.spec.ts(x)`）。
   - **【最高红线】在任何情况下，绝对严禁在本机 `136`（含 `project/frontend` 与 `/tmp/wt-fe-*`）执行全量 `vite build` / `npm run build[:advanced]`，且严禁在 `package.json` 写死 `16384`**！本机仅允许在默认沙箱执行以下 `2048MB` 围栏校验：
   ```bash
   export PATH="/home/mcpops/Programs/ln-project-gyy/local/node-bin:$PATH"
   cd /home/mcpops/Programs/ln-project-gyy/project/frontend
   NODE_OPTIONS="--max-old-space-size=2048" node ./node_modules/typescript/bin/tsc --noEmit
   NODE_OPTIONS="--max-old-space-size=1024" node ./node_modules/jest/bin/jest.js --runInBand <path/to/foo.test.tsx>
   ```
2. **全量 `vite build` 唯一执行路径与 `*-pub.tar.gz` 三要素**：
   - 全量打包**唯一**在**工业云 `20` 号机 ARM64 隔离构建目录 `/app/lingniu/build/gyy-fe-arm64/`** 下，外加 **`systemd-run --scope --collect -p MemoryMax=16G -p CPUQuota=800%`** 资源围栏执行。
   - **出包必验三要素**：① **`*.map == 0`**（关 `sourcemap` 零源码泄露）；② **含 `.gz` 预压缩且顶层平铺**（无循环分包，`tar -czf pub-${CLEAN_SHA}.tar.gz -C pub .` 顶层为 `./index.html`、`./assets/*` + `SHA256SUMS`）；③ **Python `.lower()` 中文转义校验**（扫 bundle JS 中文特征词或 `\uXXXX` 时，文本与目标串**两边统一 `.lower()`**，防小写转义 `\u544a` 失配误报）。

---

## 三、技术栈、双模式 `plusResolve.ts`、路由/WAF 与工业云双云 `≡` 拆行契约

1. **技术栈与双模式 `plusResolve`**：**React 17 + Vite 2 + TypeScript 4.3 + Ant Design 4**（关闭 `noImplicitAny`/`strictFunctionTypes`，排除 `src/Packages/`，含 `@ts-nocheck` 文件，`tsc` 通过不可替代逻辑审查）。`plugins/plusResolve.ts` 在 `build:advanced`（先跑 `comb_feats.js`）下将 `plus:/*` 解析至 `/src/plus/*`，普通构建解析至 `/plugins/PlusPlaceholder`；商业真接口照迁并配后端 `.devtools/docs/plus-api-ruler.md`，商业空壳不迁，漏搬登记补搬，联调遇预定 `501 + todo` 不重复记 Bug。
2. **`/api/takin/*`、`/v1/*` 原生 SSE 与政企 WAF 方法重写**：
   - 主请求前缀固定为 **`/api/takin/*`**（刷新 `/api/takin/auth/refresh`，`src/utils/constant.ts` `N9E_PATHNAME` 保持 `'takin-plus' : 'takin'`）；`/api/takin/proxy/{id}/*` 透传数据源代理；`/sxxcTask/*` 含多云容量报表 `/sxxcTask/biz/analysis/*`（纯前端离屏 PDF/ZIP 导出）；**`/v1/*` 由 AI 组件直接通过原生 `fetch`/SSE 调用，不经 `src/utils/request.ts`**。
   - `src/utils/request.ts` 含 401 并发去重刷新、Token 双写 Cookie/`localStorage`（`deepseek_token` 仅存 `localStorage`）、AES 密码加密与政企 WAF 方法重写开关 **`window.__LN_METHOD_OVERRIDE__`**（`'DELETE' | 'ALL' | 'OFF'`，配后端 `pkg/httpx` 还原 `POST + X-HTTP-Method-Override`；一切 CRUD 必走 `request.ts`）。
3. **工业云双云告警详情 `≡` 拆行契约**：`src/pages/event/trapAnnotationUtils.ts` 必须先将后端 SQL 转义的全角恒等号 **`≡` 还原为 `=`**，再按**互斥特征键**（华为 `告警流水号` vs 天翼云 `告警事件ID(converge_id)`）将容器字段动态拆解为独立 `Descriptions` 属性行，拆后自动隐藏原始容器行与底部拼凑复读版 `描述`（配 `src/plugins/mysql/Event/index.tsx` 超长 SQL 默认 1 行折叠）。

---

## 四、双状态管理、`topMenuXH.tsx` 死代码“三核”与 TS/AntD4/样式硬约束

1. **双状态与菜单权限**：全局状态以 `CommonStateContext` 为主，并存 `src/store/` 下 legacy `react-hooks-global-state`；顶部菜单权限统一在 **`src/components/menu/topMenuXH.tsx`** 过滤，按钮级用 `profile.roles?.includes('Admin') || permList.includes('<perm>')`；`src/App.tsx` 全局挂载 AI 助手、WebSocket 与 `WarnModal`。
2. **死代码“三核”铁律**：仓内含大量被注释路由/菜单与未挂载旧组件，“有文件”不等于运行时生效——判定可用必须同时确认 **① 实际被 `import` + ② 实际挂载渲染 + ③ `topMenuXH.tsx` 或活动路由可达**。
3. **TS 类型收窄、`_.cloneDeep`、AntD v4 表单与样式分工**：
   - **禁 lodash 类型守卫收窄 `unknown`**：必须用原生 **`Array.isArray(x)`、`typeof x === 'number'`、`x == null`**（字面量用 `as const`，禁 `as any`）。
   - **转换函数首行 `_.cloneDeep`**：凡修改入参对象的转换函数须幂等，**首行必调 `_.cloneDeep(values)`** 防污染调用方引用。
   - **AntD v4 表单三铁律**：① `Modal / Drawer` 关闭或卸载时显式 `form.resetFields()` 并清瞬态；② `form.setFieldsValue()` 为增量合并，跨实体回填前**必先调 `form.resetFields()`**；③ `Collapse.Panel` 折叠态不挂载子节点，内含表单项**必加 `forceRender`**。
   - **样式分工**：色值走 `src/theme/variable.css` 变量（禁硬编码）；布局/间距优先 Tailwind，覆盖 AntD 深层结构才用局部 Less（嵌套 `<= 3` 层，**禁 Tailwind 与 Less 同控同一视觉属性**）。
