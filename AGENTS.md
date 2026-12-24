---
trigger: always_on
description: 大羚牛前端活跃子仓 project/frontend（常驻 ln-server-dln · 唯一 /api/n9e/* 路线）C-20 三处 AI 按钮定制与 authLoginMh 门户免密双态保护、离线 Node 防 OOM 打包、WAF 方法重写及 React17/TS4.3/AntD4 编码红线
---

# `project/frontend` 大羚牛前端子仓工程约束（`ln-server-dln` · 陕西信产门户 `sxxcmh`）

一律使用新加坡简体中文；代码、命令、路径、标识符、技术术语保持原文。跨仓总纲与分域规范已硬链至 `.agents/rules/00~08-*.md`，本文件仅定义前端活跃树专属硬约束。

---

## 一、多树职责、`project/frontend` 删分支避坑、跨分支查架构与定制保护

1. **多树职责与 `PS3=OFF`**：本目录 `project/frontend/`（软链 `../dln-frontend -> frontend` 保持完好）为大羚牛前端活动开发树，常驻 **`ln-server-dln`**（`PS3=OFF`；个人 `github` 同指 `project/n9e/dln`、`project/dln/main`、`project/dev_Internal_informatization`；公司 `gitlab` 目标 `project/dev_Internal_informatization`）。`../../frontend-AI-move/pub/` 为前端 Git 母库（常驻 `release-v2.0-n9e`，**禁改工作树文件**）；`../../frontend-AI-move/fe/` 为夜莺**只读参考仓**（**禁改业务代码**）。
2. **常驻树保护与删分支避坑**：**严禁在 `project/frontend` 或 `pub` 常驻树执行 `git checkout / switch / stash / reset` 或留构建产物**，改码与打包一律走 `/tmp/wt-fe-<task>`。临时分支快进并入 `ln-server-dln` 后，**必须在 `project/frontend/` 下执行 `git branch -d`**（在 `pub/` 删会报 `not fully merged`）。
3. **跨分支查架构文档**：`ARCHITECTURE.md` 与 `doc-deepwiki/` 仅存于 `release-v2.0-n9e`，定位模块须跑 **`GIT_OPTIONAL_LOCKS=0 git show release-v2.0-n9e:ARCHITECTURE.md`** 或只读查 `../../frontend-AI-move/pub/doc-deepwiki/`。
4. **【大羚牛水态定制保护红线】（合入标品更新时严禁误覆盖！详参 `SPEC 08`）**：
   - **① 保护 `C-20` 三处局部 AI 场景触发按钮文案**：仪表盘 `/home` & `/dashboards/:id` 顶栏 **`AI分析仪表盘`**（`Title.tsx` / `flash_button.dashboard_analysis`）；即时查询 `/metric/explorer` & `/log/explorer` **`AI生成查询语句`**（`AiQueryDock/Trigger.tsx` / `Prometheus` / `ExplorerNG`）；活跃与历史告警 **`AI分析告警`**（`event/detail.tsx` / `flash_button.event_analysis`）；顶栏右上角全局 **`AI助手`** 不变。
   - **② 保护 `authLoginMh` 门户 SSO 免密登录与 `C-11` 防闪烁双态**：`src/pages/login/loginNormal.tsx`（及 `login/index.tsx`、`services/login.ts`）必同时保留 URL `?token=&publicKey=&type=` 调 **`POST /api/n9e/auth/login_mh`** 免密跳转与初始化调 `getSystemTheme()` 同步标题/Logo 防闪烁（及 `topMenuXH.tsx` 中 `/sxxc/deploymentManagement` 与 `/sxxc/dutyManage` 启用态）。

---

## 二、离线 Node 轻量校验、无 `lint` 脚本与无 Swap 防 OOM 出包三要素

1. **离线轻量校验（`tsc --noEmit` + 单文件 Jest `*.test.ts(x)`）**：
   - `package.json` **无 `lint` 脚本**（禁臆造 `npm run lint`）；`jest.config.ts` **仅认 `*.test.ts(x)`**（不匹配 `.spec.ts(x)`）。在 `/tmp/wt-fe-*` 绑定离线 Node v20 与只读 `fe-dln-deps/node_modules`（严禁向跨区依赖池执行写操作）：
   ```bash
   FE_NODE_BIN="/home/mcpops/Programs/ln-project-dln/local/fe-toolchain/node-v20/bin"
   [[ -d "$FE_NODE_BIN" ]] || FE_NODE_BIN="/home/mcpops/Programs/ln-projects-v2/local/fe-toolchain/node-v20/bin"
   FE_DEPS_NM="/home/mcpops/Programs/ln-project-dln/local/fe-toolchain/fe-dln-deps/node_modules"
   [[ -d "$FE_DEPS_NM" ]] || FE_DEPS_NM="/home/mcpops/Programs/ln-projects-v2/local/fe-toolchain/fe-dln-deps/node_modules"
   export PATH="${FE_NODE_BIN}:$PATH"
   ln -s "$FE_DEPS_NM" "/tmp/wt-fe-${TASK_ID}/node_modules"
   NODE_OPTIONS="--max-old-space-size=2048" node ./node_modules/typescript/bin/tsc --noEmit
   NODE_OPTIONS="--max-old-space-size=2048" node ./node_modules/jest/bin/jest.js --runInBand <path/to/foo.test.tsx>
   ```
2. **无 Swap 防 OOM 围栏与 `*-pub.tar.gz` 出包三要素**：
   - 本机 `136` `Swap: 0`，**严禁在 `package.json` 写死 `16384`**，严禁与重型 `go build` 并发争抢内存；出包前必查 `free -m`，单进程串行限制 **`NODE_OPTIONS="--max-old-space-size=4096"`**（常规）～**`6144`**（封顶）。
   - **必验三要素**：① **`*.map == 0`**（关 `sourcemap` 零源码泄露）；② **含 `.gz` 预压缩且顶层平铺**（无循环分包，`tar -czf dln-pub-${CLEAN_SHA}.tar.gz -C pub .` 顶层为 `./index.html`、`./assets/*` + `SHA256SUMS`）；③ **Python `.lower()` 中文转义校验**（扫 bundle JS 断言 `AI分析仪表盘`、`AI生成查询语句`、`AI分析告警` 等特征词或 `\uXXXX` 时，**被扫文本与目标串两边必须统一 `.lower()`**，防小写转义 `\u544a` 失配误报）。

---

## 三、技术栈、`plusResolve.ts`、`/api/n9e/*` 前缀、`/v1/*` 原生 SSE 与政企 WAF

1. **技术栈与双模式 `plusResolve`**：**React 17 + Vite 2 + TypeScript 4.3 + Ant Design 4**（关闭 `noImplicitAny`/`strictFunctionTypes`，排除 `src/Packages/`，含 `@ts-nocheck` 文件，`tsc` 通过不可替代逻辑审查）。`plugins/plusResolve.ts` 在 `build:advanced`（先跑 `comb_feats.js`）下将 `plus:/*` 解析至 `/src/plus/*`，普通构建解析至 `/plugins/PlusPlaceholder`；商业真接口配后端 `.devtools/docs/plus-api-ruler.md` 处置，商业空壳不迁，漏搬登记补搬，联调遇预定 `501 + todo` 不重复记 Bug。
2. **`/api/n9e/*` 路由前缀、`/v1/*` 原生 SSE 与政企 WAF 契约**：
   - 主请求前缀固定为 **`/api/n9e/*`**（所有请求与 `history.push` 必带前导 `/` 防二级路由相对拼接错位；刷新 `/api/n9e/auth/refresh`，`src/utils/constant.ts` `N9E_PATHNAME` 保持 `'n9e-plus' : 'n9e'`，**严禁混入异构 `takin` 家族 API 前缀**）；`/api/n9e/proxy/{id}/*` 透传数据源代理；`/sxxcTask/*` 为独立任务子系统；**`/v1/*` 由 AI 组件直接通过原生 `fetch`/SSE 调用，不经 `src/utils/request.ts`**。
   - `src/utils/request.ts` 内置 401 单飞去重刷新、非 JSON HTML 响应保护、Token 双写 Cookie/`localStorage`（`deepseek_token` 仅存 `localStorage`）、单次 AES 记住密码加解密及政企 WAF 方法重写开关 **`window.__LN_METHOD_OVERRIDE__`**（`'DELETE' | 'ALL' | 'OFF'`，配后端 `pkg/httpx` 还原 `POST + X-HTTP-Method-Override`；业务 CRUD 必走 `request.ts`）。

---

## 四、双状态管理、`topMenuXH.tsx` 死代码“三核”与 TS/AntD4/样式硬约束

1. **双状态与菜单权限**：全局状态以 `CommonStateContext` 为主，并存 `src/store/` 下 legacy `react-hooks-global-state`；顶部菜单权限统一在 **`src/components/menu/topMenuXH.tsx`** 过滤，按钮级用 `profile.roles?.includes('Admin') || permList.includes('<perm>')`；`src/App.tsx` 全局挂载 AI 助手、WebSocket 与 `WarnModal`。
2. **死代码“三核”铁律**：仓内含大量被注释路由/菜单与未挂载旧组件，“有文件”不等于运行时生效——判定可用必须同时确认 **① 实际被 `import` + ② 实际挂载渲染 + ③ `topMenuXH.tsx` 或活动路由可达**。
3. **TS 类型收窄、`_.cloneDeep`、AntD v4 表单与样式分工**：
   - **禁 lodash 类型守卫收窄 `unknown`**：必须用原生 **`Array.isArray(x)`、`typeof x === 'number'`、`x == null`**（字面量用 `as const`，禁 `as any`）。
   - **转换函数首行 `_.cloneDeep`**：修改入参对象的转换函数须幂等，**首行必调 `_.cloneDeep(values)`** 防污染调用方引用。
   - **AntD v4 表单三铁律**：① `Modal / Drawer` 关闭或卸载时显式 `form.resetFields()` 并清瞬态；② `form.setFieldsValue()` 为增量合并，跨实体回填前**必先调 `form.resetFields()`**；③ `Collapse.Panel` 折叠态不挂载子节点，内含表单项**必加 `forceRender`**。
   - **样式分工**：色值走 `src/theme/variable.css` 变量（禁硬编码）；布局/间距优先 Tailwind，覆盖 AntD 深层结构才用局部 Less（嵌套 `<= 3` 层，**禁 Tailwind 与 Less 同控同一视觉属性**）。
