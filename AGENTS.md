---
trigger: always_on
description: B-base 前端活跃子仓（pub-main-takin / pub-main-n9e 分支中立共用）多树边界、离线 Node v20 校验与防 OOM 打包、路由前缀/WAF 及 React17/TS4.3/AntD4 编码红线
---

# 羚牛前端子仓工程约束（`pub-main-takin` / `pub-main-n9e` 分支中立共用）

一律使用新加坡简体中文；代码、命令、路径、标识符、技术术语保持原文。跨仓总纲与分域规范已硬链至 `.agents/rules/00~07-*.md`，本文仅定义前端活跃树专属硬约束。

---

## 一、`fe / pub / pub-main-*` 多树职责、`pub` 删分支避坑与跨分支查文档

1. **多树职责**：`../fe/` 为夜莺前端**只读参考仓**（基线 `v9.1.0 @ f39cd655b`，**禁改业务代码**）；`../pub/` 为前端 Git 母库（常驻 `release-v2.0-n9e @ cb649130`）；活跃研发树为 **`pub-main-takin/`**（`ln-server` 分支，`/api/takin`）与 **`pub-main-n9e/`**（`n9e` 分支，`/api/n9e`）。
2. **常驻树保护与 `pub` 删分支避坑**：**严禁在 `pub`、`pub-main-*` 常驻树执行 `git checkout / switch / stash / reset` 或直接打包**，一律建 `/tmp/wt-fe-<task>` 临时树。临时分支快进合入后，**必须在刚完成快进的目标常驻树（`pub-main-takin` 或 `pub-main-n9e`）下执行 `git branch -d`**（在 `../pub/` 下删会因未合入 `release-v2.0-n9e` 报错 `not fully merged`）。
3. **跨分支查架构文档**：`ARCHITECTURE.md` 与 `doc-deepwiki/` 仅存于 `release-v2.0-n9e` 分支（活跃树内不存在），定位模块须跑 **`GIT_OPTIONAL_LOCKS=0 git show release-v2.0-n9e:ARCHITECTURE.md`** 或只读查 `../pub/doc-deepwiki/`。

---

## 二、离线 Node v20 轻量校验、无 `lint`/`test` 脚本与防 OOM 出包三要素

1. **禁臆造脚本与擅跑重构建**：`package.json` **无 `lint` 或 `test` 脚本**（禁臆造 `npm run lint` / `npm test`）；未获明确要求禁擅跑 `npm run build[:advanced]` 或无内存围栏裸 `tsc`。
2. **`/tmp/wt-fe-*` 离线 Node v20（`v20.19.5`）校验**：软链离线 `fe-dln-deps/node_modules` 后在默认沙箱跑 `tsc` 与单文件 Jest（`jest.config.ts` **仅认 `*.test.ts(x)`**，不匹配 `.spec.ts(x)`；字面量用 `as const` / `satisfies`，禁 `as any`）：
   ```bash
   export PATH="/home/mcpops/Programs/ln-projects-v2/local/fe-toolchain/node-v20/bin:$PATH"
   ln -s /home/mcpops/Programs/ln-projects-v2/local/fe-toolchain/fe-dln-deps/node_modules "/tmp/wt-fe-${TASK_ID}/node_modules"
   NODE_OPTIONS="--max-old-space-size=2048" node ./node_modules/typescript/bin/tsc --noEmit
   NODE_OPTIONS="--max-old-space-size=2048" node ./node_modules/jest/bin/jest.js --runInBand <path/to/foo.test.tsx>
   ```
3. **无 Swap 防 OOM 与生产 `*-pub.tar.gz` 三要素**：本机 `Swap: 0`，**严禁在 `package.json` 写死 `16384`**；出包前必查 `free -m`，与 Go 重编译错峰串行，限制 **`NODE_OPTIONS="--max-old-space-size=4096"`**（常规）～**`6144`**（封顶；超大多云前端走远端隔离目录 + `systemd-run` 围栏）。必验三要素：① **`*.map == 0`**（关 `sourcemap`）；② **含 `.gz` 预压缩且顶层平铺**（无循环分包，`tar -czf <name>-pub.tar.gz -C pub .` 顶层为 `./index.html`、`./assets/*` + `SHA256SUMS`）；③ **Python `.lower()` 中文转义校验**（扫 bundle JS 中文特征词时，文本与目标串/Unicode `\uXXXX` **两边统一 `.lower()`**，防小写转义 `\u544a` 失配误报）。

---

## 三、技术栈、双模式 `plusResolve.ts` 与商业接口三分法

1. **技术栈**：**React 17 + Vite 2 + TypeScript 4.3 + Ant Design 4**（`tsconfig.json` 关闭 `noImplicitAny` 与 `strictFunctionTypes`，排除 `src/Packages/`；含较多 `@ts-nocheck` 文件，`tsc` 通过不可替代逻辑审查）。
2. **双模式解析**：`plugins/plusResolve.ts` 在 `build:advanced`（先跑 `comb_feats.js`）下将 `plus:/*` 解析至 `/src/plus/*`，普通构建解析至 `/plugins/PlusPlaceholder`。
3. **商业接口三分法**（按“既有架构 + AI + 多数据源拆最小可用块，不整搬 v9 ExplorerNG/FormNG”）：① **商业真接口**（`fe` 有实现、开源后端无路由）$\to$ 前端照迁，登记后端按 `ln-server/.devtools/docs/plus-api-ruler.md` 处置；② **商业空壳**（仅 `plus:` 占位）$\to$ 不迁；③ **羚牛漏搬**（开源基线 `4f150ab7` 有路由而羚牛无）$\to$ 登记后端补搬。联调遇 `501 + todo` 属预定待办，禁重复记 Bug。

---

## 四、分支路由前缀、`constant.ts` `F-02`、`/v1/*` 原生 SSE 与政企 WAF

1. **分支前缀对齐**：**`ln-server` / `takin` 树**走 **`/api/takin/*`**（刷新 `/api/takin/auth/refresh`）；**`n9e` 树**走 **`/api/n9e/*`**。跨线转换必跑 `ln-server/.devtools/takin-convert/fe-prefix-*.sh` 同步请求路径及 `src/utils/constant.ts` `N9E_PATHNAME` 的 **`F-02` 裸字面**（`'takin-plus' : 'takin'` $\leftrightarrow$ `'n9e-plus' : 'n9e'`）。
2. **特殊路由分流**：`/api/<prefix>/proxy/{id}/*` 透传数据源代理响应；`/sxxcTask/*` 属独立任务子系统；**`/v1/*` 由 AI 组件直接通过原生 `fetch`/SSE 调用，不经 `src/utils/request.ts`**。
3. **请求层与政企 WAF 契约**：`src/utils/request.ts` 兼容 `n9e` / `n9e-plus` / `takin` 响应格式，含 401 并发去重刷新与政企 WAF 方法重写开关 **`window.__LN_METHOD_OVERRIDE__`**（`'DELETE' | 'ALL' | 'OFF'`，配后端 `pkg/httpx` 还原 `POST + X-HTTP-Method-Override`；CRUD 必走 `request.ts`）；`access_token`/`refresh_token` 双写 Cookie + `localStorage`，`deepseek_token` 仅存 `localStorage`；密码存储用 AES（RSA 登录加密为注释死代码）。

---

## 五、双状态管理、菜单权限与死代码“三核”防误判

1. **双状态并存**：全局状态以 `CommonStateContext` 为主，并存 `src/store/` 下 legacy `react-hooks-global-state`，改码前必先核准状态归属。
2. **权限过滤与全局挂载**：无路由级 403 拦截，顶部菜单权限统一在 **`src/components/menu/topMenuXH.tsx`** 过滤，按钮级用 `profile.roles?.includes('Admin') || permList.includes('<perm>')`；`src/App.tsx` 全局挂载 AI 助手、告警/License WebSocket 与大屏 `WarnModal`。
3. **死代码“三核”铁律**：仓内含大量被注释的路由/菜单/import 及未挂载组件（旧 AI 页、旧菜单、`PageLayout` 登出、Server Video 等），**“有文件/类型/接口”不等于运行时生效**——判定可用必须同时确认 **① 实际被 `import` + ② 实际挂载渲染 + ③ `topMenuXH.tsx` 或活动路由可达**。

---

## 六、TS 类型收窄、`_.cloneDeep`、AntD v4 弹窗折叠与样式硬约束

1. **禁 lodash 类型守卫收窄 `unknown`**：缺 `@types/lodash` 签名时 `_.isArray / _.isNumber / _.isNil` 无法收窄 `unknown`，必须用原生 **`Array.isArray(x)`、`typeof x === 'number'`、`x == null`**。
2. **转换函数首行 `_.cloneDeep`**：数据转换函数须幂等；凡修改入参对象，**首行必调 `_.cloneDeep(values)`** 防污染调用方引用。
3. **AntD v4 表单三铁律**：① `Modal / Drawer` 关闭或卸载时显式重置表单与本地瞬态（`form.resetFields()`、loading、选中值）；② `form.setFieldsValue()` 为增量合并，跨实体编辑或全量回填前**必先调 `form.resetFields()`**；③ `Collapse.Panel` 默认折叠不挂载子节点，内含需校验/回填/提交的 `Form.Item / Form.List` **必加 `forceRender`**。
4. **样式分工**：颜色走 `src/theme/variable.css` 变量（禁硬编码色值）；布局/间距优先用 Tailwind，覆盖 AntD 深层结构或复杂动画才用局部 Less（嵌套 `<= 3` 层，**禁 Tailwind 与 Less 同时控制同一视觉属性**）。
