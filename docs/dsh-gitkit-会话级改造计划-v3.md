# dsh-gitkit 会话级改造计划（v3）

> **过期注记（2026-12-17 门面重构轮）**：本文是历史施工台账，正文不改。文中的 `README §N` 节号（如 §2 兼容性口径段、§6 门禁/证据表）与精确行号一律按 **2026-12-16 版门面**读；重构后的现行权威落点是门面 `README.md` / `README.zh-CN.md` 加 `docs/` 台账（`verification-log.md` 实跑记录、`known-limitations.md` 已知限制、`host-compatibility.md` 兼容性口径、`capability-spec.md` 接口权威）。

| 项目 | 值 |
|---|---|
| 文档版本 | v3.0（2026-11-25），**取代并作废 v2**（`dsh-gitkit-会话级改造计划-v2.md`）——该文件**不在本仓库内**，v2 的结论仅以本文 §0.1「与 v2 的关键差异」留档，任何施工一律以本文为准 |
| 目标仓库 | `D:\deep seek harness\dsh-git-plugin`，0.4.0 单包 `dsh-gitkit`（Node host + Web client 同包） |
| 运行环境 | DSH `0.2.3-alpha.2`，**源码构建**（`D:\DeepSeekHarness`，HEAD `4b399c3` = tag `dsh-v0.2.3-alpha.2`）；profile `web`，已装 `dsh-gitkit@0.4.0` |
| 文档状态 | 已评审定案；**0.5.0 提交序列 1–8 已实施（仅本地提交，未发布）**；提交序列与验收定义见 `docs/dsh-gitkit-会话级改造-workflow.yaml`；**验收门禁 2026-12-10 实跑通过（dev-tree 列），A1–A10 自动化对照与 §7.4 未执行项如实登记于 §10.1**；Phase 3（0.5.x 性能收敛）不在本次交付范围 |
| 本版结论 | 不采用任何进程级会话绑定；`GitRepoScope` 随请求显式贯穿读、写、流；0.4.1 只做 fail-closed；0.5.0 一次闭合 wire + 引擎 + 客户端；worktree 变更即时跟随 |

> 行号锚点基于 2026-11-25 的 0.4.0 工作树与 DSH 源码树实测；实施时以符号名重新定位。

---

## 0. 摘要与定案

v3 保留 v2 的根因判断与「scope 显式化」架构，撤销 v2 的三处安排，修正若干平台事实。评审定案（2026-11-25）：

| # | 定案 | 影响 |
|---|---|---|
| D1 | **取消独立 Phase 1**，引擎 scope 化与 wire/客户端在 0.5.0 一次闭合 | 不写临时桥；同一批文件只搬一次；0.5.0 用提交序列控制风险 |
| D2 | **引擎下限抬到 `>=0.2.3-alpha.2`**（源码构建实测基线） | `engines.dsh`、peer、CI 的 npm 列、README §6、devDeps 一起改 |
| D3 | **worktree 即时跟随**：分片键 = sessionId，监听 `workspace-root/change` | 消除「开流即钉死目录」；60s 轮询只兜底 |
| D4 | **委托会话不特殊化**：自己的 workingDirectory 优先，缺失才上溯/拒绝 | 撤销 v2 的「委托会话一律 unavailable」与「工具一律上溯父会话」 |
| D5 | **0.4.1 按活跃会话判歧义**；`writeGuard:'off'` 保留到 0.5.0 删除 | 避免「开过两个仓库后永久禁写」 |
| D6 | 面板显示当前绑定仓库（`repoRoot` + 会话短码），0.4.1 起 | 用户可见、多窗口手测抓手 |
| D7 | audit 条目加 `sessionId`（条目级字段，不进 summary），0.5.0 做 | 可追溯「哪次写落到哪个会话」 |

### 0.1 与 v2 的关键差异

| v2 | v3 | 原因 |
|---|---|---|
| Phase 1 只合代码不发版、UI 走旧路、临时桥 | 并入 0.5.0，按提交序列 | Phase 1 需要临时桥，Phase 2 再拆；56 方法搬两遍 |
| `followStatus(scope)`，scope 在开流时钉死 | 分片键 sessionId + 每帧重解析 + `workspace-root/change` 触发 | 平台 stream 的 lookup 只在开流时解析一次，而 workingDirectory 会变 |
| 委托会话 UI 一律 `scope-unavailable`；工具沿 parent 上溯 | 自己的目录优先；无目录才上溯/拒绝 | 子会话 `header.cwd` 继承父会话，且可被 worktree 工具改成自己的目录 |
| `distinctObservedWorkspaces()` 只增不减 | 活跃会话（live）判定 + `session/disposed` 清理 | 否则关掉第二个会话后仍永久禁写 |
| 旧客户端 → `gateway/input-invalid` / `lookup-not-found` | `gateway/arguments-invalid`（缺参）；resolver 抛错透传 | 平台实际行为 |
| lookup 注册只传 `resolve` | 五字段齐全 + `ctx.inject(['sessions','typert'])` | `TypertLookupProvider` 契约 |
| status 缓存/in-flight 键 repoRoot | 缓存键 workspaceRoot（Map）+ 写后按键失效 | 避免每次多一条 `rev-parse`；单条目缓存在多会话下抖动 |
| `checkpointDiff` 也加 scope | `checkpointDiff` 豁免；`checkpointRestore`/`attributionGet` 加 scope | checkpointDiff 不读仓库 |
| verify-load 用两个会话夹具 | 单会话 + 描述符/错误码断言；双会话下放 host 单测 + 手测 | 脚本是 raw-RPC、且 override 会把任何 sessionId 解析到同一目录 |
| 未提 message-gen 路由 | 路由按 sessionId 捕获 | 与 cwd 同一类跨会话泄漏 |
| 未提面板显示绑定仓库 | 0.4.1 起显示 | 最小成本的最大收益 |

### 0.2 不变量

1. 无进程级会话状态（删除 `sessionCwd` 记忆与任何 `boundSessionId`）。
2. 每请求显式 scope；服务内不隐式猜测。
3. 解析即校验；失败不缓存、不回落其他会话。
4. 读、写、流使用同一 scope；写后失效用同一 scope。
5. 作用域缺失/歧义时拒绝写（fail-closed）。
6. scope 只来自可信来源：UI 槽位 sessionId、`ToolRunContext.agent.id`、自动化事件的 sessionId。**绝不接受模型参数里的 sessionId。**

---

## 1. 事实基线（2026-11-25 复核）

### 1.1 插件侧

- `packages/host/src/workspace.ts:99-152`：`WorkspaceResolver` 进程级单例；`resolve()` 优先 `Config.workspaceOverride`，否则用 `turn/start` 记忆的「最近一个顶层会话 cwd」；`sessionCwd` 在 `:116-126` 记忆；`session/disposed` 已挂在宿主面（`:84-87`）。
- `workspace.resolve()` 共 **21 处调用、18 个文件**（v2 写 19 个文件，实测 18）：`status.ts:105`、`diff.ts:376`、`graph.ts:446`、`commit.ts:138`、`mutations` 间接、`remote-ops` 间接、`refs-admin.ts:381`、`blame.ts:360`、`stash.ts:295`、`staging-patch.ts:120`、`conflicts.ts:381`、`checkpoints.ts:442`、`diagnostics.ts:134`、`admin-repo.ts:63`、`submodule.ts:141`、`guard-scan.ts:311`、`message-gen.ts:642/702`、`pr.ts:153/186`、`automation.ts:264`、`index.ts:633/1943`。
- `packages/host/src/index.ts:248`：`REMOTE_METHODS` **56** 个；`:976-1010` `withWrite`（30 个 @Remote 写方法 + `autoFetchOnce` 共用）；`:932-935` `afterWrite()` = 全局 `statusEngine.invalidate()` + `statusWatcher.notifyMutation()`；`:1827-1832` `followStatus(signal?)`。
- `packages/host/src/status.ts:79` 单条目缓存 `{ workspace, at, state }`；`:82` `inFlight: Map<string, Promise>`；`:155-159` `invalidate()` 全局清空 + 全局 epoch。
- `packages/host/src/watcher.ts:194-235` `follow()` 全局单管线（一个订阅集合、一个 `lastFrame`、一个防抖/轮询定时器）；`:398-415` `buildFrame()` 重新解析全局工作区；`:98` `REASON_PRIORITY`；`:101` 帧签名（含 `repoRoot`）。
- `packages/host/src/automation.ts:253` `runAutoCommit(session, sessionId, turn)`；`:264` 全局 `workspace.resolve()`；`:272` fresh status；`:319-323` `git add -A`（`cwd: snapshot.repoRoot`）。
- `packages/host/src/agent-tools.ts:100-106` `GitToolRunContext` 只有 `signal/name/arguments`（无 agent）；`:147-149` 写工具 = `git_stage/git_unstage/git_commit`。
- `packages/host/src/message-gen.ts:593` 全局 `capturedRoute`；`:611` 构造期挂 `session/event`；`:618-624` `observeRoute`；`:867-871` `resolveRoute`。
- `packages/host/src/checkpoints.ts:302` `checkpointRestore` 解析 repoRoot；`:442` `resolveRepoRoot`；`:218-231` `checkpointDiff` 走 `workspaceChanges`，不读仓库。
- 客户端：`packages/host/src/client/index.ts:103-136` 根作用域 store 与动作面；`:137-145` `connection/reset`；`:217` changes tab inject 无 sessionId；`:258` graph tab inject 首参 sessionId；`:297` header inject 首参 sessionId；`:186-205` tab 定义；`addresses.ts:21` 静态 `GIT_GRAPH_ADDRESS`；`store/git-graph-store.ts:147,167-178` 按 `branch.oid` 重载；`components/GitChangesTab.tsx:292` 已从 contentId 解析 sessionId。
- `scripts/verify-load.mjs:544-577` 把 `workspaceOverride` 钉在夹具仓库；`:1741`/`:1889` 自述 raw-RPC 链无法产生会话回合（相关断言已降级）。
- `scripts/verify-install.mjs`/`verify-target.mjs`：dev-tree 列（`DSH_TREE`，默认 `D:\DeepSeekHarness`）为严格列；npm 列由 `DSH_SPEC` 指定。

### 1.2 平台侧（DSH 0.2.3-alpha.2 源码树）

- **lookup + 首参 scope 是公开契约**：`packages/api/workspace-files/src/index.ts:92-97` 声明 `TypertLookupMap.workspaceFileScope`；`:241-250` 在构造期 `ctx.inject(['sessions','typert'], scope => scope.typert.lookups.register(...))`；provider 必须提供 `parameter`、`wire`、`hostTypeSymbol`、`wireTypeSymbol`（`resource` 可选）；`:272-296` 方法首参是解析后的 scope；`:425-428` **stream + lookup 生产实例**（`@Remote({mode:'stream'}) changes(scope, path, signal)`）。
- 生成器约束：lookup 参数的**源参数名必须等于 lookup key**、**不能 optional**、wire 固定为 `` `${key}Id` ``（`packages/typert/generator/src/analyzer.ts:1176-1195`）；lookup 声明可从 program 内任意源文件合并（`:1519-1553`），第三方包可声明；`signal` 必须最后且为 `AbortSignal`。
- 运行时解析：`packages/api/gateway/src/index.ts:1039-1096`——resolver 抛 `RemoteError` **原样透传**（`:1080`），返回 `undefined` → `gateway/lookup-not-found`（`:1088-1095`），provider 未注册 → `gateway/lookup-unavailable`；`provider.wireTypeSymbol` 与描述符 codec 不一致 → `gateway/provider-mismatch`（`:1067-1075`）。
- 旧客户端（旧描述符缺 lookup 字段）→ **`gateway/arguments-invalid`**（`gateway/src/index.ts:1622-1632`）。
- stream 的 lookup 只在**开流时**解析一次（`gateway/src/index.ts:438-466` 的 `openStream` 走 `prepareInvocation`）。
- `workingDirectory.get(session)` 返回「投影值 ?? `defaultDirectory`」（`packages/session/working-directory/src/index.ts:148-157`），投影初值 = `header.cwd`（`:110-120`）；`set` 提交时 append `workspace-root/change { cwd }`（`:233-238`），该事件经 `session/event` 发布（`packages/core/session/src/index.ts:671-684`）。
- 归档会话：`ctx.sessions.get(id)` 只覆盖 live（`packages/core/session/src/index.ts:1116-1123`）；`sessionPersistence.stat(id)` 读 header（`packages/session/session-persistence/src/index.ts:212-226`）；`sessionProjectionCache.cachedSnapshot(header, ['workingDirectory'])` 读投影（`packages/session/session-projection-cache/src/index.ts:143-170`）。
- 子会话 `header.cwd` 继承父会话（`packages/subagent/subagent/src/child-agent.ts:144-152`）；子会话的 workingDirectory 可被自己的工具修改（`packages/subagent/subagent/tests/working-directory.spec.ts:75-87`）。
- `Agent.id: SessionId`（`packages/core/agent/src/types.ts:16-19`）；平台已声明并注册 `agent` lookup（同文件 `:28-31`，`packages/core/agent/src/index.ts:273`）；`ToolExecutionInput.agent?: Agent`（`packages/core/tools/src/contracts.ts:187-188`）。
- **无 host→client 通用事件广播**：转发白名单静态（`packages/api/remotes/src/remote-events.ts:27-59`），gateway 只接受一个 source（`packages/api/gateway/src/index.ts:333-335`）。host→client 仍走插件自己的 `followStatus` 流。

### 1.3 运行环境

- `D:\DeepSeekHarness\package.json:3` = `0.2.3-alpha.2`；本地 tag `dsh-v0.2.3-alpha.2` = HEAD `4b399c3`。
- profile `C:\Users\duyan\.dsh\profiles\web\package.json`：已装 `dsh-gitkit@0.4.0`；bundles 含 `@deepseek-ai/dsh-experimental-tool-worktree`（**worktree 即时跟随是实际需求**）；`cordis.patch.yml` 未配置任何 git 项（`workspaceOverride` 为空、auto-commit/agentTools 默认关）。
- 插件 `packages/host/package.json`：`engines.dsh >= 0.2.1-rc.5`；devDeps 的 generator/protocol 为 `0.2.2-alpha.2`；peer 为 `^0.2.1-rc.5 || ^0.2.2-alpha.2`。CI 的 npm 列固定 `DSH_SPEC=@deepseek-ai/dsh@0.2.1-rc.5`。

---

## 2. 目标 / 非目标 / 验收

### 目标

- G1 面板显示**当前会话**的工作区状态（分支、四组变更、冲突），并显示绑定仓库。
- G2 切会话立即生效（新订阅 R1 即该会话）。
- G3 读（status/diff/log/refs/blame…）与写（stage/commit/push/branch/stash/checkpoint 恢复…）使用**同一个 scope**。
- G4 后台写者（automation、agent tools）只作用于自己的会话；无法解析即跳过（fail-closed）。
- G5 多窗口并发：窗口 A 的写永远不落到窗口 B 的仓库。
- G6 单包同发：wire 变更一次闭合，不做跨版本兼容负担。
- G7 会话目录变化（worktree enter/exit、目录恢复）面板即时跟随。

### 非目标

- 不改 DSH 本体；不引入新的全局状态；不保留 `selectSession` 之类的过渡 API。
- 不在本计划内实现「同一页面多个会话同时显示」（DSH 一页一会话；多窗口由 scope 自然支持）。
- 不做同仓多分片合并的性能优化（留 0.5.x）。

### 验收

| ID | 检查 | 通过条件 |
|---|---|---|
| A1 | 纯函数解析 | `ScopeResolver.resolve(sessionId)` 无副作用；override 优先（先于会话校验）；live 用 workingDirectory；归档走 persistence + 投影缓存；无会话且无 override → `git/scope-unavailable` |
| A2 | 读写同源 | 任一写方法使用的 `repoRoot` 与同一调用链的 status/diff 一致（单测断言） |
| A3 | 跨会话隔离 | 会话 A 的 `turn/end` 自动提交只改 A 的仓库；B 面板在场时同样成立 |
| A4 | 多窗口 | 两窗口分别持有 A/B 会话，交替读写互不串仓（手测 + watcher 单测） |
| A5 | 失败闭合 | agent 无 `agent` 上下文、会话/目录不可用、委托会话无自己的目录时，写操作返回明确域码且零 git 写命令 |
| A6 | 生成面 | 生成描述符含 `gitRepoScope` lookup（`source:'lookup'`、`wire:'gitRepoScopeId'`）；`verify:load` 的 strict 往返通过（含 stream+uplink） |
| A7 | 客户端 | 每会话独立 store/流；图 tab 地址会话域；同 HEAD oid 的两个库切换后图重载 |
| A8 | worktree 跟随 | `worktree enter/exit`/目录恢复后 ≤1s 面板切到新仓库（事件驱动；轮询只兜底） |
| A9 | 可观测 | 面板显示 `repoRoot` + 会话短码；audit 条目带 `sessionId`，可追溯每次写落在哪个会话 |
| A10 | 回归 | 归档/恢复、fork、无提交仓库、`.git` 缺失目录、子代理会话页面、旧浏览器缓存均按预期（见 §7.4） |

---

## 3. 设计

### 3.1 `GitRepoScope` 与解析规则

```ts
// packages/host/src/types.ts
export type GitScopeSource =
  | 'workspace-override'   // Config.workspaceOverride（realpath 后）
  | 'working-directory'    // workingDirectory.get(live)（投影值，含其自身 defaultDirectory 兜底）
  | 'header-cwd'           // workingDirectory 服务缺席时的 header.cwd
  | 'projection-cache'     // 归档会话：sessionProjectionCache 的 workingDirectory

/** 一次仓库操作的会话上下文：host 侧对象，不过线（wire 只有 sessionId）。 */
export interface GitRepoScope {
  readonly sessionId: string
  readonly workspaceRoot: string
  readonly source: GitScopeSource
  /** origin==='subagent' || (delegationDepth ?? 0) > 0；仅诊断/审计用，不改变解析规则。 */
  readonly delegated: boolean
}
```

解析顺序（`packages/host/src/scope.ts`，纯函数；失败抛域错误，不缓存、不回落）：

1. `workspaceOverride` 非空 ⇒ `realpath(override)`，`source:'workspace-override'`。**先于会话校验**（部署级固定作用域，任何 sessionId 都解析到它）；`realpath` 失败 ⇒ `git/session-workspace-unresolved`（保留旧码，语义 = override 失效）。
2. live 会话（`sessions.get(sessionId)` 存在）：
   1. `workingDirectory.get(live)`（服务存在时权威；其内部已是「投影值 ?? defaultDirectory」，无需再拼 header 回退），`source:'working-directory'`；
   2. 服务缺席 ⇒ `live.header.cwd`，`source:'header-cwd'`；
   3. 都无 ⇒ 工具路径（`allowParent: true`）沿 `header.parentSession` 上溯到最近的、有目录的祖先，`source:'header-cwd'`/`'working-directory'`；UI 路径 ⇒ `git/scope-unavailable`。
3. 非 live 会话：`sessionPersistence.stat(id)` 取 header；`sessionProjectionCache.cachedSnapshot(header, ['workingDirectory'])` 取投影 ⇒ `source:'projection-cache'`；否则 `header.cwd` ⇒ `'header-cwd'`；否则工具路径上溯，UI 路径 `git/scope-unavailable`。
4. 全部失败 ⇒ `git/scope-unavailable`（`details.sessionId`），**不回落**任何其他会话。

**委托会话（D4 修正）**：不做提前拒绝。子会话 `header.cwd` 继承父会话，且它的 workingDirectory 可以被自己的工具改成独立目录；因此「自己的目录」就是权威答案。`eligibleSessionCwd`（`workspace.ts:93-97`）**只保留给记录器/自动化资格判断**，不再用于目录解析。

**命名纪律**：`workspaceRoot` = 会话目录；`repoRoot` = `probeRepoRoot`（`rev-parse --show-toplevel`）之后的结果。任何字段/注释/测试都不再把 `workspaceRoot` 叫 `root`。

> 与 `workspaceFiles` 的差异（有意）：它 live 用 `sandboxPolicy.resolve({session}).workspaceRoot`（sandbox 根）；git 需要的是会话 cwd（子目录也能向上发现仓库），故用 workingDirectory。

### 3.2 lookup 声明与注册

```ts
// packages/host/src/types.ts（宿主侧类型；wire 只有身份）
declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertLookupMap {
    gitRepoScope: TypertLookup<GitRepoScope, string>
  }
}
```

```ts
// packages/host/src/index.ts（构造期；时序用 ctx.inject，不裸 ctx.get）
ctx.inject(['sessions', 'typert'], (scope) => {
  scope.typert.lookups.register('gitRepoScope', {
    parameter: 'gitRepoScope',
    wire: 'gitRepoScopeId',        // wire 固定为 `${key}Id`
    resource: 'session',           // 访问控制把该调用计入 session 资源（S1 差异：类型不可达，见下方 S1 结论）
    hostTypeSymbol: 'dsh-gitkit/types#GitRepoScope',   // S1 实测钉死（原预期 dsh-gitkit#…，实为 types 子模块路径）
    wireTypeSymbol: 'dsh-gitkit/types#GitRepoScopeId', // S1 实测钉死；wire 类型必须是命名公共类型（= string 别名）
    resolve: sessionId => this.scopes.resolveForWire(sessionId),
  })
})
```

- 方法形态：`async status(gitRepoScope: GitRepoScope, signal?: AbortSignal)`；lookup 参数**必须必填、参数名必须等于 key、`signal` 必须最后**。
- `resolveForWire` 失败时抛 `RemoteError`（`git/scope-unavailable` / `git/scope-required`），gateway 原样透传；**不要返回 `undefined`**（那会变成 `gateway/lookup-not-found`）。
- 客户端调用面：`rpc.status(sessionId, signal)`；流的 `followStatus(sessionId, signal)`。`GIT_NAMESPACE_METHODS` 名单不变（scope 是参数，方法数仍 56）。
- 旧客户端（旧 bundle）对新 host：`gateway/arguments-invalid`（缺 `gitRepoScopeId`）→ UI 统一提示「刷新页面以加载新插件」。
- `identity`/`diff` 的首参已叫 `scope`（`GitIdentityScope`/`DiffScope`）：wire + 客户端 + `verify:load` 同步改名为 `identityScope`/`diffScope`，避免 `diff(scope, scope, …)`。

**可选方案（记录，不采用）**：平台的 `@RemoteScope('agent')` + 客户端 Context 适配器可以做「客户端自动省略身份参数」，但它要求作用域服务与 Client Context 双向适配器，且 `agent` lookup 只解析 live Agent（归档会话不可用）、不能承载 override/持久化回退；本计划用「lookup 参数 + 客户端显式传 sessionId」的 `workspaceFiles` 同款形态。

**S1 spike 实测结论（2026-11-28，分支 `spike/git-repo-scope-lookup`，B1 确认——形态 A 可行；生成器面以产物实证，S1-②③④ 运行时断言已在 verify:load 闸门首跑全过（日志原文见条目 2/3），verify:load 整链 PASS 待 spike 流 cookie 修正后闸门复跑确认）**：

- **条目 1（描述符生成）成立**：本包 `types.ts` 声明合并 `TypertLookupMap.gitRepoScope` + 构造期 provider 注册，即可为第三方包生成 `source:'lookup'` 参数描述符。两个 symbol 实读 `build:host` 产物钉死：`hostTypeSymbol = dsh-gitkit/types#GitRepoScope`、`wireTypeSymbol = dsh-gitkit/types#GitRepoScopeId`（产物实证：`packages/host/lib/typert.remote-client.js` 的 `git/status`/`git/followStatus` parameters[0] 均为 `{name:'gitRepoScope', wire:'gitRepoScopeId', source:'lookup', codec.typeSymbol:'dsh-gitkit/types#GitRepoScopeId', jsonSchema:{"type":"string"}}`；`typert.host.js:3228` 含 GitRepoScope 接口反射）。wire 类型必须是**命名公共类型**——生成器拒绝原始 `string`（analyzer「lookup and Context wire types must be named public types」），故 `types.ts` 导出 `GitRepoScopeId = string` 别名。
- **条目 2（宿主加载 + ctx.inject）成立（闸门实证）**：0.2.3-alpha.2 源码构建宿主的注册契约逐字段吻合——`ctx.inject(['sessions','typert'], …)` 在插件 fiber 内注册 provider（index.ts 构造期，非裸 `ctx.get`）；`typert.lookups.register` 返回 TypertDisposer（`packages/typert/registry/src/service.ts:296`），插件侧强转 `() => void` 合法、dispose 语义有效。resolve 返回 undefined ⇒ `gateway/lookup-not-found`、抛 RemoteError ⇒ 原样透传——spike resolver 抛 `git/scope-unavailable` 是正确形态。**verify:load 闸门实跑（2026-11-28）输出：`S1 lookup OK: resolver RemoteError passes through as git/scope-unavailable (details.sessionId kept)`——lookup 解析、strict 描述符装载、域错误透传全链实证。**
- **条目 3（stream+lookup+uplink）成立（闸门实证）**：`followStatus(gitRepoScope, signal)` lookup 首参开流 → R1 initial 帧；uplink `{type:'refresh'}` → R5 manual 帧；`spike-missing` 开流 → error 帧 `git/scope-unavailable` 透传。`verify-load.mjs` `spikeFollowStatusStream` 以 raw WebSocket（Node 22 内置 undici WebSocket 支持 headers 注入 cookie）断言三帧形状，**闸门实跑（2026-11-28）输出三步全 OK：`S1 stream+lookup OK … R1 initial frame` / `S1 uplink OK … R5 manual frame` / `S1 stream error passthrough OK … git/scope-unavailable`**——平台此前无生产实例的 R12 未知已收口。同轮实证的平台行为（登记）：**API operator cookie 与 mux socket 单绑定——`/api/remote.mux` upgrade 把该 cookie 的 operator Peer 绑为 owned socket，socket close 即撤销（DSH `authentication-token/src/index.ts` webserver/upgrade → release() → `apiPeers.delete` + `peer.dispose`），此后该 cookie 的任何 HTTP RPC 得 401**；0.5.0 客户端会话池无影响（每窗口一条 mux 连接、多流复用；断线重连走 /connect 重铸），verify-load 的 spike 流已改用一次性专用 cookie（`spikeFollowStatusStream` 内 `/connect` 另铸，不复用 `ctx.apiCookie`）。
- **条目 4**：strict 往返域错误透传（`git/scope-unavailable` + `details.sessionId` 原样过线、不折叠 `gateway/lookup-failed`）与旧客户端缺参拒绝（`gateway/arguments-invalid`）已并入同一 phase 断言。
- **条目 5（npm 探活）**：2026-11-28 实跑 `npm view @deepseek-ai/dsh versions --json`，发布列表末项即 `0.2.3-alpha.2`——**已发布** ⇒ 按 §8.5 CI npm 列应钉 `DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2` 保持严格门（落地动作归 0.5.0-commit-8；spike 分支不动 CI，`.github/workflows/ci.yml:49`/`release.yml:95` 仍钉 0.2.1-rc.5）。devDeps 结论：**维持 0.2.2-alpha.2 不升级**——生成器已认 lookup（条目 1 产物即证），无需升 0.2.3-alpha.2、无需重 vendored `packages/typert-protocol`。
- **resource 缺席差异（登记）**：spike provider 不声明 `resource`——`TypertResourceKindFor<Wire>` 依赖 `TypertResourceMap` 声明合并，本包类型程序无 session 资源注册（平台侧由 session 包声明），声明即 `never`。resource 只影响资源声明面、不影响 lookup 解析；0.5.0 要 `resource:'session'` 需先解决类型可达性（session 包类型进 host 编译面）。
- **spike 临时形态（防误判声明）**：① `resolveSpikeScope` 非 override 一律标 `source:'header-cwd'`，与 WorkspaceResolver 实际来源（`GitIdentityResult.workspaceSource = 'workspace-override'|'session'`）失真——source 字段 spike 阶段不可作行为依据，0.5.0 ScopeResolver 才有真实四态来源；② `followStatus` 仅 `void gitRepoScope` 丢弃 lookup 参数，流仍是全局单管线（R1–R6 断言面行为不变），watcher.spec 两处传假 scope 只求过签名；0.5.0 按分片语义重写而非仅补参数；③ client 面（`mount.ts` GitNamespaceFace / `git-status-source.ts`）仍旧签名——bundle 由新描述符重生成后旧客户端运行时全部 `gateway/arguments-invalid`，属预期中间态（0.5.0-commit-7 修），`verify-load` 的 bundle 断言只查字符串存在、抓不到该运行时 break；④ `verify-install.mjs:458` 的 `git/status` 无参调用未同步，spike 分支误跑 verify:install 该阶段必红（预期内，S1 闸门只含 verify:load，0.5.0-commit-8 统一改）。

### 3.3 引擎与服务面改造

- 删除 `WorkspaceResolver`，新增 `ScopeResolver`（纯解析）+ 既有 `probeRepoRoot`。
- 引擎公有方法统一加首参 `scope: GitRepoScope`，内部 `workspace.resolve()` 全部替换；每个引擎的私有 `resolveRepoRoot(op, signal)` 改签为 `resolveRepoRoot(scope, op, signal)`（或直接传 `scope.workspaceRoot` 给共享 probe）。
- 首参豁免（不读仓库）：`ping`、`agentToolsStatus`、`auditLog`、`automationStatus`、`checkpointList`、**`checkpointDiff`**（走 `workspaceChanges`，`checkpoints.ts:218-231`）。
- 需要 scope 但不显眼的两处：`attributionGet`（依赖 status 扫描）、`checkpointRestore`（`checkpoints.ts:302`）。
- `checkpointDiff` 继续用 `options.sessionId`（条目自带、比 UI 槽位更准），不换成 scope。
- `withWrite(scope, op, run, fieldsOf, options)`：30 个调用点补首参；`afterWrite(scope)` = `statusEngine.invalidate(scope)` + `statusWatcher.notifyMutation(scope)`。
- `followStatus(gitRepoScope, signal?)`：`statusWatcher.follow(scope, signal)` + `pumpFollowCommands(scope)`（uplink 只刷新该分片）。

### 3.4 status 缓存

- `cache: Map<string, { at: number; state: StatusState }>`，键 = `scope.workspaceRoot`，容量 8（LRU 近似）；`inFlight: Map<string, Promise>` 键不变。
- **不做 repoRoot 键**：`current()` 先解析 workspaceRoot，用 repoRoot 作键会多一条 `rev-parse`；同仓不同会话共享缓存是 0.5.x 的优化项，不是正确性要求。
- `invalidate(scope)`：只删 `scope.workspaceRoot` 条目；epoch 仍全局（别的分片偶发丢一次缓存回填，无害）。
- `buildFrame` 每次重算前 `invalidate(shard.scope)`（现状是全局 `invalidate()`）。

### 3.5 watcher 分片与即时跟随

- `follow(scope, external?)`；分片键 = **`scope.sessionId`**（不是 workspaceRoot：会话目录会变）。
- 分片持有：`subscribers`、`lastFrame`、`chain`、`repoRoot`、`watchers`、`episode`、`degraded`、`warned`、`watchGeneration`、`debounceTimer`。分片**不钉死 scope**：`buildFrame` 每次用注入的 `resolveScope(sessionId)` 重解析当前 scope；`workspaceRoot` 变了就关闭/重建 watcher、清基线、强制出帧。
- 全局只保留一个轮询定时器，遍历活跃分片 `requestSync('poll')`；引用归零关闭该分片的 watcher 与定时器。
- 新增帧 reason **`'scope'`**（`types.ts:1202` 的联合扩展）：与 `'manual'` 同等待遇、不过 R2 去重（`REASON_PRIORITY` 首位，`kickDrain` 的旁路条件加 `reason === 'scope'`）。客户端签名含 `repoRoot`，不会误丢。
- 即时跟随的触发：`index.ts` 注册 `ctx.on('session/event', (session, event) => { if (event.type === 'workspace-root/change') statusWatcher.requestSync(session.id, 'scope') })`（`event.data = { cwd }`）。事件由 `workingDirectory.set` append、经 `session/event` 发布；与现有 `turn/start` 监听同一机制。
- `notifyMutation(scope)`：对所有活跃分片 `requestSync('mutation')`（N 小、R2 去重；0.5.x 再按 repoRoot 收窄）。`refresh(scope)`（R5 uplink）只打该分片。
- `retargetWatchersIfNeeded` 改成分片内逻辑（三目标 = 该分片 repoRoot 的 `.git/index`、`.git/HEAD`、根目录 depth 0）。

### 3.6 后台写者

| 写者 | 作用域来源 | 规则 |
|---|---|---|
| `automation.ts`（auto-commit / auto-branch） | 触发事件的 `sessionId`（已有） | 直接用 scope（`resolveForWire`）跑 status/add/commit；解析失败 ⇒ 跳过 + audit `skipped: scope-unavailable`；不再与全局解析比对（0.5.0 删除 Phase 0 的临时核对） |
| `agent-tools.ts`（git_stage/unstage/commit 等） | `exec.agent?.id`（`GitToolRunContext` 新增 `agent?: { id: string }`） | 缺失 ⇒ 零命令拒绝（`git/scope-required`，reason `no-session-context`）；存在 ⇒ `resolve(sessionId, { allowParent: true })`；工具写允许（工具本来就代表 Agent 执行） |
| `checkpoints` restore / attribution | scope | `checkpointRestore` 用 scope 探 repoRoot；`attributionGet` 用 scope 的 status |
| `message-gen.ts` | scope | 路由捕获从单值 `capturedRoute` 改成 `Map<sessionId, LlmRoute>`；`generateCommitMessage(scope, …)` 用 `scope.sessionId` 的路由，缺则回落 Config，仍无 ⇒ `git/llm-route-unresolved` |

### 3.7 客户端

- **会话级 store 池**（`client/index.ts`）：

```ts
interface SessionStores {
  source; changes; graph; compare; blame; checkpoint; refs: number;
  commitDialog; admin; changesOps; pr;   // 动作面闭包持有 sessionId
}
const pool = new Map<string, SessionStores>()
function acquire(sessionId: string): SessionStores   // 首次创建 source（followStatus(sessionId)）+ 各 store/动作面
function release(sessionId: string): void            // refs 归零 ⇒ dispose（关流、释放 store）
```

- 挂载点都已有 sessionId：header inject 首参（`client/index.ts:297`）、graph tab inject 首参（`:258`）、changes tab 从 contentId 解析（`GitChangesTab.tsx:292`，**不需要给 changes tab 的 inject 加参数**）。三者在 `useEffect` 里 `acquire`/`release`（依赖 sessionId）。
- `createGitStatusSource(rpc, sessionId, hooks)`：`rpc.followStatus(sessionId, signal)`；删 `bindSession`/`selectSession` 设想。
- `git-graph-store`：每会话实例；保留 `repoRoot` 变化强制 `reset()` 双保险；同 oid 两仓由每会话独立 store 天然隔离。
- 地址：`gitGraphAddress(sessionId)` = `dsh-resource://dsh-plugin.git/graph/{sessionId}`；tab 定义 `patterns: ['dsh-resource://dsh-plugin.git/**']` + `canOpen` 严格解析；旧静态地址保留一版只读兼容（R5）。header「提交图」、WIP 节点跳转、命令面板/快捷键都改用会话版。
- 对话框/动作面：`commitDialogFace`/`adminFace`/`changesOps`/`prFace` 随会话池创建（闭包持有 sessionId）；打开中的对话框在会话归档后收到 `git/scope-unavailable`，UI 显示可重试错误。
- `graphIntent` 保持全局，但意图加 `sessionId` 字段，图 tab 忽略非本会话意图（多窗口防串）。
- 错误映射（`rpc-error.ts`/store）：`git/scope-required`（歧义/无上下文）、`git/scope-unavailable`（会话/目录不可用）、`gateway/arguments-invalid`/`lookup-unavailable`/`lookup-not-found`/`provider-mismatch`（统一「刷新页面以加载新插件」）；`git/session-workspace-unresolved` 归入 override 失效提示。状态源的「不可用」投影把 `scope-unavailable` 与 `session-workspace-unresolved` 同列。
- 保留 `ctx.get('remote.git')` 读法（`client/remote/mount.ts:236-241`）。
- locale：`scope.required`、`scope.unavailable`、`repo.fixed`、`repo.bound`、`refresh.hint`（zh/en 同步，`check:locale`）。

### 3.8 可观测性

- 面板显示绑定仓库：header 按钮 tooltip + 变更 tab 顶栏显示 `repoRoot`（截断）与会话短码；`workspaceOverride` 时显示「已固定」徽标。0.4.1 起提供（此时读数仍可能是旧的，但至少写入被挡且用户能看见绑定值）。
- audit：`AuditEntry` 增 `sessionId: string | null`（条目级，不进 summary 串）；`AuditEngine.record` 增第六参；`withWrite` 传 `scope.sessionId`，`autoFetch` 传 `null`；`AuditLogEntry` 类型与 `verify-load` 断言同步（`audit-snapshot.spec` 是字段子集断言，不会破；补一条带 sessionId 的用例）。
- 日志：写操作 info 行附加 `sessionId` 短码（不落文件内容/消息正文的纪律不变）。

### 3.9 生命周期与兼容

| 场景 | 行为 |
|---|---|
| `workspaceOverride` 配置 | 所有 scope 解析到固定目录，`source:'workspace-override'`；面板「已固定」；会话切换不改变面板 |
| 会话归档/关闭 | 面板随 tab 卸载；仍打开的动作收到 `git/scope-unavailable`，可重试 |
| `worktree` 迁移 / 目录恢复 | `workspace-root/change` → 分片重解析 → retarget → `scope` 帧（即时）；轮询兜底 |
| fork | 子会话有自己的 header/workingDirectory，按会话解析 |
| 子代理会话 | 按自己的 workingDirectory 解析（header.cwd 继承父会话）；无目录时工具上溯父会话、UI 拒绝 |
| 旧浏览器缓存 | `gateway/arguments-invalid` → 「刷新页面」；硬刷新后正常 |
| 同进程多窗口 | 每窗口按自己的会话 scope 调用；写只落本会话仓库 |

---

## 4. 分阶段实施

### S1 —— lookup 可行性 spike（0.5–1 人日，先做）

在临时分支用现有 0.2.2-alpha.2 工具链验证（不合并进主干）：

1. `TypertLookupMap` 声明 + provider 注册能否为**第三方包**生成带 `source:'lookup'` 的描述符；实读生成产物的 `hostTypeSymbol`/`wireTypeSymbol`/`wire`，钉死值。
2. 宿主（源码构建的 0.2.3-alpha.2）能否加载并解析该描述符；`ctx.inject(['sessions','typert'])` 在插件 fiber 中注册是否生效。
3. **stream + lookup + uplink** 组合（`followStatus` 形态）是否完整可用——平台没有现成生产实例，这是最大的未知。
4. `verify-load.mjs` 的 strict 往返（含 `git/scope-unavailable` 透传、旧客户端 `arguments-invalid`）。
5. 查 `npm view @deepseek-ai/dsh versions --json`：0.2.3-alpha.2 是否已发布（决定 CI npm 列，见 §8）。

**退出条件**：结论落纸（B1 确认 / 落 B2），并把两个 symbol 的实际值写进 §3.2。B2 回退 = 首参 `sessionId: string`，服务内 `resolveForWire` 手写解析；wire 面不变，客户端调用面不变。

### Phase 0 —— fail-closed（发布 0.4.1，1.5–2 人日）

**目标**：先止血，不新增功能。

1. `workspace.ts`：
   - 保留旧 `resolve()`；
   - 新增 `workspaceOfSession(sessionId)`：`ctx.get('workingDirectory')?.get(live) ?? live.header.cwd`；失败抛 `git/scope-unavailable`（0.4.1 不做持久化回退）；
   - 新增 `activeWorkspaces()`：`Map<sessionId, cwd>`（`turn/start` 写入，`session/disposed` 删除），计算时过滤 `sessions.get(id) !== undefined`，返回不同目录集合。
2. `error-codes.ts`：新增 `git/scope-required`（`details.reason: 'ambiguous-session-workspace' | 'no-session-context'`）、`git/scope-unavailable`（`details.sessionId`）。
3. `index.ts`：
   - Config 增 `writeGuard: 'ambiguity' | 'off'`，默认 `'ambiguity'`；`'off'` 时启动 warn 一次（0.5.0 删除该键）；
   - `withWrite` 入口 `assertWriteAllowed()`：override 非空 ⇒ 放行；`activeWorkspaces().size <= 1` ⇒ 放行；否则抛 `git/scope-required`。
4. `agent-tools.ts`：`GitToolRunContext` 增 `agent?: { readonly id: string }`；3 个写工具执行前：无 agent ⇒ 零命令 `git/scope-required`（no-session-context）；`workspaceOfSession(agent.id)` 与 `workspace.resolve().root` 不一致 ⇒ 零命令拒绝。
5. `automation.ts`：`workspace.resolve()` 后追加 `workspaceOfSession(sessionId)`，与解析结果不一致 ⇒ 跳过 + audit（`skipped: scope-mismatch`）。
6. `autoFetchOnce`：`workspaceOverride === ''` ⇒ 直接返回（debug 一次）。
7. 客户端：header/变更 tab 显示 `repoRoot` + 会话短码；写入被 `git/scope-required` 拒绝时显示「多工作区，写入已停用」+ reason；locale 两条。
8. 测试：`workspace.spec`（activeWorkspaces/disposed/override）、`index` 写守卫单测、`agent-tools.spec`（无 agent / 目录不一致 ⇒ 零命令）、`automation.spec`（A turn/end + B 在活跃集 ⇒ 跳过；只有 A ⇒ 提交 A）、`error-codes.spec`。
9. 文档：`docs/capability-spec.md` 两条错误码；README「多工作区写保护」；release note 写明 autoFetch 暂停与读数可能仍旧。

**退出条件**：全量测试绿；`verify:load`/`verify:install`（dev-tree 列）通过；0.4.1 发布且 profile 升级。

### Phase 1+2 —— wire 一次闭合（发布 0.5.0，9–12 人日）

**提交序列**（每步保持 `tsc` + 相关测试绿，不发布中间态）：

1. `scope.ts` + `GitRepoScope`/lookup 声明 + 表驱动测试（override、live、归档、无目录回退、目录消失、委托自己的目录）。
2. 逐引擎加 scope 首参（status/diff/graph → mutations/commit → remote-ops/refs-admin → 其余），每个引擎跑自己的 spec。
3. `status.ts`：缓存 Map 键 workspaceRoot、`invalidate(scope)`；`verify` 旧行为不变。
4. `watcher.ts`：sessionId 分片、每帧重解析、`scope` 帧、`workspace-root/change` 监听、uplink 按分片。
5. `index.ts`：51 个方法首参 scope（豁免 §3.3 六个）、`identity`/`diff` 改名、`followStatus(scope)`、withWrite/afterWrite 带 scope、lookup 注册、`REMOTE_METHODS` 注释更新。
6. 后台写者：automation/agent-tools/checkpoints/attribution/message-gen 路由；audit `sessionId`。
7. 客户端：会话池、status source 带 sessionId、6 个 store、4 个动作面、图地址会话域、错误映射、locale、graphIntent 会话字段。
8. scripts/docs：`verify-load`（单会话 + 描述符 + 两个错误码 + stream+uplink）、`verify-install`、`capability-spec`/README/AGENTS/CLAUDE、两条错误码、版本号 0.5.0。
9. 发布 0.5.0；profile 单包升级；重启 `dsh web`；浏览器硬刷新。

**退出条件**：A1–A10 全过；`verify:load`/`verify:install` 通过；§7.4 手工矩阵全过。

### Phase 3 —— 收敛与性能（0.5.x，2–3 人日）

- 同 `repoRoot` 分片合并（引用计数 + 单定时器）；`notifyMutation` 按 repoRoot 收窄。
- 同仓多会话共享 status 缓存（可选）。
- autoFetch 重新设计（按活跃仓/会话）；删除 `writeGuard`。
- 多窗口、fork、worktree、归档恢复压力回归；文档收口。

### 估算

| 阶段 | 人日 |
|---|---|
| S1 | 0.5–1 |
| 0.4.1 | 1.5–2 |
| 0.5.0 | 9–12 |
| 0.5.x | 2–3 |
| **合计** | **13–18** |

---

## 5. 逐文件改动清单

### 5.1 host

| 文件 | 改动 |
|---|---|
| `packages/host/src/scope.ts`（新） | `ScopeResolver`、`resolveForWire`、`allowParent` 上溯、override/持久化回退、`workspace-root/change` 辅助 |
| `packages/host/src/types.ts` | `GitRepoScope`/`GitScopeSource`、lookup 声明、`GitStatusFrameReason` += `'scope'` |
| `packages/host/src/workspace.ts` | 0.4.1 增 `workspaceOfSession`/`activeWorkspaces`；0.5.0 删除，逻辑迁入 `scope.ts` |
| `packages/host/src/index.ts` | 51 方法首参 scope；`identity`/`diff` 改名；`followStatus(scope)`；withWrite/afterWrite；lookup 注册；`session/event` 的 `workspace-root/change` 监听；Config `writeGuard`（0.4.1） |
| `packages/host/src/status.ts` | `current(scope)`；缓存 Map；`invalidate(scope)` |
| `packages/host/src/watcher.ts` | sessionId 分片；每帧重解析；`scope` 帧；`retarget`；单轮询定时器；`notifyMutation/refresh(scope)` |
| `packages/host/src/{diff,graph,blame,commit,mutations,remote-ops,refs-admin,staging-patch,stash,conflicts,merge-rebase,time-travel,checkpoints,admin-repo,submodule,diagnostics,guard-scan,message-gen,pr}.ts` | 公有方法首参 scope；`resolveRepoRoot` 改签 |
| `packages/host/src/automation.ts` | 事件 sessionId 解析 scope；写后失效带 scope；0.5.0 删临时核对 |
| `packages/host/src/agent-tools.ts` | `GitToolRunContext.agent`；写工具 scope；缺 agent 零命令 |
| `packages/host/src/message-gen.ts` | 路由按 sessionId |
| `packages/host/src/audit.ts` | `sessionId` 条目字段 |
| `packages/host/src/error-codes.ts` | 两个新码的 details；旧 `session-workspace-unresolved` 保留为 override 失效 |
| `packages/host/src/session-watch.ts` | 保留（检查点环），不再供 cwd |

### 5.2 client（均在单包内）

| 文件 | 改动 |
|---|---|
| `client/index.ts` | 删根级 store；会话池 acquire/release；三挂载点 acquire；动作面会话化；`connection/reset` 清池；面板显示 repo |
| `client/remote/mount.ts` | `GitNamespaceFace` 签名（首参 sessionId）；`followStatus(sessionId, signal)`；保留 `ctx.get('remote.git')` |
| `client/store/git-status-source.ts` | 构造带 sessionId；`followStatus(sessionId)`；错误映射 |
| `client/store/{git-graph-store,git-changes-store,changes-tab-store,checkpoint-store,git-blame-store,git-compare-store,graph-tab-store}.ts` | 每会话实例化；图 store `repoRoot` 变化强制 reset |
| `client/addresses.ts` | `gitGraphAddress`/`parseGitGraphAddress`；旧地址只读兼容 |
| `client/components/{GitHeaderButton,GitChangesTab,git-graph-tab}.tsx` | acquire/release；会话域地址；repo 显示 |
| `client/components/*`（对话框） | 会话化动作面；错误映射/重试 |
| `client/{changes-ops-face,admin-face,pr-face,commit-dialog-face}.ts` | 工厂持 sessionId |
| `client/{locales.ts,rpc-error.ts}` | 新错误码/文案/刷新提示 |

### 5.3 构建/脚本/文档

| 文件 | 改动 |
|---|---|
| `scripts/build-client.mjs` | 无结构改动（仍产 `lib/client.js`），确保重建 |
| `scripts/verify-load.mjs` | 新描述符/错误码断言；`gitRepoScopeId` 与 stream+uplink 往返；单会话夹具；override 只用于固定仓库 |
| `scripts/verify-install.mjs` / `verify-target.mjs` | npm 列按 §8 调整（`SKIPPED-ENGINES-FLOOR` 语义） |
| `docs/capability-spec.md` | §① 方法表加 scope 列；§③ client 面；两条错误码 |
| `README.md` / `AGENTS.md` / `CLAUDE.md` | 三清单一致性说明追加 lookup；删除「单 session 单仓库」措辞；§6 版本证据改写 |
| `packages/host/package.json` + 根 `package.json` | 版本（0.4.1/0.5.0）；`engines.dsh`；peer；devDeps（按 S1 结论） |

---

## 6. 接口草案

```ts
// types.ts
export interface GitRepoScope { readonly sessionId: string; readonly workspaceRoot: string; readonly source: GitScopeSource; readonly delegated: boolean }
```

```ts
// scope.ts
export interface ScopeDeps {
  readonly override: string
  sessions?(): { get(id: string): { readonly id: string; readonly header: { readonly cwd?: string; readonly origin?: string; readonly delegationDepth?: number; readonly parentSession?: string } } | undefined } | undefined
  workingDirectory?(): { get(session: unknown): string } | undefined
  persistence?(): { stat(id: string): Promise<{ header: { cwd?: string } } | undefined> } | undefined
  projectionCache?(): { cachedSnapshot(header: unknown, keys: readonly string[]): { values: { workingDirectory?: string | null } } | undefined } | undefined
}
export class ScopeResolver {
  constructor(deps: ScopeDeps)
  async resolve(sessionId: string, options?: { allowParent?: boolean }): Promise<GitRepoScope>
  async resolveForWire(sessionId: string): Promise<GitRepoScope> // 失败抛 RemoteError
}
```

```ts
// index.ts
@Remote
async status(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<GitStatusSnapshot> { return this.statusEngine.current(gitRepoScope, signal) }

@Remote({ mode: 'stream' })
followStatus(gitRepoScope: GitRepoScope, signal?: AbortSignal): RemoteStream<GitStatusFrame, GitFollowCommand> {
  const stream = this.statusWatcher.follow(gitRepoScope, signal)
  this.pumpFollowCommands(gitRepoScope)
  return stream
}
```

```ts
// watcher.ts（骨架）
follow(scope: GitRepoScope, external?: AbortSignal): AsyncIterable<GitStatusFrame> // 分片键 = scope.sessionId
private shards = new Map<string, RepoShard>()
// RepoShard: { sessionId, scope(最新), subscribers, lastFrame, repoRoot, chain, watchers, ... }
// buildFrame(shard): const scope = await resolveScope(shard.sessionId); if (scope.workspaceRoot !== shard.scope.workspaceRoot) retarget(shard, scope)
```

---

## 7. 测试计划

### 7.1 host

| 文件 | 新增/修改 |
|---|---|
| `workspace.spec.ts` | 纯解析：override 优先（即使 session 无效）；live 用 `workingDirectory.get`；服务缺席回退 header；归档走持久化 + 投影缓存；无目录回退父会话（工具）/拒绝（UI）；目录消失；activeWorkspaces + disposed |
| `status.spec.ts` | scope 首参；两仓各自缓存；`invalidate(scope)` 只影响本仓；unborn/非仓库三态 |
| `watcher.spec.ts` | 双分片独立（A 帧不投 B）；`workspace-root/change` → 分片重解析 + `scope` 帧；分片引用归零关 watcher；单轮询定时器；R2 去重按分片；uplink 只刷本分片 |
| 各引擎 spec（约 20 个） | 签名夹具 + 双仓同 oid「写只落 A」各 1 例 |
| `automation.spec.ts` | A 的 turn/end 在 B 存在时只提交 A；auto-branch 同；autoFetch 无 override 时跳过 |
| `agent-tools.spec.ts` | 无 agent ⇒ 零命令；委托会话自己的目录优先；写只落 agent 会话 |
| `checkpoints.spec.ts` | 归档恢复；`scope-unavailable`；restore 只落本会话；`checkpointDiff` 不吃 scope |
| `message-gen.spec.ts` | A/B 两会话路由不串；缺路由回落 |
| `audit-snapshot.spec.ts` | 条目带 sessionId（subset 断言不破，补一例） |
| `error-codes.spec.ts` | 两新码 details 形状 |

### 7.2 client

| 文件 | 用例 |
|---|---|
| `git-status-source.spec.ts` | 每会话 source；`followStatus(sessionId)`；错误映射；release 后流关闭 |
| `graph-store.spec.ts` | 每会话图；同 oid 两仓切换重载；unborn 各自空态 |
| `changes-store.spec.ts` / `checkpoint-view.spec.ts` / `git-blame-store.spec.ts` | 会话池隔离 |
| `remote-mount.spec.ts` | 新方法面转发；`ctx.get('remote.git')` 回归 |
| `loader-composition.spec.ts` | 三方法表 + scope 首参；错误码常量 |
| `ui-model.spec.ts` / `wip-node.spec.ts` | 会话域地址与 WIP 跳转 |

### 7.3 真宿主（脚本）

- `verify-load.mjs`：新描述符（`gitRepoScope`/`gitRepoScopeId` + 两错误码）、strict 往返、stream+uplink、`identity`/`diff` 改名后的参数；**单会话**夹具（override 固定仓库）；不做双会话（脚本是 raw-RPC，无 turn 驱动）。
- `verify-install.mjs`：单包 `file:` 安装 → 装载 → `git/status` ready → client entry；npm 列按 §8。

### 7.4 手工回归矩阵

| 场景 | 期望 |
|---|---|
| 会话 A（有仓）/ B（另一仓）交替 | 面板跟随；写只落当前会话 |
| 两仓同 HEAD oid / 都 unborn | 图/详情不串 |
| 目录不是仓库 | 初始化卡片；写按钮不可用 |
| `worktree enter/exit` | ≤1s 面板跟随（事件驱动） |
| 归档 → 恢复会话 | 面板恢复正确仓库 |
| 子代理会话页面 | 显示自己的 workingDirectory；无目录时 unavailable |
| 两窗口 A/B 并发 | 互不串仓 |
| `workspaceOverride` | 固定目录；切会话不变；面板「已固定」 |
| 旧浏览器缓存 | 提示刷新；刷新后正常 |

**实跑记录（2026-12-11，本机临时宿主 + 真 git 夹具，宿主 RPC 层；不含界面目视）**：

| 场景 | 判定 | 证据（宿主侧） |
|---|---|---|
| 会话 A / B 交替 | 通过 | A（`repo-a`）/ B（`repo-b`）交替 `status`/`log`/`stage`/`commit`；写只落当前会话，world 重读确认另一仓零改动 |
| 两仓同 HEAD oid / 都 unborn | 通过 | A/B 同 oid 下 `worktreeList` 判别（A=2 / B=1）；`repo-unborn-1`/`repo-unborn-2` 两个无提交仓各自 unborn、`log` 为空、互不串 |
| 目录不是仓库 | 通过 | `plain-dir`：`status`/`stage`/`commit` 均 `git/no-repository`（`details.probed` = 会话目录，目录内未生成 `.git`）；正向路径 `initRepository` → unborn |
| `worktree enter/exit` ≤1s | **未执行** | 只有 agent 工具能改会话目录；临时 profile 无 DeepSeek 凭证，无法驱动 enter/exit |
| 归档 → 恢复 | 通过 | `workspace/archiveSession` 后 `status` 仍解析 `repo-a`（归档持久化 + 投影缓存）；`unarchiveSession` 后一致 |
| 子代理会话页面 | **未执行** | 临时 profile 无子代理 bundle，无法起子代理会话 |
| 两连接 A / B 并发 | 通过（宿主侧） | 两个独立 cookie + 两个会话 + 两条 `followStatus` 流：A 改动 → 只出 A 帧（1762 ms，`reason=change`）、B 静默；反向只出 B 帧（1864 ms）。**浏览器两窗口目视未执行** |
| `workspaceOverride` | 通过 | override 钉 `override-repo`：cwd 分别为 repo-a / repo-b 的 A、B 均解析到 override；`status.workspaceOverride=true`；`identity.workspaceSource=workspace-override`；不存在的 sessionId 亦解析到 override（规则 1 先于会话校验）；world HEAD `904ade7` 与 status 一致 |
| 旧浏览器缓存 | **未执行** | 需真实浏览器持旧 bundle 缓存；本轮只有宿主侧 |

口径：以上为宿主 RPC 层实跑（临时 profile + 临时仓库夹具 + world 重读），**面板目视（跟随 / 初始化卡片 / 「已固定」徽标）未走查**；探针脚本为一次性临时脚本，未入库。

---

## 8. 发布与部署

1. **构建**：`pnpm run build`（`build:host` → `build:client`）；不改 pnpm 版本策略，不手工删装/拷 `lib`。
2. **版本**：0.4.1 / 0.5.0；根与 `packages/host/package.json` 同步；单包 `dsh-gitkit`。
3. **安装（本机，源码构建运行时）**：profile 单包 `file:` 安装（`dsh plugin --profile web add file:<repo>/packages/host`）或 registry 升级；**不改 profile 里与 dsh 源码树无关的 bundles**。
4. **重启**：0.4.1/0.5.0 都改 host 半 ⇒ 重启 `dsh web` + 浏览器硬刷新；0.5.0 还要确认服务端返回的是新 `lib/client.js`。
5. **引擎下限与 CI（源码构建特有）**：
   - `engines.dsh = ">=0.2.3-alpha.2"`；peer 对齐；README §6 的证据改为「0.2.3-alpha.2 源码构建（HEAD 4b399c3）逐符号核对 + S1 实测 + `verify:load`」。
   - CI 的 npm 列：先查 0.2.3-alpha.2 是否已发布。已发布 ⇒ `DSH_SPEC` 钉它，保持严格门；未发布 ⇒ npm 列改为「已发布版本烟测」：低于下限时脚本记 `SKIPPED-ENGINES-FLOOR` 并退出 0，**绝不记为 pass**（不得用 `DSH_VERIFY_ALLOW_SKIP` 假装通过）。新下限的装载证据来自本地 dev-tree 列 + `verify:load`（源码构建）；clean-clone 相位仍按既有纪律在本地跑。**S1 已探活（2026-11-28 npm view）：0.2.3-alpha.2 已发布 ⇒ CI 列钉 `@deepseek-ai/dsh@0.2.3-alpha.2`，走严格门分支（见 §3.2 S1 结论条目 5）。**
   - devDeps：S1 先用 0.2.2-alpha.2 的 generator/protocol；若生成器不认 lookup，升到 0.2.3-alpha.2，并评估 `packages/typert-protocol` 重 vendored（保留 NOTICE/许可证纪律）。**S1 结论：0.2.2-alpha.2 生成器已认 lookup（描述符产物实证），维持不升级、不重 vendored。**
6. **验收**：`typecheck`、全量 `vitest run`、`build`、`verify:load`、`verify:install`（含 clean-clone）、§7.4 手测。
7. **回滚**：回退到上一个 npm 版本（`dsh-gitkit@0.4.0`/`0.4.1`）并重启；不做文件级回滚。

---

## 9. 风险与缓解

| ID | 风险 | 缓解 |
|---|---|---|
| R1 | 0.2.2 generator 不认 lookup，B1 不可行 | S1 先行；失败落 B2（首参 `sessionId`，wire 面不变） |
| R2 | 56 方法 + 30 写方法 + 18 文件的签名搬家漏改 | 编译器驱动；逐引擎提交 + 该引擎测试；`verify-load` 兜底 |
| R3 | watcher 分片复杂度 | 按 sessionId 分片（简单、正确）；同仓合并留 0.5.x |
| R4 | 会话池泄漏/重复流 | refcount + dispose 断言；`connection/reset` 清池；组件清理 effect |
| R5 | 图地址变更破坏链接/快捷键 | 旧地址解析保留一版（canOpen 认两种），0.5.x 删除 |
| R6 | 归档会话写操作 | `scope-unavailable` + UI 重试；对话框关闭时不发请求 |
| R7 | autoFetch 暂停 | release note 标注；override 下保留；0.5.x 重新设计 |
| R8 | worktree/目录中途迁移（TOCTOU） | 每次请求现解析；写前 `probeRepoRoot` 以当前目录为准；`workspace-root/change` 触发分片重解析 |
| R9 | 测试基建慢（真 git 子进程） | 沿用 6 worker/60s；双仓夹具只建小仓库 |
| R10 | DSH 版本漂移 | 源码构建 + `engines` 下限；升 DSH 时重跑 S1 项与 §1 事实核对 |
| R11 | CI npm 列无法验证新下限（源码构建运行时） | npm 列改烟测且绝不记 pass；新下限证据 = dev-tree 列 + `verify:load`；README 写明 |
| R12 | stream+lookup+uplink 无生产实例 | S1 专项验证；失败落 B2 |
| R13 | `workspace-root/change` 与帧构建竞态 | 分片串行管线；scope 帧不过 R2；轮询兜底 |
| R14 | audit 条目新增字段影响快照/verify | 字段子集断言不破；`verify-load`/类型同步改；单独提交 |

---

## 10. 验收清单

- [x] S1 结论落纸（B1 确认），两个 symbol 值写回 §3.2（`dsh-gitkit/types#GitRepoScope` / `dsh-gitkit/types#GitRepoScopeId`，2026-11-28）
- [ ] 0.4.1：活跃会话歧义守卫；automation/工具不串仓；面板显示 repo；发布
      —— 前三项已实施（`2ac3a4a` + `38def0c`）；**「发布」未做**（无 `v0.4.1` 标签、未 push / 未 publish——本次交付禁止发布）
- [x] 0.5.0：scope 首参（**实测 50 个 @Remote 方法 lookup 首参 + 6 豁免 = 56**；本文「51 方法」的口径 = 51 个 scope 消费面 = 50 个 @Remote 首参 + `autoFetchOnce`（非 wire 后台面），见 `packages/host/src/index.ts` 的 `REMOTE_METHODS` 权威注释）；lookup 注册；watcher 分片 + 即时跟随；客户端会话池；`message-gen` 路由；audit sessionId（提交 `d5d0f48`…`17fe861`，仅本地）
- [ ] A1–A10 全过；§7.4 手工矩阵全过
      —— 自动化证据与逐项判定见 §10.1；§7.4 宿主侧实跑 **6/9 通过**（场景 4 / 6 / 9 未执行，见 §7.4 实跑记录），界面目视、A4 两窗口、A7 图 tab 走查、A10 会话 fork 未覆盖，A8 ≤1s 本机实测未达标，故不勾选
- [x] `typecheck`/`test`/`build`/`verify:load`/`verify:install` 通过（typecheck / test / check:locale / build 2026-12-11 复跑；`verify:load` 为 2026-12-10 实跑；`verify:install` dev-tree 两相含 clean-clone + **npm 列 `DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2` 两相** 均 2026-12-11 通过）
- [x] 文档（capability-spec/README/AGENTS/CLAUDE）同步；v2 标注作废

### 10.1 验收记录（2026-12-11 门禁复跑 + §7.4 宿主侧补跑；本机；仅本地提交，未 push / 未发布）

**门禁实跑**（dev-tree 列门禁链一次跑通；npm 列 2026-12-11 本机补跑两相通过；完整表见 `README.md` §6「0.5.0 会话级改造验收实跑」）：

| 门禁 | 结果 |
|---|---|
| `pnpm run typecheck` | exit 0（typert 生成 + 三 tsc） |
| `pnpm test` | exit 0 — 73 文件 / **1303 用例全过**（2026-12-11 复跑 279.38 s；含 A2 新断言） |
| `pnpm run build` | exit 0 — 落盘 `packages/host/lib/client.js` **929357 bytes**（脚本按字节口径打印）；单包发布面 fail-closed 通过（`dsh-gitkit@0.5.0`） |
| `pnpm run check:locale` | exit 0 — 381 键 zh 权威 / en aligned / 29 tsx 无裸串 |
| `pnpm run verify:load` | `RESULT: outcome=PASS`（dev-tree `D:\DeepSeekHarness`；stream 面真跑 ⇒ 非 `PASS-DEGRADED`；2026-12-10 实跑，本轮改动仅测试文件与 verify-install 脚本、未触及 host/client 源，未复跑） |
| `pnpm run verify:install` | `RESULT: outcome=PASS exit=0 target=dev-tree: D:\DeepSeekHarness`（2026-12-11 两相：working-copy served **929424** bytes = 落盘 929357 + 67 combo trailer，rev `fc24b87cabd3`；clean-clone served **929450** bytes，rev `f27c36f4d80d`；两相均 **served 与落盘逐字节相等** 断言通过） |
| verify:install npm 列 | `RESULT: outcome=PASS exit=0 target=npm: @deepseek-ai/dsh@0.2.3-alpha.2`（2026-12-11 本机两相；未设 `DSH_VERIFY_INSTALL_SKIP_CLONE` / `DSH_VERIFY_ALLOW_SKIP`；working-copy served 929424 / clean-clone served 929450，均逐字节断言通过，无 WARN） |
| engines 下限闸行为（`engines.dsh >=0.2.3-alpha.2`） | `0.2.1-rc.2` / `0.1.7-rc.2` ⇒ `SKIPPED-ENGINES-FLOOR`；`@latest` / 无版本 ⇒ `SKIPPED-FLOOR-UNVERIFIED`；四者均装前短路（不安装不启动）、exit 0、永不记 pass，`DSH_VERIFY_ALLOW_SKIP=1` 不改变结局 |

**A1–A10 对照**（自动化证据为实跑；未执行项不记 pass）：

| ID | 判定 | 证据 |
|---|---|---|
| A1 | 通过（自动化） | `packages/host/tests/workspace.spec.ts` 解析规则表驱动用例：`:114` override 优先（先于会话校验）、`:128` live 用 workingDirectory、`:148`/`:163` 缺席与读失败回退 header.cwd、`:184` 归档持久化 + 投影缓存、`:204`/`:224` 投影缺席/null 回退、`:243` 工具 allowParent 上溯、`:288` 委托自己的目录优先、`:318` override 失效、`:330` UI 路径拒绝、`:345` 目录消失不借机上溯、`:361`/`:371` 全失败 `git/scope-unavailable`；`:410`「纯函数无记忆：同一 deps 连续两次解析结果一致（不变量 3）」；`:425` `resolveForWire` 只抛 `RemoteError` |
| A2 | 通过（自动化） | 引擎不再持有 `WorkspaceResolver`，扫描世界只来自调用点 scope（`status.spec.ts:52`、`diff.spec.ts:54`）；双仓「写只落 A」（`mutations.spec.ts:376`、`commit.spec.ts:408`、`refs-admin.spec.ts:626`、`stash.spec.ts:287`、`merge-rebase.spec.ts:574`、`admin-repo.spec.ts:290`）与双仓「读只落 A」（`status.spec.ts:383`、`diff.spec.ts:506`、`blame.spec.ts:108`、`checkpoints.spec.ts:710`、`conflicts.spec.ts:611`）；全仓 21 份 host spec 含双仓隔离用例（19 处 `describe(…双仓…)` + `status.spec.ts:383` / `diff.spec.ts:506` 两处不套 describe 标题的 `it`；`automation.spec.ts:468` 的 A/B 用例另计于 A3）；`audit-snapshot.spec.ts` 全链 `stage`→`commit`→world 重读同一 scope。2026-12-11 补强：`mutations.spec.ts:402`（describe「0.5.0 A2 — 同一调用链 status/diff/写方法的 repoRoot 字面相等」）——同一 scope 对象链上 status→diff→stage 三次返回的 `repoRoot` 字面相等（含子目录探针），另一仓零 spawn + world 重读；原「无字面断言」缺口已闭合 |
| A3 | 通过（自动化，host 侧） | `automation.spec.ts:452`（describe「A 的 turn/end 只提交 A（G4/A3；解析失败 fail-closed）」）`:468`「A turn/end + B（不同目录）在场 ⇒ 只提交 A、B 零动作」+ `:501` 会话不在 live 表 ⇒ 跳过 + audit `git/scope-unavailable`；工具面 `agent-tools.spec.ts:697`「写只落 agent 会话自己的仓库（G4——另一仓库零动作）」。「B 面板在场」的界面走查未执行 |
| A4 | 部分通过（宿主侧并发已实跑） | watcher 单测在（`watcher.spec.ts` 双分片 + scope 帧）；2026-12-11 宿主侧实跑（§7.4 场景 7）：两个独立 cookie + 两个会话 + 两条 `followStatus` 流——A 改动只出 A 帧（1762 ms，`reason=change`）、B 静默，反向只出 B 帧（1864 ms）；**浏览器两窗口目视未执行** |
| A5 | 通过（自动化；委托口径按 D4） | `agent-tools.spec.ts:652` describe：`:653` 三写工具无 agent 上下文 ⇒ `git/scope-required` + 零 git 命令 + 审计失败出口 `sessionId=null`；`:674` 读工具同样 fail-closed 零命令；`:713` 会话不在 live 表 ⇒ `git/scope-unavailable` 透传；`verify:load` phase-3（scope-unavailable 读拒 + 写拒零审计 + 豁免 `git/ping` 仍服务）。委托会话按 D4：工具面 allowParent 上溯（`:684`），UI 面拒绝（`workspace.spec.ts:330`）——A5 原文「委托会话无自己的目录 ⇒ 域码 + 零写命令」在工具面按 D4 改判 |
| A6 | 通过 | `packages/host/tests/client/loader-composition.spec.ts:121`（描述符 lookup 首参方法集 = `GIT_SCOPE_METHODS`(50)，其余 = 豁免 6）+ `:133` 三元组 `gitRepoScope`/`gitRepoScopeId`/`gitRepoScope` 逐方法钉死；`verify:load` strict 往返（`gateway/input-invalid (field=gitRepoScopeId)`、旧客户端 `gateway/arguments-invalid`、`diffScope` 改名往返、followStatus R1 首帧 + R5 上行 `refresh`） |
| A7 | 部分通过 | `packages/host/tests/client/session-pool.spec.ts:218`（describe「每会话独立数据面（A7：同 HEAD oid 两仓互不串）」；用例 `:219` 两会话各自开流 / `:251` A 的 revision 抖动只清 A 且 R5 只打 A / `:283` 动作面闭包持 sessionId）+ `:406` 会话域地址；**界面走查（图 tab 切换后重载）未执行** |
| A8 | **未达标（本机 Windows 实测）** | `watcher.spec.ts:821-840`：`workspace-root/change` ⇒ 分片重解析 + `reason='scope'` 帧无条件通告（`:821-829`）+ 三目标重定位（`:833-840`）。2026-12-11 计时：改动 → 帧到达 `[1766, 1809, 1849, 1897]` ms（另有一次轮询兜底 642 ms），中位 ≈1.81 s，**未达 ≤1 s**；归因 = Windows `subprocess-local` 每次 spawn 起独立 runner 进程（≈0.75 s/spawn，见 `D:\DeepSeekHarness\packages\subprocess\subprocess-local\src\runner-launch.ts:111-147`），world 侧 git 仅 50–75 ms、平台 `session/state` 6–22 ms、bogus-session 解析 27 ms——平台级开销，非插件回归；本轮不修（Phase 3 / 0.5.x 性能），登记为遗留 |
| A9 | 通过（自动化） | `audit-snapshot.spec.ts:1169`（条目级 `sessionId`，字段子集断言不破 R14）+ `packages/host/tests/client/ui-model.spec.ts:350`（`repoRoot` 透传 + 会话短码 + `workspaceOverride` 钉死态）；面板目视未走查 |
| A10 | **未完成** | 已覆盖：归档/恢复（`workspace.spec.ts:184`/`:204`/`:224`）、子代理（`automation.spec.ts:341` 子代理会话不触发；`workspace.spec.ts:288` 委托自己的目录优先 / `:243` 工具上溯）、无提交仓库（`admin-repo.spec.ts:88`/`:158`、`commit.spec.ts:138`）、非仓库目录（`admin-repo.spec.ts:118`、`audit-snapshot.spec.ts:941`）、旧缓存提示映射（`packages/host/tests/client/error-map.spec.ts:154`/`:230`「刷新页面」）。2026-12-11 fork 探针：`session/fork` ⇒ `session/fork-unavailable`（`has no completed turn to fork from`）——临时 profile 无 DeepSeek 凭证、产生不了已完成 turn，**会话 fork 仍未覆盖**；旧浏览器缓存真机走查、子代理会话页面目视同样未覆盖 |

**§7.4 手工回归矩阵（2026-12-11 宿主侧实跑）：6/9 通过**——会话 A/B 交替、两仓同 oid / 都 unborn、目录不是仓库、归档 → 恢复、两连接 A/B 并发、`workspaceOverride`；**未执行**：`worktree enter/exit`（无凭证驱动 agent 工具）、子代理会话页面（临时 profile 无子代理 bundle）、旧浏览器缓存（需真实浏览器持旧 bundle）。逐场景证据见 §7.4 实跑记录表。全部为宿主 RPC 层，**面板目视未走查**；因此 §10 的「A1–A10 全过；§7.4 手工矩阵全过」保持未勾选。

**未过闸 / 未执行清单（如实登记）**：§7.4 场景 4（`worktree enter/exit`）、场景 6（子代理会话页面）、场景 9（旧浏览器缓存）未执行；§7.4 与 A4 / A7 / A9 的面板目视未走查；A4 浏览器两窗口并发未走查（宿主侧并发已实跑）；A7 图 tab 走查未执行；A8 ≤1 s 本机 Windows 实测**未达标**（≈1.81 s，根因 = 平台 runner 每 spawn ≈0.75 s，遗留至 Phase 3）；A10 会话 fork（`session/fork-unavailable`，需真实 turn）、旧浏览器缓存真机、子代理会话页面目视未覆盖；0.4.1 与 0.5.0 的发布（无 `v0.4.1` / `v0.5.0` 标签、未 push、未 publish——本次交付禁止发布）。本轮已闭合：A2 字面 `repoRoot` 相等断言、verify:install served 与落盘 bundle 逐字节比对、verify:install npm 列完整两相。

---

## 11. 术语

- **scope（`GitRepoScope`）**：一次仓库操作的会话上下文（sessionId + workspaceRoot + 来源 + 是否委托）。
- **workspaceRoot**：会话当前目录（`workingDirectory.get` / header.cwd / 归档投影）。
- **repoRoot**：`rev-parse --show-toplevel` 的结果。
- **lookup**：typert 的 host 对象解析机制；wire 只传身份（sessionId），host 收到对象。
- **scope 帧**：`reason:'scope'` 的状态帧，用于会话目录变化后强制刷新（不过 R2）。
- **fail-closed**：无法确定作用域时拒绝执行，而不是猜测。

---

## 附录 A：评审发现（v2 → v3 的驱动项）

| # | 发现 | 证据 | v3 处置 |
|---|---|---|---|
| A1 | v2 的 Phase 1 需要临时桥，Phase 2 再拆，56 方法搬两遍 | `index.ts:248` 56 方法；21 处 resolve | D1：并入 0.5.0 |
| A2 | stream 的 lookup 只在开流时解析，workingDirectory 会变 | `gateway:438-466`；`working-directory:233-238` | D3 + §3.5 |
| A3 | 子会话 header.cwd 继承父会话，且可被工具改成自己的目录 | `child-agent.ts:144`；`working-directory.spec.ts:75-87` | D4 + §3.1 |
| A4 | v2 的 `distinctObservedWorkspaces` 无驱逐 | `workspace.ts:116-126` | D5 + 0.4.1 §4 |
| A5 | lookup provider 五字段、wire `${key}Id`、参数名=key、必填 | `workspace-files:241-250`；`analyzer:1176-1195` | §3.2 |
| A6 | 旧客户端错误码是 `arguments-invalid` | `gateway:1622-1632` | §3.2/§3.7 |
| A7 | `workingDirectory.get` 恒返回字符串，`?? header.cwd` 是死代码 | `working-directory:148-157` | §3.1 |
| A8 | `checkpointDiff` 不读仓库 | `checkpoints.ts:218-231` | §3.3 豁免 |
| A9 | `message-gen` 路由是全局的 | `message-gen.ts:593,867` | §3.6 |
| A10 | verify-load 是 raw-RPC 且 override 掩盖 scope | `verify-load.mjs:544-577,1741,1889` | §7.3 |
| A11 | 运行时是源码构建，CI npm 列无法验证新下限 | 运行环境 §1.3 | §8.5 |
| A12 | 面板不显示绑定仓库 | `status.ts` 快照已含 repoRoot | D6 |

## 附录 B：证据索引（2026-11-25）

- 插件：`workspace.ts:84-87,93-97,99-152,116-126`；`index.ts:248,632,711,932-935,976-1010,1414,1434,1453,1477,1493,1515,1697,1827-1832`；`status.ts:79,82,104,155-159`；`watcher.ts:98,101,194-235,398-415`；`automation.ts:253,264,272,302,319-323`；`agent-tools.ts:100-106,147-149`；`message-gen.ts:593,611,618-624,867-871`；`checkpoints.ts:218-231,302,442`；`client/index.ts:103-151,186-205,217,258,297`；`client/addresses.ts:21`；`client/store/git-graph-store.ts:147,167-178`；`components/GitChangesTab.tsx:292`；`scripts/verify-load.mjs:544-577,1741,1889`。
- 平台：`packages/api/workspace-files/src/index.ts:81-97,216,241-250,272-296,425-428`；`packages/typert/generator/src/analyzer.ts:1176-1195,1519-1553`；`packages/api/gateway/src/index.ts:333-335,438-466,1067-1096,1622-1632`；`packages/typert/registry/src/service.ts:296-328`；`packages/typert/protocol/src/types.ts:18-21,38,412-417,782-826`；`packages/session/working-directory/src/index.ts:110-120,148-157,233-238`；`packages/core/session/src/index.ts:671-684,1116-1123`；`packages/session/session-persistence/src/index.ts:212-226`；`packages/session/session-projection-cache/src/index.ts:143-170`；`packages/subagent/subagent/src/child-agent.ts:144-152`；`packages/core/agent/src/types.ts:16-19,28-31`；`packages/core/agent/src/index.ts:273`；`packages/core/tools/src/contracts.ts:187-188`；`packages/api/remotes/src/remote-events.ts:27-59`。
- 环境：`D:\DeepSeekHarness\package.json:3`、`packages/*/package.json`（0.2.3-alpha.2）、`.git/refs/tags/dsh-v0.2.3-alpha.2`（4b399c3）；profile `package.json`（dsh-gitkit 0.4.0、worktree bundle）、`cordis.patch.yml`（无 git 配置）；插件 `packages/host/package.json`（0.4.0、engines、peer、devDeps）。
