# dsh-git-plugin

dsh（DeepSeek Harness）的 **Git 插件** —— 让 dsh 会话「看清工作区改动 + 提交 + 推送 + 看提交图」。
代码版本 **v0.5.0**（会话级作用域版：单包 `dsh-gitkit` 双面形态不变；每请求显式携带 `GitRepoScope`，读、写、状态流同源。含 v0.2.0 / v0.3.0 / v0.4.0 全部内容，原 0.4.1 Phase 0 内容已并入本版（0.4.1 未单独发版）；门禁实跑口径见 §6）。
**已发布面 = npm `dsh-gitkit@0.5.0` = tag `v0.5.0`（commit `92ec268`）**：下方标了「**〔main，未发布〕**」的条目在 `main` 上，**不在**已发布的 0.5.0 里，逐条见 `CHANGELOG.md` 的 `[Unreleased]`。
**相关文档**：`CHANGELOG.md`（发布历史与未发布项）· `CONTRIBUTING.md`（门禁命令与硬约束）· `SECURITY.md`（漏洞报告口径与代码里真实存在的安全边界）。

**v0.5.0 变更（会话级作用域；docs/dsh-gitkit-会话级改造计划-v3.md v3.0 全量落地）**：

- **逐请求作用域（不变量 1/2）**：host 不再持有任何进程级会话记忆——`WorkspaceResolver` 与原 0.4.1 Phase 0 的 `writeGuard` 守卫退役。50 个 `@Remote` 方法首参改为 typert lookup `gitRepoScope`（wire 只传 `gitRepoScopeId` = sessionId，host 侧由 `ScopeResolver` 解析为 `GitRepoScope { sessionId, workspaceRoot, source, delegated }`）；6 个不读仓库的方法豁免（`ping` / `agentToolsStatus` / `auditLog` / `automationStatus` / `checkpointList` / `checkpointDiff`）。方法总数不变（56）。
- **解析即校验、失败不回落（不变量 3）**：`workspaceOverride`（钉死；realpath 失败 ⇒ `git/session-workspace-unresolved`）→ live 会话 `workingDirectory` → `header.cwd` → 归档持久化 + 投影缓存 → 工具路径沿 `parentSession` 上溯 → 全部失败 ⇒ `git/scope-unavailable { sessionId }`。失败不缓存、绝不回落别的会话、无 `process.cwd` 兜底。
- **读、写、流同一 scope（不变量 4/5）**：`followStatus` 按会话分片（每帧重解析）；写操作作用域缺失或不可解析即零命令拒绝；`git/scope-required` 自本版起只剩 `no-session-context`（工具运行上下文无 agent 身份）一种来源。
- **作用域只来自可信来源（不变量 6）**：UI 槽位 sessionId、`ToolRunContext.agent.id`、自动化事件 sessionId——**绝不接受模型参数里的 sessionId**。
- **客户端每会话一份数据面**：会话池（状态源 + 6 store + 4 动作面）按 sessionId acquire/release，tab 地址会话域化（同 HEAD oid 的两仓天然隔离）；0.4.x 的静态图地址只读兼容一版。lookup 面四码（`gateway/arguments-invalid` / `lookup-unavailable` / `lookup-not-found` / `provider-mismatch`）统一提示「先刷新页面；如果仍然无效，请完全重启 DSH」。
- **协议握手与升级护栏**（**〔main，未发布〕**）：`ping` 返回 `protocolVersion`；client RPC 层对 lookup 面四码失败调用 `ping` 校验协议——运行中的宿主仍缓存旧 Typert 描述符时，归一化为 `client/host-outdated` 并明确提示重启 DSH（不再只给「刷新页面」的无效循环）。DSH 的 typert-loader 对已导入 manifest 做进程级缓存，因此**更新插件后必须重启 DSH 宿主，仅刷新页面不够**（见 §2 安装说明）。
- **状态面与刷新体验**（**〔main，未发布〕**）：状态源有错误且无快照时不再保持「检查中」；错误提示与加载态分离，无快照时提交/stash/冲突等写入口禁用（`hasSnapshot` 门控）。变更面板增加手动刷新按钮；窗口重新聚焦或页面恢复可见时，客户端去抖后对所有在池会话发一次 R5 manual 刷新（不改宿主轮询成本，缓解嵌套目录改动最长 60 秒才可见的问题）。
- **兼容性下限与当前线**：`engines.dsh` 由 `>=0.2.1-rc.5` 抬到 `>=0.2.3-alpha.2`（口径见 §2）；verify 脚本对低于下限的宿主列记 `SKIPPED-ENGINES-FLOOR`（不安装不启动、永不记 pass）——以上随 0.5.0 发布。peerDependencies 追加 0.3 线（旧区间保留，加法对齐）、CI/release npm 列扩为下限 `@deepseek-ai/dsh@0.2.3-alpha.2` 与当前线 `@deepseek-ai/dsh@0.3.0-rc.2` 两列并运行 `check:locale` 属 **〔main，未发布〕**。

**0.4.1 Phase 0 变更（未单独发版，已并入 v0.5.0；docs/dsh-gitkit-会话级改造计划-v3.md §4 Phase 0）**：

- **多工作区写保护（fail-closed）**：`workspaceOverride` 为空且存在多个不同目录的活跃会话时，全部写方法（30 个 @Remote 写入口）在执行**前**拒绝（`git/scope-required`，reason `ambiguous-session-workspace`，零 git 命令、审计环有据可查）；单会话/同目录多会话/override 钉死照常放行。`Config.writeGuard: 'ambiguity' | 'off'`（默认 `ambiguity`；`off` 启动 warn 一次——**过渡配置，0.5.0 随逐请求 scope 落地删除该键**；该键与守卫已在 0.5.0 收口删除，本段为 0.4.1 Phase 0 的历史记录）。
- **autoFetch 暂停（Phase 0 重点）**：`workspaceOverride` 为空时定时后台 fetch 直接跳过（debug 一次）——后台写（remote-tracking 引用面）的落点跟随「最近会话」全局解析，多工作区下可能落到别家仓库。override 钉死时照常。**0.5.0 重新设计（计划 R7）**。
- **后台写者不串仓**：automation auto-commit 追加会话目录比对（解析目录 ≠ 触发会话目录 ⇒ 跳过 + audit）；Agent 工具三个写工具（git_stage/git_unstage/git_commit）前置会话作用域守卫——无 `agent` 上下文或会话目录与服务工作区不一致 ⇒ 零命令拒绝。
- **面板显示绑定仓库（读数可能仍旧）**：header 按钮 tooltip 与变更 tab 顶栏显示绑定 `repoRoot`（截断）+ 会话短码 + `workspaceOverride`「已固定」徽标。**Phase 0 阶段的状态读数仍可能是旧值**（快照仍是全局单管线、跟随最近会话）——该阶段目标是写入被挡且用户能看见绑定值；逐会话状态/读写同源在 0.5.0 闭合。
- 两个新域错误码：`git/scope-required`（写被守卫拒绝，UI 显示「多工作区，写入已停用」+ reason）、`git/scope-unavailable`（会话作用域不可解析）。
**单包合并（2026-11-23）**：host 与 web 两半并入**同一个 npm 包 `dsh-gitkit`**，原 `dsh-gitkit-ui` 与安装薄包 `dsh-gitkit-bundle` 退役。
npm 上已发布的 0.3.0 及更早版本仍是双包形态（`dsh-gitkit` + `dsh-gitkit-ui`）——单包版自 **0.4.0** 起发布，旧 `dsh-gitkit-ui` 届时被 deprecate 并指向 `dsh-gitkit`（见 §2）。
仓库由一个发布包 + 一个 vendored 类型面包组成（pnpm workspace）：

| 落点 | npm 名 | 半 | 内容（接口权威 = `docs/capability-spec.md`） |
|---|---|---|---|
| `packages/host` | `dsh-gitkit` | node（宿主插件）+ web（client bundle）——单包双面 | **node 半**：TypertRemoteService `git` 命名空间：56 个 `@Remote` 方法（0.5.0 起其中 50 个首参为 lookup `gitRepoScope`、6 个不读仓库的豁免；v1 十六：`status`/`followStatus`/`diff`/`stage`/`unstage`/`discard`/`commit`/`push`/`pull`/`fetch`/`generateCommitMessage`/`log`/`refs`/`getCommitDetail` + `ping`/`identity`；V2 四批二十八——批次一九：`branchCreate`/`branchSwitch`/`branchDelete`/`tagCreate`/`tagDelete`/`remoteList`/`worktreeList`/`worktreeAdd`/`worktreeRemove`、批次二六：`blame`/`compareBranches`/`cherryPick`/`revert`/`reset`/`abortOperation`、批次三七：`stagePatch`/`stashPush`/`stashList`/`stashPop`/`stashDrop`/`scanStaged`/`repoDiagnostics`、批次四六：`initRepository`/`submoduleStatus`/`auditLog`/`generatePrDescription`/`createPr`/`prForBranch`；V3 五批十二——批次一四：`conflictList`/`conflictResolve`/`conflictMarkResolved`/`operationContinue`、批次二二：`branchMerge`/`rebase`、批次三一：`agentToolsStatus`、批次四四：`checkpointList`/`checkpointDiff`/`checkpointRestore`/`attributionGet`、批次五一：`automationStatus`），GitRunner 执行底座（四实例两套安全前缀）+ StatusEngine 刷新（fs watch / 兜底轮询 / 写后失效）+ 域码错误体系 40 码（spec §①②）。**web 半**（`packages/host/src/client`，经 `exports["./client"]` + `dsh.client` 交付）：header 入口 + 变更审查 tab（暂存/撤销/提交对话框 + FileDiff 视图）+ 提交图 tab（自研 lane 布局纯函数 + SVG + 虚拟滚动 + 分页），HostReadStore 轮询缓存，zh/en locale（spec §③④） |
| `packages/typert-protocol` | `@deepseek-ai/dsh-typert-protocol` | （不发布） | dsh MIT 包的未改动 vendored 副本，仅构建期/类型面使用 |

v1 范围 = `docs/feature-checklist.md:105` 分期表约 35 项（用户确认边界：看清 + 提交 + 推送 + 图）；
**多仓库口径：0.5.0 起每会话一个仓库作用域**——每请求显式携带 `GitRepoScope`（wire `gitRepoScopeId`），多会话/多仓库并存互不串（spec §1.0.8；v1 的「单 session 单仓库」口径为历史文本）；dsh 插件事件广播不可用，传输 = `followStatus` 流 + 写后失效（spec §②）。

## 1. 功能清单（v1 + V2 批次一～四 + V3 批次一～五）

**看清（变更感知）**
- 工作区快照：staged / unstaged / untracked / conflicted 四类变更 + ahead/behind + 分支/HEAD 字段（含 detached、unborn 首提交前、rename、二进制、中文路径）；
- 变更角标与 header 入口自动刷新（`.git/index`/`.git/HEAD` fs watch + 150ms 防抖 + 写后失效 + ≤60s 兜底轮询）；
- 单文件 diff：worktree / staged 双路，patch 带 per-hunk 高亮与超大文件预算（`git/no-repository`、`git/diff-oversized` 等域错误可读提示）。

**暂存与撤销**
- stage / unstage（含 unborn 仓库回退 `rm --cached`）、discard（tracked/untracked 混合，unmerged 路径拒绝为 `git/git-error`）；写后 world 状态即时失效重算。

**提交**
- 提交对话框：消息编辑、amend（改 oid 保 tree）、空 staged 守卫（`git/nothing-staged`）、pre-commit hook 失败 stderr 进 details、`skipHooks` 绕过、identity 缺失 → `git/identity-missing`；
- **AI 生成提交信息**（`git/generateCommitMessage`，走 dsh LLM 路由；Conventional Commits 预检）；
- 提交并推送一步完成（失败分类见下）。

**推送与同步**
- push（含首次 `--set-upstream`）、pull、fetch（prune）；diverged 预检（`git/diverged` 带 ahead/behind）、非 ff pull 守卫（`git/pull-diverged`）、pre-receive 拒绝（`git/push-rejected`）、凭证失败分类（`git/auth-failed`，stderr 先脱敏）。
- force push：推送对话框勾选 force → `GitConfirmDialog` danger 勾选二次确认 → host `acknowledged` 守卫（置于最前、零命令执行）。**force 会覆盖远端**——force 态跳过 diverged 预检（语义即覆盖远端），误用面由「UI danger 确认 + host acknowledged」双闸承担（方案 §3.10 注记）；
- 多 remote 时由推送对话框选 remote（数据面 `remoteList`；单 remote 保持一步直推不回归）；
- 定时 fetch：`autoFetchIntervalMs`（默认 300_000 = 5 分钟，`0` = 关）到点后台 fetch，失败仅记日志不投 UI，成功走写后失效刷新 ahead/behind；
- header 菜单 push/pull/fetch 动作转真（v1 的 `sync` 占位行移除）。

**提交图**
- 提交图 tab：自研 lane 布局（时间序 topo + 活跃泳道，教材 = pvigier 博客，自研实现）、SVG 渲染、行虚拟化、分页加载（limit+1/hasMore）、提交详情（meta + numstat + 单文件 patch）、分支/标签装饰（annotated tag peeled 命中）。

**分支 · 标签 · worktree（V2 批次一）**
- 分支：新建（可勾选建后切换；存在即拒 `git/branch-exists`）、切换（header 菜单 branches 子菜单——当前分支打勾、detached 显短 oid、点击切换）、删除（未合并被 git 拒绝映射 `git/branch-not-merged`；`-D` 强删需 danger 确认双闸）；
- 标签：创建（header 菜单 / 图 tab 提交行「在此打标签」；message 非空 = annotated，`-f` 覆盖需 danger 确认；非 force 重名预检 `git/tag-exists`）、删除（图 tab tag chip 菜单）；
- worktree：列表（porcelain 解析；locked 显布尔位、unborn HEAD oid 归 null）、新增（检出已有分支或新建分支）、移除（脏 worktree 需 force + danger 确认双闸）；
- 变更纪律：命令一律带 `--` 分隔符（选项注入防线）、变更前 `rev-parse --verify` 存在性预检并域码化（`git/branch-not-found` / `git/tag-not-found` / `git/worktree-failed` 可读提示）、变更后写后失效即时刷新。

**历史面（V2 批次二）**
- blame 逐行（diff 区 blame 模式；大文件走 `-L` 区间分片加载，`git/blame-oversized` 可读提示）；
- 历史搜索（提交图内按 message `--grep -F` / 作者 `--author` / 文件 pathspec 过滤）与单文件历史（`log --follow <path>`，当版 diff 走 `getCommitDetail({oid, path})`）；
- 分支对比（`compareBranches`：ahead/behind 计数 + 双列提交清单 + merge-base）；
- cherry-pick / revert / reset（软/混合/硬）：冲突结构化报错（`git/merge-conflict`，conflicted 清单 + abortable），操作中叠操作拒绝（`git/operation-in-progress`），`abortOperation` 回滚中间态；reset 硬档与 stash 删除类动作 danger 确认双闸；
- 图首页合成「未提交改动（WIP）」节点（纯 client：status 快照 + 图首页数据合成）。

**提交链路与护栏（V2 批次三）**
- hunk 级 / 行级 stage 与 unstage（D7=B 两态）：diff 区 hunk 头勾选框 + 行级勾选 → client 纯函数从 `parsePatch` 产物裁剪组装选中 patch → `git apply --cached --recount`（staged 侧反向 `-R` 还原；二进制/模式变更 hunk 拒绝为 `git/stage-patch-failed`）；
- stash 面板：push（**默认含 untracked**，可关；D4=B）/ list / pop（冲突 ⇒ `git/merge-conflict` op 'stash-pop' 且 stash 不丢）/ drop（danger 确认双闸；`git/stash-not-found` 序号预检）；
- 提交护栏（提交前自动 `scanStaged`，违规列表 + 按类豁免）：secret 类**硬阻断不可豁免**（`git/commit-blocked` overridable:false——密钥格式/PEM 头/.env 键值，命中展示文本掩码脱敏不落明文）；.env 文件 / 大文件 / 构建产物 / CRLF 混行类可勾选豁免；
- 提交对话框扩展：作者署名 trailer 编辑区（Co-authored-by / Generated-by 等，非法行即时警示 `malformed-trailer`）、hook 输出折叠区（`git commit` 进程整体 stdout/stderr 尾保留显示）、CRLF 提示条（`repoDiagnostics`：autocrlf 生效值 + 混行文件清单，可折叠不阻断）。

**体验集成与收尾（V2 批次四）**
- 非 git 目录引导（清单 8）：变更/提交图 tab 空态引导卡片 + header 菜单「初始化 Git 仓库…」（恰 `git/no-repository` 可见）；`initRepository` 前置非仓库复核（失败 ⇒ `git/init-failed` 带 path/reason 可读提示，零命令），成功后状态流重探（workspace 从未解析 → 就绪）；
- 创建 PR（清单 46/69/70）：创建 PR 对话框——AI 生成描述按钮（`generatePrDescription`，prompt 附带**合并策略约定段**：只读检测 PR 模板 / CONTRIBUTING / `git config` merge·pull 相关项，缺失即省略）+ 标题/描述编辑 + base 分支选择（refs 数据：本地 + 远端分支，当前分支排除）+ draft 勾选 + **创建 danger 勾选确认**（对外可见动作的二次确认）+ 成功展示 PR URL（锚点打开）；载体 = gh CLI，未安装/未登录 ⇒ `git/pr-tool-missing` 可读降级文案；推送成功态引导「创建 PR…」；**分支关联展示**（清单 69）：分支选择器行 `↗ PR #N` 徽标与推送对话框「关联 PR」锚点展示 `prForBranch` 查询结果，无关联/查询失败静默不占位；
- 命令面板与全局快捷键（清单 51，客户端半）：'/' 菜单贡献「打开变更面板」「提交图」（纯 UI 动作）+ 全局快捷键 `Ctrl/Cmd+Shift+E`（变更面板）/ `Ctrl/Cmd+Shift+G`（提交图），可在 dsh 设置 → 快捷键改键，命令自动进快捷键参考页可搜索（机制 = dsh `commandUi`/`shortcuts` 注入服务，spike 结论见 `docs/v2-implementation-plan.md` §6.6）；
- 子模块展示（清单 61）：变更卡片 submodule 徽标 →「子模块详情」面板（`submoduleStatus` **只列不递归**：path / 当前 oid vs 记录 oid 差异高亮 / state 徽标 clean·dirty·uninitialized·mismatch）；
- 写操作审计日志（清单 66）：写方法**双出口**入环（成功 `ok:true`、失败 `ok:false`+域码），summary 只含 op 参数摘要白名单（不落提交正文 / 文件内容 / 密钥）；`auditLog` RPC 查询（newest-first + limit/since 过滤；按方案无专属 UI）。

**冲突解决（V3 批次一）**
- 冲突条（status.conflicted 非空常驻入口 + 中间态 op 徽标「正在 cherry-pick」等）展开冲突面板：文件列表（七码/类型徽标）→ 选中文件「保留我方 / 采用对方」按钮（由 wire 的 oursExists/theirsExists 驱动禁用——不可向禁用）+「我已手动编辑，标记已解决」（删除侧自动走 `git rm`）+ DD 双删显式确认单钮；
- `conflictList`（fresh porcelain v2 扫描不走 1.5s 缓存）/ `conflictResolve`（七码×两向命令矩阵逐格实测；多文件中途失败已成功项不回滚、清单随 `git/git-error` details.resolved 如实分列）/ `conflictMarkResolved` / `operationContinue`（GIT_EDITOR=true 防挂起；下一冲突 done:false 驱动客户端循环）/ `abortOperation` 扩面（merge/rebase 目录探测）；
- continue 循环：done:false → 面板刷新 → 下一冲突 → done:true（冲突是返回值不是错误）。

**merge / rebase（V3 批次二）**
- header 菜单「合并到当前分支…」（branch picker + ff 三态 ff-only/auto/no-ff + no-ff 消息编辑 + danger 确认）与「变基到…」（upstream/onto picker + danger 确认）；
- 守卫链：acknowledged + baseRevision 乐观并发 + 目标修订剥 `^{commit}` 预检（annotated tag 不误报 ff）+ 中间态探测 + **从严档**（工作区四组全空才执行——比 git 原生更严，见 §5）；冲突 ⇒ `git/merge-conflict`（conflicted `-z` 口径原样路径）→ 批次一冲突面板/继续循环承接。

**Agent 工具面（V3 批次三）**
- `agentTools: off | readonly | readwrite`（默认 off）向模型注册 11 个 `git_*` 工具（readonly 8 + readwrite 增 stage/unstage/commit；merge/rebase/cherry-pick/reset 等高危写不进白名单）；`agentToolsStatus()` 观测锚（mode/registered/toolsFaceAvailable）；
- 工具 execute 直调引擎层，失败以 `{ok:false,error,message}` 工具结果文本返回不抛宿主异常；写工具挂 audit 双出口；`git_commit` 内嵌 scanStaged secret 硬阻断前检；
- 可选 `agentToolBlockShellGit` guard（shell+git 参数 deny 引导——引导性防线非安全边界，见 §5）；dsh-tools 未挂载 ⇒ 静默降级不注册。

**检查点 · 归因 · 会话改动时间线（V3 批次四）**
- 变更 tab「会话改动时间线」折叠区：turn 分组（相对时间 + turn/end reason 徽标 + 文件计数）→ 展开文件行（±计数）→ 点击看 diff（`checkpointDiff` → 既有 FileDiff 只读渲染）→「恢复此回合」（danger 勾选闸 + baseRevision 乐观并发；逐文件反向应用部分成功如实分列）；
- 文件卡片归因徽标四态（agent/user/mixed/unknown，tooltip 诚实口径）+ 按归因筛选变更列表；
- 多会话并发：diff/restore 带可选 sessionId 判别半（seq 是会话内序号——碰撞裸 seq 仍歧义硬拒）；summary 500 文件封顶的 restore-all fail-closed（见 §5）。

**自动化（V3 批次五）**
- auto-commit（`turn/end` completed）：fresh status 脏区 + 无中间态 + **无裸冲突**（stash pop 式 UU 硬拒——冲突走解决面板，§5）⇒ `git add -A` → secret 硬阻断前检（命中 ⇒ `git reset` 全撤销 staged + audit，不可豁免）→ commit 引擎落提交（`Auto-committed-by: dsh-git-plugin` trailer；消息 = 模板插值或 ai 路由回落模板）；
- auto-branch（`turn/start`）：受保护分支 + clean ⇒ `branchCreate(prefix+会话短 id)` 建切（refs-admin 复用，命名冲突 `-2` 序号递增；per-session 判重；非 clean/非受保护 ⇒ 跳过）；
- 全程静默性：失败不投 UI（无事件通道），audit + `automationStatus` 双路可查（lastActions 环 20 条）。

## 2. 安装（用户形态）

前提：dsh ≥ 0.2.3-alpha.2（兼容性口径见下方专段）、git 在 PATH（本发布在 git 2.55.0.windows.2 实测）。
**全新 clone 先构建再安装**：`lib/` 产物不入库，clone 后先在仓库根执行
`pnpm install --frozen-lockfile && pnpm run build`（`--frozen-lockfile` 与 ci.yml/发布门禁同口径），再跑下方安装命令。

**兼容性口径（0.5.0 抬升下限；engines/peer 字面值见根与 `packages/host` 两份 manifest）**：

- **声明下限 `>=0.2.3-alpha.2`（0.5.0 抬升）**：0.5.0 的 wire 面新增 typert **lookup 参数面**（`gitRepoScope` 参数 / `gitRepoScopeId` wire 值 + hostTypeSymbol / wireTypeSymbol 契约），该面只在 0.2.3-alpha.2 线上做过**源码级逐符号核对**（`D:\DeepSeekHarness` HEAD `4b399c3` = tag `dsh-v0.2.3-alpha.2`）与 **S1 spike 实测**（lookup 解析、strict 描述符装载、域错误透传——2026-11-28 一次性 spike 脚本输出 `S1 lookup OK: resolver RemoteError passes through as git/scope-unavailable (details.sessionId kept)`；该 spike 不在库内，本仓脚本无法复现此行）。真机装载门禁（`verify:load` / `verify:install` dev-tree 列）结果以 §6 回填为准——未回填前不宣称「实测支持」。
- **0.2.1-rc.5 与 0.2.2 线低于新下限**：engines-first 宿主按 `engines.dsh` 单独裁决 ⇒ 拒载；出路 = 升级 dsh ≥ 0.2.3-alpha.2（npm 上 0.4.0 及更早的插件版本仍可在旧宿主上使用，版本并存不冲突）。下限抬升是声明修正而非回归：0.5.0 的 lookup 面在旧宿主上无法工作。0.2.2 线（alpha.2/alpha.3/rc.1）在 0.4.x 时期做过逐符号快查（2026-11-07，两版 pass）并登记过未验证缺口——自 0.5.0 起该线低于下限不再放行，缺口登记随之失效。
- **npm 上 0.2.3-alpha.2 与 0.3.0-rc.2 均已发布** ⇒ CI 与 release 工作流的 npm 列同时跑 `DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2`（声明下限）与 `@deepseek-ai/dsh@0.3.0-rc.2`（当前运行线），两行都保持严格门。
- **两代宿主校验语义（不变）**：0.2.1 线起（rc.2 世代）宿主为 engines-first——manifest 声明 `engines.dsh` 时由它单独裁决（`includePrerelease:true`），peerDependencies 不参与；0.2.0 及更早为 peer-only——忽略 engines、按 peerDependencies 裁决，旧宿主上 **host 半拒载、UI 半照常载入**，识别特征 = 「Git 入口在、状态永远『检查中』、所有 git/* RPC 失败」。出路：升级 dsh ≥ 0.2.3-alpha.2，或 `dsh plugin allow-version` + `--accept-risk` 豁免（风险自担：豁免只救 host 半装载，运行期行为未验证）。
- **peer 加法对齐**：peerDependencies 追加 0.2.3 与 0.3 线（dsh-llm / dsh-timeout / dsh-typert-protocol：`^0.2.1-rc.5 || ^0.2.2-alpha.2 || ^0.2.3-alpha.2 || ^0.3.0-rc.2`；cordis：追加 `~4.2.0-alpha.1`），旧区间保留——engines 才是 engines-first 宿主的真实闸门，peer 只服务 peer-only 世代的安装期裁决，收窄区间没有 gate 覆盖。
- **verify 下限闸（0.5.0 新增）**：低于声明下限的 `DSH_SPEC` 列**不安装不启动**，RESULT 记 `SKIPPED-ENGINES-FLOOR`、退出码 0、**永不记 pass**；`DSH_VERIFY_ALLOW_SKIP` 不适用（它是 npm 不可达的 skip 纪律，不是下限豁免）。同闸 fail-closed 分支：`DSH_SPEC` **未钉精确版本**（dist-tag / 区间 / 无版本，装前无法判定下限）时同样不安装不启动，记 `SKIPPED-FLOOR-UNVERIFIED`（exit 0、永不记 pass）——否则 `latest` 解析到下限之下会被静默安装并启动。
- **devDeps 维持 0.2.2-alpha.2**（S1 结论）：0.2.2-alpha.2 的生成器已认 lookup（描述符产物实证），无需升级、无需重 vendored `packages/typert-protocol`。
- **engines 不被 0.1.x 强制（上游缺口，如实登记）**：0.1.x 宿主不读 `engines.dsh`（已实证），声明收紧对它们没有运行时强制力——低于下限的旧宿主可能静默装上插件、在装载期才拒载，只能靠本段口径自律。

```bash
# 仓库根目录执行；<repo> = 本仓库 dsh-git-plugin/ 的绝对路径
dsh plugin --profile <你的profile> add file:<repo>/packages/host
```

一条命令完成安装：`dsh-gitkit` 自带 `dsh.bundle`，reconcile 自动把服务补丁追加进 `dsh.profile.bundles`；
web 半随同一个包进入 profile（宿主 profile 用 `nodeLinker: hoisted` 平铺安装）。**完全重启 dsh 宿主进程**即生效，
无需重建 web 前端。

> **更新插件后必须重启 DSH 宿主（仅刷新页面不够）**：DSH 的 typert-loader 对已导入的 Typert manifest 做进程级缓存，
> 页面刷新只会换浏览器端 bundle，不会更新宿主仍持有的旧描述符。0.4.0 → 0.5.0 把 50 个方法的 wire 首参改成
> `gitRepoScopeId`；不重启宿主时新 client 会收到 `gateway/arguments-invalid: unexpected "gitRepoScopeId"`。
> 完全退出并重新启动 `dsh web` 后再打开页面即可。0.5.0 迭代起，RPC 层会用 `ping.protocolVersion` 识别这种失配并显示
> `client/host-outdated`（明确要求重启 DSH）；`refresh.hint` 也同时覆盖「先刷新、仍无效则重启」。

> **从旧双包形态迁移**（profile 里装过 `dsh-gitkit-bundle` 与 `dsh-gitkit-ui`，即 0.3.0 及更早）：
> 先卸载旧入口再装新包——`dsh plugin --profile <你的profile> remove dsh-gitkit-bundle`，然后执行上面的安装命令，
> 并用下方自检确认只剩一行 `dsh-plugin-git`、不再有 `dsh-plugin-client-ui-git`。

> **⚠️ file: 安装会把源目录绝对路径钉进 profile**：`file:<绝对路径>/packages/host` 会被**原样**写进 profile 的
> `package.json` 与 `pnpm-lock.yaml`（dsh 只对 `./`、`../` 开头的相对 spec 做锚定），而 pnpm 在该 profile 内的
> 任何包操作（add/remove/install）都会整份重新解析这些依赖——**源目录一旦移动/重命名/删除，整个 profile 的
> 包操作都会失败（含卸载本插件本身）**。出路：① 移动/删除源目录前先
> `dsh plugin --profile <你的profile> remove dsh-gitkit`；② 目录已丢失的手动救援——编辑 profile 的
> `package.json` 删掉 `dsh-gitkit` 条目、删除 profile 的 `pnpm-lock.yaml`、在 profile 目录内
> `pnpm install`（或直接重开一个干净 profile）；③ 不想被绑定到源目录的用户走下方 npm 形态
> （registry 依赖只钉版本号、不钉路径）。

安装自检（可选，与发布门禁 verify:install 同口径）：

```bash
dsh --profile <你的profile> --dump-config | tail -5
# 期待看到一行——判据是全文出现以下行，不要求层标签在场
# （部分宿主版本的 dump-config 输出不带 `# == dsh-gitkit` 层标签前缀）：
#   - id: dsh-plugin-git
#     name: 'dsh-gitkit'
```

之后打开 dsh web：会话 header 出现 Git 入口（角标 + 变更审查 tab + 提交图 tab）。
默认工作区 = 当前 session 的 cwd；可在 profile 层补丁用 `workspaceOverride` 钉死（见 §3）。

### npm 包（dsh-gitkit）

**一个包**发布到 npm（tag 驱动：推 `v*` 标签 → GitHub Actions 门禁（typecheck/test/build + verify
安装矩阵 npm 列）→ 自动 `pnpm publish`，见 `.github/workflows/release.yml`）。dist-tag 按版本形态选：
预发布版本（如 `0.4.0-rc.0`）发到 `next`，正式版发到 `latest`——单包版的 `0.4.0` 才接管 `latest`，
此前的 `latest = 0.3.0` 仍是双包形态。**发布锚定**：tag
`v<version>`、根与 `packages/host` 两份 manifest 的 `version`、根 description 与本 README 的版本号在
push CI 构建门禁中断言同值；
`workflow_dispatch` 手动补发通道自带 fail-closed 锚定步——两份清单版本必须相等、tag `v<version>`
必须存在且解析到本次 checkout 的 commit，否则拒发（Publish 不执行）。历史注记（如实）：npm 上的 0.1.1
是锚定恢复前的唯一例外——它自 main HEAD 提交 266d1cf 经手动通道发布，与 tag `v0.1.1` 内容不一致
（tag 版 host `files` 缺 `lib/*.d.ts`、当时的 client 包 devDependencies 为本机绝对路径）；0.1.2 起
恢复『已发布 == 已打 tag』。**NPM_TOKEN 口径（v0.3.0 三轮实证，2026-11-18）**：secret 必须是
**可直发、免 OTP、非 staging-only** 的 token（Classic `Automation` 类型或等价 granular）——
失效/过期 token 的 publish PUT 被 npm 伪装成 `404 Not Found`（v0.2.0 时期有效的 token 八天后
即此形态）；staging-only token 报 `403 E_STAGE_REQUIRED`；带 2FA 强制的 token 报
`ERR_PNPM_OTP_NON_INTERACTIVE`。发布后侦探步（tarball 逐字节比对）对 client bundle 内置
CSS 源路径有归一豁免（`scripts/verify-release-tarball.mjs` 头注）；
本地补跑侦探前必须先 `pnpm run build`（包无 prepack——陈旧 lib 会产出假阳性）。

**旧包 `dsh-gitkit-ui` 的处置**：已发布的 0.0.0-stage / 0.1.1 / 0.2.0 / 0.3.0 **不下架、不删除**（npm 不允许
重发同版本，删除会破坏既有 profile 的可重装性）；**正式版 0.4.0 验证通过后才弃用**——候选版期间 npm `latest`
仍是依赖旧 UI 包的双包 0.3.0，提前弃用会对按 `latest` 安装的用户误报。届时执行：

```bash
npm deprecate "dsh-gitkit-ui@*" "已并入 dsh-gitkit。自 dsh-gitkit@0.4.0 起只需安装 dsh-gitkit；升级前请先从 profile 移除 dsh-gitkit-ui。历史版本仍可用于旧双包安装，但不再更新。"
```

npm 安装形态（适合不想被 file: 路径绑定的用户；registry 依赖只钉版本号）：

```bash
dsh plugin --profile <你的profile> add dsh-gitkit   # 0.4.0 起为单包；预发布期需显式 dsh-gitkit@next
```

包自带 `dsh.bundle`，补丁行由 reconcile 自动挂载，**不再需要手工追加 insert 行**。
已装过旧双包的 profile 请先按上方「从旧双包形态迁移」清理。

## 3. 配置（可选）

host 服务的 Config（schemastery；profile 层补丁示例）：

```yaml
- id: dsh-plugin-git
  config:
    workspaceOverride: 'D:/path/to/repo'   # 不依赖 session cwd，直接钉死工作区
    # fastTimeoutMs / commitTimeoutMs / networkTimeoutMs   # 三档超时（spec §1.0.2）
    # pollIntervalMs: 60000                # 兜底轮询间隔（嵌套目录变更靠它，见 §5）
    # autoFetchIntervalMs: 300000          # 定时 fetch 间隔（0=关，默认 5 分钟，见 §1 推送与同步）
    # guardLargeFileBytes: 1048576         # 提交护栏：staged 单文件尺寸阈值（字节，默认 1 MiB；见 §1 提交链路与护栏）
    # guardBuildPatterns:                  # 提交护栏：构建产物目录表（默认 node_modules/dist/build/out/coverage/.next/.nuxt/.turbo/vendor/target，整表覆盖）
    #   - dist/
    # guardSecretPatterns:                 # 提交护栏：追加的自定义密钥特征（固定串非正则，叠在内置表上；secret 类命中硬阻断不可豁免）
    # llmProvider / llmModel               # AI 提交信息的 LLM 路由（缺省 ⇒ git/llm-route-unresolved）
    # agentTools: off | readonly | readwrite   # Agent 工具面档位（默认 off——工具白名单见 §5「Agent 工具面」）
    # agentToolBlockShellGit: false        # true = 注册 shell+git 引导 guard（引导性防线非安全边界，见 §5）
    # autoCommitMode: off | turn-end       # 回合结束自动提交（默认 off；secret 命中撤销 staged 并跳过——见 §5）
    # autoCommitMessage: ai | template      # 自动提交消息（默认 template；ai 未配置/失败回落模板——每回合一 LLM 调用，见 §5）
    # autoCommitTemplate: '...'            # 模板正文（{turn} 插值；缺省 'chore: auto-commit session changes (turn {turn})'）
    # autoBranchMode: off | session-start  # 回合开始自动建任务分支（默认 off；前缀/受保护表见下两行）
    # autoBranchPrefix: 'dsh/task-'        # 任务分支名前缀（+ 会话短 id；命名冲突序号递增）
    # autoBranchProtected:                 # 受保护分支清单（命中才建任务分支；整表覆盖——缺省 main 与 master）
    #   - main
    #   - master
    # checkpointMaxTurns: 50               # 会话检查点环容量（[39] 时间线/恢复的数据面）
```

## 4. 开发调试

工具链（本机实测）：Node v22.21.0（dsh 树自身要求 ≥24.9.0，但宿主启动与插件装载在 node 22
实测可用）、pnpm 11.8.0、git 2.55.0.windows.2。dsh 源码树默认取 `D:\DeepSeekHarness`
（可用环境变量 `DSH_TREE` 改指向），**只读参照**——本仓库从不写入该树。

```bash
# 在仓库根（dsh-git-plugin 的上一级）执行：
pnpm --dir dsh-git-plugin install         # workspace 安装
pnpm --dir dsh-git-plugin run typecheck   # host tsdown 构建（含 typert 生成产物）+ 根聚合 / host 面 / client 面 tsc
pnpm --dir dsh-git-plugin run build       # host typert/remote 产物 + client bundle + 单包发布面一致性检查
pnpm --dir dsh-git-plugin test            # vitest run（78 文件 = 33 host + 43 client（tests/client）+ 2 root；1397 用例，0.5.0 实测——解析器快照、真仓库集成、合规守卫）
pnpm --dir dsh-git-plugin run verify:load   # 全断言联调：构建 → 单包直装 → web 启动 → RPC 往返（status/commit 链路、strict 注册判别）
pnpm --dir dsh-git-plugin run verify:install  # 发布门禁（两相）：working-copy 相——全新 DSH_HOME/profile → 单条 packages/host 安装 → dump-config 单行 insert → web → status() ready → HTML 含单包 client 条目；clean-clone 相——git clone 本仓库（取已提交 HEAD）→ pnpm install --frozen-lockfile + build → 同一断言链
```

verify 矩阵列（`verify:install` / `verify:load` 同构消费，列解析见 `scripts/verify-target.mjs` 头注）：

```bash
node scripts/verify-install.mjs                                    # 缺省 = dev-tree 列（被测 CLI = DSH_TREE 源码入口，断言面全严格）
DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2 node scripts/verify-install.mjs   # npm 列（npm view 探活 + 临时 prefix 安装后裸启动）
DSH_BIN=<dsh包根>/lib/bin.js node scripts/verify-install.mjs       # 现成可执行列（与 DSH_SPEC 同设 → exit 1）
```

- 退出码纪律：0=pass / 1=fail / 2=skip（npm 列 npm-cli.js 缺失或 view|install 失败且未设
  `DSH_VERIFY_ALLOW_SKIP=1`；设 ALLOW 时 exit 0 但 RESULT 行 outcome=SKIPPED-ALLOWED——skip 永不记 pass）。
- **`verify:load` 的流面降级（0.5.0）**：`followStatus` 流/上行相依赖运行时全局 WebSocket 的 `headers`
  选项（Node ≥24 实测支持）；能力探针判定不支持时该相**未跑**，整体记 `outcome=PASS-DEGRADED`、
  RESULT 行带 `stream=NOT-RUN`、默认 exit 1（仅 `DSH_VERIFY_ALLOW_SKIP=1` 时 exit 0）——**永不记 PASS**。
- **engines 下限闸（0.5.0）**：`DSH_SPEC` 钉的版本**低于**本包 `engines.dsh` 下限（`>=0.2.3-alpha.2`）时，该列
  **不安装不启动**，RESULT 行 outcome=`SKIPPED-ENGINES-FLOOR`、exit 0——**永不记 pass**，且
  `DSH_VERIFY_ALLOW_SKIP` 不适用（那是 npm 不可达的 skip 纪律，不是下限豁免）。`DSH_SPEC` 未钉精确版本
  （dist-tag / 区间 / 无版本）时装前无法判定下限 ⇒ 同闸 fail-closed 拒绝，outcome=`SKIPPED-FLOOR-UNVERIFIED`、
  exit 0、永不记 pass。现成可执行列（`DSH_BIN`）同闸适用（宿主版本取 `<pkgRoot>/package.json` 的 `version`）；
  **dev-tree 列不设下限闸**（残余缺口，如实登记：被测对象就是本机参照源码树，指向旧树时该列结果不可作为
  「下限之上可装载」的证据）；下限本身不可解析（manifest 无 `>=` 形态）时 npm/bin 列 **fail-closed 抛错**
  （exit 1）——闸门不可静默停用。两条既有观测列
  （NEGATIVE_SPECS：`0.1.7-rc.2`、`0.2.1-rc.2`）均低于新下限 ⇒ 由本闸接管；观测列分支（KNOWN-UNSUPPORTED /
  PASS-UNEXPECTED 双结局合法、纯记录式）保留给 **≥ 下限**的已知不支持形态。
- **Windows shell 语法**：`VAR=… node …` 前缀式只在 Git Bash / POSIX shell 生效。PowerShell 用
  `$env:DSH_SPEC='@deepseek-ai/dsh@0.2.3-alpha.2'; node scripts/verify-install.mjs`（跑完
  `Remove-Item Env:DSH_SPEC` 清除，残留会让后续命令意外落入 npm 列）；cmd 用
  `set "DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2" && node scripts\verify-install.mjs`。

- `verify:load`：开发者回归（覆盖深，跑得慢，装单包）；
- `verify:install`：发布冒烟（用户安装形态，装一个包；**两相各一轮**——working-copy 相 + clean-clone 相，
  clone 相取已提交 HEAD、在 clone 内 `pnpm install --frozen-lockfile` + build 后走同一断言链；
  断言清单见脚本头注）。
- 两者都会创建临时 `DSH_HOME` 与夹具仓库并在结束时 taskkill 宿主进程树、删除临时目录。
- 测试范式：真实临时 git 仓库 + world 重读断言（照 dsh `workspace-changes/tests/support.ts`）。

仓库结构速览：`packages/host`（node 半 src + tests + locale + 生成的 `lib/typert.*`；web 半 `src/client` + `tests/client` + `lib/client.js` 闭包工厂 bundle + `lib/client/*.d.ts`——单包双面）、
`packages/typert-protocol`（dsh MIT npm 包未改动副本，仅构建期/类型面）、根级 `tests/`（骨架 + licenses 合规守卫）、
`NOTICE.md` / `PORTING.md`（署名与移植登记 A/B/C 级）、`THIRD_PARTY_NOTICES.md`（全文许可）。

## 5. 已知限制（v1 + V2 如实登记）

- **嵌套目录变更的角标刷新最迟 60 秒**：宿主 `ctx.fs.watch` 对仓库根是 depth:0（硬限制，
  spec §2.2）——子目录内文件的改动不产生 fs 事件，后台自动刷新回落到兜底轮询
  （`pollIntervalMs`，默认 60_000，`packages/host/src/watcher.ts:59`）。顶层文件与
  `.git/index`/`.git/HEAD` 变更仍是准实时（150ms 防抖）。写操作（stage/commit 等）走写后失效，不受此限。
  0.5.0 迭代新增两条即时刷新途径：变更面板底部「刷新」按钮（R5 manual），以及窗口重新聚焦 / 页面恢复可见时
  去抖后对在池会话统一发 R5 manual 刷新——后台自动刷新仍受 depth:0 限制，不改宿主轮询成本。
- **GCM（Git Credential Manager）提示**：网络命令带 `GIT_TERMINAL_PROMPT=0`
  （`packages/host/src/git-runner.ts:48`）——不会在终端挂起等输入。桌面环境首次
  push/pull/fetch 私有远端时，Git Credential Manager 可能弹出认证窗口，**在弹窗里完成认证即可**；
  无 GCM 的环境直接得到 `git/auth-failed` 域错误（stderr 已脱敏，`packages/host/src/error-codes.ts:86`）。
  PR 功能（创建 PR / 分支关联查询）依赖 **GitHub CLI（gh）**：未安装或未完成
  `gh auth login` 时返回 `git/pr-tool-missing` 可读降级文案；gh 触发的认证提示面
  与 GCM 同类——按提示完成认证即可。
- **AI 提交信息需配置 LLM 路由**：未配置 `llmProvider`/`llmModel`（且会话无模型捕获）时，
  `git/generateCommitMessage` 返回 `git/llm-route-unresolved`——端点已服务，属确定性域错误。
  AI 生成 PR 描述（`generatePrDescription`，批次四）走同一路由，限制相同。
- **事件传输 = `followStatus` 流 + 写后失效**：dsh 对出树插件无事件广播（spec §②），状态经 typert stream 推送
  （`.git/index` / `.git/HEAD` / 仓库根 depth 0 的 fs watch + 150ms 防抖 + ≤60s 兜底轮询）——嵌套目录下的改动
  只能由兜底轮询捕获。
- **多 session 单仓库口径与写保护**：0.5.0 起读写同源——每个请求显式携带会话作用域（wire `gitRepoScopeId` → ScopeResolver 解析），状态面按会话分片、面板跟随在屏会话；写作用域缺失或不可解析时 fail-closed 拒绝（工具无 agent 上下文 ⇒ `git/scope-required` no-session-context；会话/目录不可解析 ⇒ `git/scope-unavailable`）。原 0.4.1 Phase 0 的进程级写守卫（`writeGuard`）已删除——逐请求 scope 下无歧义可守，保留会误拒多会话写。`autoFetch` 仍在 override 空时暂停（按活跃会话重设计归 Phase 3）。子模块仓库不展开。
- **命令面板/全局快捷键**（清单 51）：**已交付客户端半**——'/' 菜单贡献「打开变更面板」「提交图」
  （纯 UI 动作，`ctx.commandUi.register`）+ 全局快捷键 `Ctrl/Cmd+Shift+E` / `Ctrl/Cmd+Shift+G`
  （`ctx.shortcuts.register`；可在 dsh 设置 → 快捷键改键，命令自动进快捷键参考页）。仍存的限制：
  提交/推送/拉取/获取/切换分支/stash 等**写动作未进 '/' 命令面板**（宿主命令注册面未落地，
  入口仍为 header 菜单与各 tab）；dsh 无 VS Code 式「全局命令面板」产品面，最接近的可搜索面是
  快捷键参考页（只查/改键，不执行）；桌面原生菜单为固定模板，不挂第三方命令。
- **push 真实凭证/网络失败未自动化**：sync 测试用本地 bare 远端 + stderr 分类器夹具覆盖
  （无凭证管理器，可离线确定）；真实网络路径靠 verify:load 的人工走查。
- **冲突面板的部分失败仅以错误条呈现**：面板逐文件提交解决/标记请求（v3 §3.7 单文件面）
  ——resolve/mark 中途失败时已成功项不回滚（git 级别也难回滚），已成功清单随
  `git/git-error` details.resolved 如实分列（wire 面；v3 §3.10 与 conflicts.spec 真仓断言）。
  UI 无「部分成功」计数文案：面板单文件提交下该文案不可达，评审定案随死代码移除
  （conflict.partial 键与 partialResolveView 已删，locales.spec 死键断言锁定）。
- **merge/rebase 从严档——工作区必须干净**：分支合并（branchMerge）与变基（rebase）
  要求 fresh status **四组全空**（staged/unstaged/untracked/conflicted——`snapshot.clean`，
  `packages/host/src/merge-rebase.ts:226-232`），任意非空即拒 `git/dirty-worktree`
  （details 带四组路径计数）。这比 git 原生「允许部分脏合并」**更严**（插件口径：干净
  工作区的合并/变基才可预测，方案 §4.9 如实登记的口径争议项）——遇拒可先在 stash 面板
  一键暂存（V2 面板直达）再操作。
- **Agent 工具面（`agentTools`，默认 off）**：dsh 挂载 tools 服务时可按档位向模型注册
  11 个 `git_*` 工具（readonly 8 + readwrite 增 stage/unstage/commit；merge/rebase/
  cherry-pick/reset 等高危写**不进白名单**——模型直接改写历史的口子不开，v3 §5.4）。
  三条如实口径（v3 §5.3/§5.4/§5.10 义务行）：
  ① `agentToolBlockShellGit` 的 shell+git guard 是**引导性防线非安全边界**——多行脚本
  与启发式可绕过、误报面如实存在，不得当安全隔离用（默认关）；
  ② **工具面降级**：dsh-tools 未挂载 ⇒ 静默不注册（宽限期单次 log），`agentToolsStatus()`
  的 `toolsFaceAvailable` 可查（观测锚，REMOTE_METHODS 51 号）；
  ③ model-facing 工具描述为**固定英文串**（模型面非 UI 面）——不进 locale 词典、不受
  `check:locale` 约束。
- **归因徽标是近似判定（v3 §6.9，[40] 消费式固有边界）**：徽标语义 =「该回合内被改动」
  ——回合内用户与 agent 交替编辑无法区分（快照是 turn 级）；mixed = 文件 mtime 晚于最近
  命中回合的 endedAt 的近似判定；被恢复过的文件之后 mtime 更新 ⇒ 会归为 mixed。unknown =
  宿主重启前/服务未挂载的回合无记录（徽标 tooltip 明示，不冒充任何态）。归因记录与检查点
  摘要同在 Host 内存（DE=A）——Session 处置/宿主重启即失（`checkpoints.ts` 文件头如实）：
  重启后时间线清空、归因落 unknown，不伪造历史。
- **检查点恢复（restore）的位置与 mode 近似（v3 §6.3，checkpoints.ts 文件头如实）**：
  恢复走 `git apply -R` 反向应用 diff hunks——零上下文 hunk 按行号定位，回合后的并发编辑
  若只增删了目标区间之后的行，patch 仍按原行号应用（恢复的是该回合自身的改动，回合后
  追加的行保留）；恢复新建/删除文件时 mode 钉死 `100644`——可执行位与符号链接恢复后
  失真（checkpoint-face 不携带 mode 信息，消费式固有近似）。
- **检查点摘要 500 文件封顶对恢复的影响（v3 §6.9）**：workspace-changes 的 summary.files
  受 recorder maxFiles 封顶（默认 500，total 仍计全量，时间线显示「共 N 文件」口径）。
  封顶记录上「恢复此回合」**fail-closed**（`git/checkpoint-unavailable` 零命令——全量恢复
  会静默欠恢复，文案给出 N/M 与补救路径）；显式点名恢复只能选清单内文件（封顶截去的文件
  无法寻址）；多会话并发下 diff/restore 带 sessionId 判别（wire 可选项，client 回传当前
  会话 id——seq 是会话内序号，裸 seq 碰撞仍歧义硬拒）。
- **workspace-changes 未挂载的部署降级（v3 §6.2 可选切片口径）**：时间线只依赖事件流照常
  构建，摘要不可用——`checkpointList` 条目的 `summary` 为 null（诚实呈现）、
  `checkpointDiff`/`checkpointRestore` 落 `git/checkpoint-unavailable` 硬拒
  （`checkpoints.ts:184/193/221/266`——消费点经 face 逐次现读，不伪造数据）。
- **自动化无 UI 报错通道（v3 §7.3 设计口径）**：auto-commit/auto-branch 失败不投 UI
  （无事件通道下的诚实口径）——结果经 `automationStatus()` 的 lastActions 环（20 条）与
  `auditLog` 双路可查，状态刷新照常走写后失效/轮询。
- **autoCommitMessage='ai' 的每回合一 LLM 调用**：completed turn 一次 message-gen 路由；
  未配置 LLM 路由或生成失败 ⇒ 回落模板（不阻断自动提交）。成本/时延敏感部署用默认
  `template`（零 LLM 调用）。
- **auto-branch 分支蔓延**：每个符合条件的新会话建一支 `autoBranchPrefix+短id` 任务分支
  （不会自动删除）——配合 `autoBranchProtected` 收窄启用面 + 手动清理（分支删除 UI 已有）。
- **自动提交的 secret 命中 = `git reset` 全撤销 staged**：护栏硬阻断（不可豁免）会撤销
  **index 全部条目**——若用户此前手工暂存了其他文件，会连带退回 unstaged（worktree 内容
  原样保留，方案 DD=A 原文语义，如实告知）；敏感场景建议 `autoCommitMode: off` 或先清
  护栏命中项。

## 6. 门禁（v0.2.0 终检实测回填，不预设通过的纪律不变）

下表为 **v0.2.0 发布终检（2026-11-10）实跑回填：全绿**——结果以实跑回填
（0.1.2 起一律以实跑回填、不预设通过的纪律不变）；release.yml 在每次 `v*` 标签发布前按同口径
复跑门禁（typecheck → check:locale → test → build + verify 安装矩阵 npm 列——同时钉声明下限
`@deepseek-ai/dsh@0.2.3-alpha.2` 与当前运行线 `@deepseek-ai/dsh@0.3.0-rc.2`）。verify 矩阵列口径见 §4
（dev-tree / npm / 现成可执行三列，退出码 0=pass / 1=fail / 2=skip，skip 永不记 pass）。

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm --dir dsh-git-plugin run typecheck` | **exit 0**（v0.2.0 终检实测回填） |
| test | `pnpm --dir dsh-git-plugin run test` | **exit 0，820 用例全过**（v0.2.0 终检实测回填；57 文件 = 26 host + 29 client + 2 root） |
| build | `pnpm --dir dsh-git-plugin run build` | **exit 0**（v0.2.0 终检实测回填） |
| check:locale | `pnpm --dir dsh-git-plugin run check:locale` | **exit 0**（v0.2.0 终检实测回填） |
| verify:load | `pnpm --dir dsh-git-plugin run verify:load` | **未回填**（本次终检回填未含本项，结果未提供——不预设通过；真实网络/凭证路径人工走查不进自动门禁） |
| verify:install | `pnpm --dir dsh-git-plugin run verify:install` | **dev-tree 列两相 PASS**（working-copy 相 + clean-clone 相，v0.2.0 终检实测回填；npm 列与现成可执行列本次回填未含；clean-clone 相为本地发布门禁，CI 设 `DSH_VERIFY_INSTALL_SKIP_CLONE=1` 跳过） |

**v0.3.0 批次五收口实跑（2026-11-18，本机 dev-tree 列；发布终检以 tag 批实跑为准）**：

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| test | `pnpm test` | **exit 0，1042 用例全过**（65 文件 = 31 host + 32 client + 2 root；V3 五批增量含冲突/merge-rebase/agent-tools/checkpoints/automation spec） |
| build | `pnpm run build` | **exit 0**（client bundle 755734 bytes；四 manifest 0.3.0 + 根 description/README 锚同文——build-client.mjs fail-closed 链通过） |
| check:locale | `pnpm run check:locale` | **exit 0**（376 键 zh 权威，en aligned；23 tsx 无裸串） |
| verify:load | `node scripts/verify-load.mjs` | **RESULT: outcome=PASS**（dev-tree 列；五批断言面全跑——含 agentTools 两相位、checkpointDiff 负路径、automationStatus 形状；checkpointList 降级 WARN 为 §6.7 预登记口径非失败） |
| verify:install | — | **未回填**（发布批动作——随 tag `v0.3.0` 流程执行 dev-tree 两相 + npm 列，§7.7-4） |

**单包合并验收实跑（2026-11-24，本机；候选版 `0.4.0-rc.0` 的发布前门禁）**：

| 门禁 | 命令 | 结果 |
|---|---|---|
| install | `pnpm install --frozen-lockfile` | **exit 0**（lockfile 只剩 `packages/host`、`packages/typert-protocol` 两个 importer） |
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| test | `pnpm test` | **exit 0，1147 用例全过**（71 文件 = 32 host + 37 client + 2 root；默认 6 worker 一次通过，289 s） |
| build | `pnpm run build` | **exit 0**（client bundle 754452 bytes；单包发布面 fail-closed 检查通过） |
| check:locale | `pnpm run check:locale` | **exit 0**（376 键 zh 权威，en aligned；29 tsx 无裸串） |
| pack | `npm pack --dry-run --ignore-scripts`（`packages/host`） | **128 文件**（lib 120 / locale 2 / 顶层 6），12 个必需条目在场，无 src/tests/node_modules/tsconfig |
| verify:load | `pnpm run verify:load` | **RESULT: outcome=PASS**（dev-tree 列；单次 `file:` 安装即得 host + client，boot 图 client 条目 inject 8 项且不含自身；checkpointList / automationStatus 降级 WARN 为预登记口径非失败） |
| verify:install | `pnpm run verify:install` | **dev-tree 列两相 PASS**（working-copy + clean-clone；dump-config 插入行位于 `# == dsh-gitkit` 层下，无退役行） |
| verify:install（npm 列） | `$env:DSH_SPEC='@deepseek-ai/dsh@0.2.1-rc.5'; node scripts/verify-install.mjs` | **npm 列两相 PASS**（未设 `DSH_VERIFY_INSTALL_SKIP_CLONE` / `DSH_VERIFY_ALLOW_SKIP`；该宿主版本的 dump-config 不带层标签，按列降级为全文 id 行判据） |

**0.5.0 会话级改造验收实跑（2026-12-11 复跑，本机；当时 0.5.0 尚未发布，随后已打 tag `v0.5.0` 并发布 npm `dsh-gitkit@0.5.0`）**：

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| test | `pnpm test` | **exit 0，1303 用例全过**（73 文件 = 33 host + 38 client + 2 root；279.38 s；含 2026-12-11 新增的 A2「同一调用链 repoRoot 字面相等」断言） |
| build | `pnpm run build` | **exit 0**（落盘 `packages/host/lib/client.js` **929357 bytes**，脚本按字节口径打印；单包发布面 fail-closed 检查通过，dsh-gitkit@0.5.0，host + client 两面、一条 insert 行、许可三件在场） |
| check:locale | `pnpm run check:locale` | **exit 0**（381 键 zh 权威，en aligned；29 tsx 无裸串） |
| verify:load | `pnpm run verify:load` | **RESULT: outcome=PASS**（dev-tree 列 `D:\DeepSeekHarness`；lookup 严格描述符 `gateway/input-invalid (field=gitRepoScopeId)`、旧客户端 `gateway/arguments-invalid`、`diffScope` 改名往返、followStatus R1 首帧 + R5 上行 `refresh`、scope-unavailable 读拒 + 写拒零审计 + 豁免 `git/ping` 仍可服务；stream 面真跑 ⇒ 非 `PASS-DEGRADED`；`checkpointList entries=[]` 与 `automationStatus lastActions=[]` 两处 WARN 为 `docs/v3-implementation-plan.md` §7.6 预登记的 status-only 降级口径，非失败；2026-12-10 实跑，本轮改动仅测试文件与 verify-install 脚本、未触及 host/client 源，未复跑） |
| verify:install | `pnpm run verify:install` | **dev-tree 列两相 PASS**（2026-12-11；working-copy 相 served client bundle **929424** bytes = 落盘 `lib/client.js` 929357 + 67 combo trailer，rev `fc24b87cabd3`；clean-clone 相 served **929450** bytes，rev `f27c36f4d80d`，clone 内 `pnpm install --frozen-lockfile` + `pnpm run build` 后走同一断言链；**两相均 served 与落盘逐字节相等断言通过**；dump-config 插入行位于 `# == dsh-gitkit` 层下，无退役行；`RESULT: outcome=PASS exit=0 target=dev-tree: D:\DeepSeekHarness`） |
| verify:install（npm 列） | `$env:DSH_SPEC='@deepseek-ai/dsh@0.2.3-alpha.2'; node scripts/verify-install.mjs` | **npm 列两相 PASS**（2026-12-11 本机；未设 `DSH_VERIFY_INSTALL_SKIP_CLONE` / `DSH_VERIFY_ALLOW_SKIP`；working-copy served 929424 / clean-clone served 929450，均逐字节断言通过，无 WARN；`RESULT: outcome=PASS exit=0 target=npm: @deepseek-ai/dsh@0.2.3-alpha.2`） |
| engines 下限闸行为 | `DSH_SPEC=@deepseek-ai/dsh@0.2.1-rc.2` / `@0.1.7-rc.2` / `@latest` / 无版本 + `node scripts/verify-install.mjs` | 前两项 **SKIPPED-ENGINES-FLOOR**（低于 `engines.dsh >=0.2.3-alpha.2`），后两项 **SKIPPED-FLOOR-UNVERIFIED**（未钉精确版本、装前不可判定）——四者均在装前短路（不安装不启动）、exit 0、永不记 pass，`DSH_VERIFY_ALLOW_SKIP=1` 不改变结局 |

**0.5.0 协议握手 / 体验加固迭代验收实跑（2026-12-16，本机；对应 `main` 上的握手与体验加固迭代 —— 该迭代不在已发布的 0.5.0 里，见 `CHANGELOG.md` 的 `[Unreleased]`）**：

| 门禁 | 命令 | 结果 |
|---|---|---|
| typecheck | `pnpm run typecheck` | **exit 0**（typert 生成 + 三 tsc） |
| check:locale | `pnpm run check:locale` | **exit 0**（420 键 zh 权威，en aligned；30 tsx 无裸串；locale 资产镜像一致） |
| test | `pnpm run test` | **exit 0，1397 用例全过**（78 文件 = 33 host + 43 client + 2 root；380.91 s；含协议握手 / 状态视图 / 聚焦刷新回归） |
| build | `pnpm run build` | **exit 0**（落盘 `packages/host/lib/client.js` **971163 bytes**；单包发布面 fail-closed 检查通过，dsh-gitkit@0.5.0） |
| verify:install（npm 列 · 0.3.0-rc.2） | `DSH_SPEC=@deepseek-ai/dsh@0.3.0-rc.2` + `DSH_VERIFY_INSTALL_SKIP_CLONE=1 node scripts/verify-install.mjs` | **working-copy PASS**（ping `protocolVersion=1`；served client bundle 971230 bytes = 落盘 + 67 combo trailer，逐字节一致；`RESULT: outcome=PASS exit=0`；clean-clone 按 skip env 跳过） |
| verify:install（npm 列 · 0.2.3-alpha.2） | `DSH_SPEC=@deepseek-ai/dsh@0.2.3-alpha.2` + `DSH_VERIFY_INSTALL_SKIP_CLONE=1 node scripts/verify-install.mjs` | **working-copy PASS**（同断言链；`RESULT: outcome=PASS exit=0`；clean-clone 按 skip env 跳过） |
| 升级失配回归 | `pnpm exec vitest run packages/host/tests/client/remote-mount.spec.ts` 等 | **通过**：假旧宿主（ping 无 `protocolVersion`）下普通 RPC 与 followStatus 流迭代的 `gateway/arguments-invalid` 均归一化为 `client/host-outdated`；新宿主协议匹配时保留原错误码。另由 `ping.spec.ts` 钉 `protocolVersion = GIT_PROTOCOL_VERSION`、`error-map.spec.ts` 钉 `refresh.hostOutdated`、`focus-refresh.spec.ts` 钉 focus/visibility 去抖、`changes-view-model.spec.ts` 钉错误/加载态与 `hasSnapshot` |

**本轮未做/未验证**：Phase 3 性能收敛（同 repoRoot 分片合并、autoFetch 会话化）按约定留待下一轮；真实浏览器手测聚焦刷新/刷新按钮未做（组件静态渲染与纯函数测试覆盖）；`verify:load` 未重跑（Node 22 下 WebSocket headers 探针会降级，本轮以 `verify:install` 两列实际宿主加载 + `ping`/`status` 往返覆盖）。

**验收对照（A1–A10）**：自动化证据与 §7.4 手工矩阵的如实状态登记在
`docs/dsh-gitkit-会话级改造计划-v3.md` §10.1。2026-12-11 宿主侧补跑：§7.4 **6/9 通过**
（会话 A/B 交替、两仓同 oid / 都 unborn、目录不是仓库、归档 → 恢复、两连接 A/B 并发、`workspaceOverride`），
场景 4（`worktree enter/exit`）/ 6（子代理会话页面）/ 9（旧浏览器缓存）未执行；**A8 ≤1 s 本机 Windows 实测未达标**
（改动→帧 ≈1.81 s，根因 = 平台 `subprocess-local` 每 spawn ≈0.75 s，遗留至 Phase 3）；A10 会话 fork 探针
`session/fork-unavailable`（需真实 turn）、A7 图 tab 走查与全部面板目视未执行，均不记 pass。

## 7. 许可

本项目以 **Apache-2.0** 分发（`Copyright 2026 dsh-git-plugin contributors`，见 `LICENSE`）。
移植/对照的第三方材料按其原许可保留署名与声明：Apache-2.0（ZCode / Codex / Cline）、
MIT（dsh / opencode / GitLens MIT 区）——全文与逐条目署名见 `THIRD_PARTY_NOTICES.md`，
行级移植登记见 `NOTICE.md` §2 与 `PORTING.md`。GitLens 专有目录（plus）、mhutchie/vscode-git-graph、
gitamine（GPL-3.0）零代码进入本仓库（`tests/licenses.spec.ts` 合规守卫断言）。

### 商业授权与联系

Apache-2.0 已授予的权利——使用、修改、再分发（**含商业用途**）——不受影响，义务仅为保留
许可文本与本 NOTICE（即"被动署名"：使用本插件的发行包里会带着这份声明与仓库链接）。
若你需要**去除/替换署名**、**闭源集成**、**优先支持或定制开发**的替代授权，或只是想告知
我们你的使用场景，欢迎联系：

**GitHub [@duyanta123](https://github.com/duyanta123) · 3351868726@qq.com**

上游第三方代码（见 `THIRD_PARTY_NOTICES.md`）按其原许可（Apache-2.0 / MIT）独立授权，
本节不收紧也不扩展其权利。
