# NOTICE — dsh-git-plugin 署名与移植合规策略

> 依据 `docs/capability-spec.md` 第⑤节起草（下称【spec §⑤】）。登记表的行级权威在
> spec §5.1；本文件是仓库内随施工维护的工作副本。
> 工作流通用约定提到的 PORTING.md 自 ⑤ status 引擎模块（2026-10-31）起建立于本目录
> （A/B/C 级定义与本模块登记行）；历史登记仍以本文件 §2 为准，两表互为镜像索引。
> **当前状态（单包合并，2026-11-23）**：client 半（原 `packages/client-ui` → `dsh-gitkit-ui`）并入
> `packages/host`（`dsh-gitkit`）同包：源码树落 `packages/host/src/client`，§2 / PORTING.md 登记行的目标
> 路径已随迁（内容与移植分级不变）；`git-bundle/` 薄包与独立 client 包退役（见 §7），
> 发布面只剩 `dsh-gitkit` 一个 npm 包（三件套 = 根 + `packages/host` 两份同文）。
> **此前状态（v0.1.2 / V2 前置口径，2026-11-07）**：v1 全部模块（④-A–④-L）落地并过门禁，代码定稿 0.1.2
> （当时四 manifest 同版）——尚未打 tag / 未发 npm，**发布随 V2 首版一并打出**；2026-11-07 前置修复批已落
> （P1 client 丢帧修复等，见 `docs/capability-spec.md` 修订记录 v1.2/v1.3）。
> 此前状态（v0.1.0 发布定稿，2026-11-01）：新增 `git-bundle/`（`dsh-gitkit-bundle` 单一 file: 安装薄包，见 §7）；
> 本项目许可自 MIT 改定为 Apache-2.0（发布 ask 决议，见 §4 与 THIRD_PARTY_NOTICES.md §1）。
> 此前状态（F7 提交图全链模块后）：host `graph.ts`（log/refs/getCommitDetail，ZCode A 级 + GitLens C 级对照）与 client `graph/lane-layout.ts`（自研 G1–G5）+ `graph/graph-svg.tsx` + `graph-view-model.ts` + `store/git-graph-store.ts`/`graph-tab-store.ts` + `components/git-graph-tab.tsx`/`commit-detail-panel.tsx` 已落地；此前状态（F 变更面板模块后）：git-runner（四实例扩展）/ status-parser（v2 终态 +
> v1 回退 + numstat）/ status（编排引擎）/ diff（diff 引擎）/ watcher（三目标 watch + 防抖 +
> 引用计数 + R1–R6 流帧）/ support.ts（保尾仿真 + chokidar fs 仿真）/ client-ui
> `diff/patch-hunks.ts`（FileDiff 纯函数照抄）已移植并落文件头；client 组件（变更卡片 B 级、
> tab body / FileDiffView / 地址范式 C 级）已登记；其余行「计划中（未移植）」。

## 1. 总底线（spec §5.1 首段）

- Apache-2.0（ZCode / Codex / Cline）与 MIT（opencode / GitLens MIT 区 / dsh）材料**可移植，但必须保留版权与许可声明**（文件级登记 + 文件头，见 §3）。
- **一行代码不进仓库**的来源：GitLens `packages/plus/**`（LICENSE.plus 约束）、mhutchie/vscode-git-graph、gitamine（均 GPL-3.0）。GitLens `LICENSE.plus` 文本只留在 `docs/ported-sources/` 作合规证据；THIRD_PARTY_NOTICES 中不得出现对 mhutchie 代码的引用式搬运，NOTICE 里仅允许"阅读参考、未使用代码"一行说明（spec §5.2）。
- lane 布局算法：以 pvigier 博客为教材**自研实现**（文章可自由学习）；gitamine（GPL-3.0）代码一行不搬。

## 2. 文件级移植登记表（随施工推进维护；每行都要落 §3 的文件头）

| 我们的目标文件 | 来源文件 | 来源版本 | 许可 | 移植方式 | 状态 |
|---|---|---|---|---|---|
| `packages/host/src/git-runner.ts` | dsh `client-ui-forge/src/git.ts`（runGit）+ `workspace-changes/src/git.ts`（常量/env） | dsh 树 `f3803c9697`→`ce7073d512` | MIT（dsh） | 手抄组合（spec §1.0.7） | 已移植（最小插件阶段；④-A 补正式文件头；⑤ 扩展四实例/两套前缀/op/stdin/maxBytes/env——PORTING.md A 级） |
| `packages/host/src/git-runner.ts`（safe.bareRepository 前缀） | codex `git-utils/operations.rs:122` + `fsmonitor.rs`（参数清单） | `7c11b807` | Apache-2.0 | 参数清单翻译成 TS（Rust 不移植） | 已移植（⑤；spec §5.1 原列 sync.ts 行——实际落点 git-runner，B 级） |
| `packages/host/src/workspace.ts` | dsh `workspace-changes/src/index.ts:60-62`（资格判定 = eligibleSessionCwd；同文件 :84-87 的 turn/start 时机与 `recorder.ts:136` 的 realpath 规范化已随 0.5.0 收口迁入 `scope.ts`） | dsh 树 `ce7073d512` | MIT（dsh） | 移植；Session 类型面换最小结构接口；WorkspaceResolver 整类于 0.5.0 收口删除（解析逻辑在 scope.ts） | 已移植（④-A，文件头已落；0.5.0 收口后本文件仅剩会话事件面类型 + 资格判定） |
| `packages/host/src/status-parser.ts` | ZCode `gitCliRepo.ts`（v2 命令形态/编排契约，解析本体自研——gitCliHelpers 未在参考库，record 形状以本机 git 2.55.0.windows.2 实测为准）+ Cline `sidecar/source-control.ts:99-164`（v1 回退段逐段移植）+ dsh `workspace-changes/src/numstat.ts:20-52`（numstat 逐行移植） | `3c5b2276` / `f817e59f` / dsh `ce7073d512` | Apache-2.0（双来源）+ MIT（dsh） | 逐段移植 + 自研终态；文件头双来源署名 | 已移植（⑤，PORTING.md A 级） |
| `packages/host/src/status.ts` | ZCode `gitCliRepo.ts:857-892,543-597`（getStatus 编排 + in-flight 去重）+ dsh forge `git.ts:99-103`（repo 发现 null 范式） | `3c5b2276` / dsh `ce7073d512` | Apache-2.0 + MIT（dsh） | 逐段移植；commandProvider → GitRunner 只读实例；缓存/三态为本模块设计 | 已移植（⑤，PORTING.md A 级） |
| `packages/host/tests/support.ts`（扩展） | dsh `subprocess-local/src/spawn.ts`（溢出保尾行为语义） | dsh 树 `ce7073d512` | MIT（dsh） | 行为仿真（B 级）：lossy 时 readFrom 保尾 + spawn 记录面 | 已移植（⑤，PORTING.md B 级） |
| `packages/host/src/diff.ts`（repo 发现段） | dsh `client-ui-forge/src/git.ts:99-103`（"exit 128 + not a git repository" 范式——status.ts 同款再应用） | dsh 树 `ce7073d512` | MIT（dsh） | 范式移植（null 判定改抛 `git/no-repository` 域码） | 已移植（④-C，文件头已落，PORTING.md A 级） |
| `packages/host/src/diff.ts`（listing 双路 + 预算环编排语义） | opencode `packages/core/src/git.ts` diffGroup（name-status + numstat + patch 三路并发、patchBudget 预算递减） | `b6c43a52` | MIT | **语义学习，零代码搬运**；解析纯函数自研（record 形状以本机 git 2.55.0.windows.2 实测为准） | 已登记（④-C，PORTING.md C 级） |
| `vitest.config.ts`（standardDecoratorPlugin） | dsh `vitest.shared.ts`（TS 标准装饰器预变换插件） | dsh 树 `ce7073d512` | MIT（dsh） | 照抄（去 v8 ignore 改写一行） | 已移植（④-A） |
| `packages/typert-protocol/`（整包） | npm `@deepseek-ai/dsh-typert-protocol@0.2.2-alpha.2` 发布物（lib/LICENSE/README 未改动副本）+ dsh 树 `packages/typert/protocol/src/*.ts`（同版本源码） | 0.2.2-alpha.2 | MIT（dsh） | 原样再分发（typert-generator 登记包拓扑要求：analyzer 只认根 packages/ 下登记包的 Remote 声明与 src 源平面；**仅构建期/类型面使用**——运行时 profile 从 registry 装同名 npm 包；副本内 LICENSE/README 保留） | 已登记（④-A） |
| `packages/host/src/error-codes.ts`（声明合并形态） | dsh `packages/experimental/client-ui-cot-translation/src/types.ts:23-28`（`declare module '@deepseek-ai/dsh-typert-protocol'` + `RemoteErrorDetailsMap` 的模块说明符形态） | dsh 树 `ce7073d512` | MIT（dsh） | **形态对照**（6 行声明骨架同构；码表内容为 spec §1.0.5 自有定义，无逐行搬运） | 已登记（④-A） |
| `packages/host/tsdown.config.ts` | dsh 根 `tsdown.config.ts` + `packages/typert/generator/src/tsdown-plugin.ts`（typertPlugin 用法与产物契约） | dsh 树 `ce7073d512` | MIT（dsh） | 用法对照；配置为本仓库自写（workspace 模式走 generateContributors，同树 scripts/generate-typert.ts 语义） | 已登记（④-A） |
| `packages/host/src/sync.ts`（安全参数余量：status.rs 并发去重 / fsmonitor 探测翻译） | Codex `git-utils/status.rs` / `fsmonitor.rs` | `7c11b807` | Apache-2.0 | 探测序列翻译成 TS（Rust 不移植）；fsmonitor=false 已随 ⑤ 落进只读前缀，探测型覆盖不做（见 PORTING.md C 级） | 计划中（v1 用静态 false 覆盖） |
| `packages/host/src/mutations.ts` / `commit.ts` | ZCode `gitCliRepo.ts`（写命令段 :1421-1486）+ `gitService.ts`（:242-253 编排）+ dsh forge `git.ts:99-103`（commit.ts 仓库发现段再应用） | `3c5b2276` / dsh 树 `ce7073d512` | Apache-2.0 + MIT（dsh） | C 级语义对照（命令形态/去重/写后失效；守卫、unborn/极老 git 兜底、no-paths 为任务口径自研）+ A 级范式再应用（commit.ts probe 段，文件头已落） | 已登记（⑤ mutations/commit，PORTING.md） |
| `packages/host/src/sync.ts`（push/set-upstream 段） | ZCode `gitCliRepo.ts` :1654 与 :1391-1400 | `3c5b2276` | Apache-2.0 | 逐段移植 | 计划中 |
| `packages/host/src/message-gen.ts` | ZCode `gitCommitMessageGenerator.ts`（裁剪常量 :10-17 子集 + `CONVENTIONAL_COMMIT_RE` :20 + validate 剥壳链 :239-255/:337-349 + clipText/buildDiffSummary/prompt 框架）+ dsh `session-title-llm/src/index.ts:236-291`（六步执行范式，C 级语义对照零逐行搬运） | `3c5b2276` / dsh 树 `ce7073d512` | Apache-2.0 + MIT（dsh） | 逐段移植 + 范式对照；LLM 调用换 `ctx.llm.prepareCall`（A 级，文件头已落，PORTING.md） | 已移植（M7） |
| `packages/host/src/watcher.ts`（防抖结构） | ZCode `fileWatcherService.ts`（`DEBOUNCE_MS=150` :13 + 防抖窗结构 :78-92；登记口径含引用计数语义，SOURCES.md:36） | `3c5b2276` | Apache-2.0 | 只抄结构；node:fs.watch → 宿主 fs 能力面（ctx.fs.watch 三目标：.git/index、.git/HEAD、repoRoot depth:0）；R6 降级（warn 一次转纯轮询）与 R1–R5 帧规则为本模块设计（spec §2.3 的 chokidar 自带 watcher 方案按实测偏离，见 ModuleResult openIssues） | 已移植（M9，PORTING.md A 级） |
| `packages/host/src/watcher.ts`（失效+重算 follow 范式对照） | dsh `workspace-files/src/changes.ts:39-109`（follow() 生命周期范式：resolve→watch→ready→失效重取） | dsh 树 `ce7073d512` | MIT（dsh） | 语义学习，零代码搬运 | 已登记（M9，PORTING.md C 级） |
| `packages/host/tests/support.ts`（扩展：chokidarFsFace） | dsh `fs-local/src/index.ts:70-91`（LocalFileSystem.watch 语义：目录目标 depth:0 无忽略 / 文件目标监父目录 ignored 放行根与目标 / 失效回调不带内容） | dsh 树 `ce7073d512` | MIT（dsh） | 行为仿真（B 级）：fs-local 同形 chokidar@5 watch 面替身（M9 集成测试真实 fs 事件驱动，含嵌套目录无事件已知限制断言） | 已移植（M9，PORTING.md B 级） |
| `packages/host/src/client/diff/patch-hunks.ts` | dsh `ui-deliverables` FileDiff 纯函数（hunkRows/splitRows/renderedHunks） | dsh 树 `ce7073d512` | MIT（dsh） | 照抄纯函数进自己包（实际落点 `diff/patch-hunks.ts`，hunk 类型换本包自有 PatchHunk + 自研 parsePatch） | 已移植（F 变更面板，PORTING.md A 级，文件头已落；2026-11-08 目标格由 `diff/*.ts` 通配收窄为实际落点单文件——批次三新增的 `diff/patch-select.ts` 为自研组装逻辑（消费 parsePatch 产物，无第三方来源），不属本行照抄面，不再被通配扫入） |
| `packages/host/src/client/components/ChangeCard.tsx` | ZCode `GitPaneChangeCard.tsx`（行按钮+计数+展开 diff 区的卡片结构） | `3c5b2276` | Apache-2.0 | 结构对照（B 级）：逻辑重写、视觉随 dsh（dsh-git-* 类名 + data 锚）；勾选/行内动作/徽标为本模块 ask 扩展 | 已登记（F 变更面板，PORTING.md B 级，文件头就近注明） |
| `packages/host/src/client/components/GitChangesTab.tsx` / `FileDiffView.tsx` / `addresses.ts` | ZCode `GitPane.tsx`（单展开+懒加载+消失守卫语义）+ dsh `FileDiff.tsx` 渲染链 + dsh `changes.ts:143-165`（地址铸造/严格解析范式） | `3c5b2276` / dsh `ce7073d512` | Apache-2.0 + MIT（dsh） | 语义学习/范式移植，零逐行搬运（C 级） | 已登记（F 变更面板，PORTING.md C 级） |
| `packages/host/src/client/graph/lane-layout.ts`（类型面）+ `store/git-graph-store.ts`（single-writer） | GitLens MIT 区 `models/graph.ts`（行头/upstream 形状）+ `graphSession.ts`（single-writer 契约）+ `utils/graph.utils.ts`（窗口追加对照） | `020cfc1b` | **MIT 区** | C 级语义对照，零代码搬运；类型/契约按 spec §3.3.1/§3.2 自写（spec 的 graph-types.ts 落点 = lane-layout.ts 类型面；窗口追加简化为 push+oid 去重） | 已登记（F7 提交图数据层，PORTING.md C 级） |
| `packages/host/src/graph.ts`（log 分页取参段） | ZCode `gitCliRepo.ts` getCommitGraph :1013-1053 + normalize :386-400（A 级 over-fetch/钳制/unborn 守卫）；GitLens providers/graph.ts 的 over-walk/spurious-empty 模式未移植（host 无状态分页，spec §5.1「只摘模式」行的实际落法见 PORTING.md） | `3c5b2276` / `020cfc1b` | Apache-2.0 + MIT 区 | A 级逐段移植（文件头已落）+ C 级对照 | 已移植（F7 提交图数据层，PORTING.md） |
| client 组件交互 | ZCode `GitActionMenu/useGitAutoRefresh`（GitPane/GitPaneChangeCard 已随 F 变更面板落地登记；GitActionMenu 提交对话框段已随 ④-K 登记 C 级——三动作闸/主快捷键/生成 pending 语义对照，PORTING.md） | `3c5b2276` | Apache-2.0 | 抄交互逻辑与状态流，不抄样式 | 已登记（④-K C 级；余项：header 菜单 push/pull/fetch 动作/自动刷新兜底） |
| `packages/host/src/sync.ts`（命令选择） | opencode `git.ts` / `vcs/git.ts` | `b6c43a52` | MIT | 语义学习，不整文件移植；逐段搬运时升级登记 | 计划中 |
| `packages/host/src/commit.ts`（语义） | aider `repo.py` | `5dc9490b` | Apache-2.0 | 只学语义，Python 不移植 | 计划中 |
| lane 布局算法 | pvigier 博客（教材） | 网页 | 文章可自由学习 | 自研实现（spec §5.5 声明行——PORTING.md F7 C 级：temporal 修复路径 + 活跃 lane 表 + 最小空闲位；gitamine/mhutchie 零代码） | 已实现（F7——`client-ui/src/client/graph/lane-layout.ts`） |
| `packages/host/src/refs-admin.ts` | zai-org/ZCode `packages/services/src/git/repo/gitCliRepo.ts`（分支/标签管理命令的编排骨架语义：存在性预检 → 执行变更 → 写后失效） | `3c5b2276` | Apache-2.0 | **语义学习，零代码搬运**（C 级，PORTING.md「v2 批次一」行的镜像；文件头已注明）：与 ZCode 的关键差异 = 命令一律带 `--` 分隔符（选项注入防线）、存在性预检走 `rev-parse --verify --quiet` 并域码化（branch-exists / tag-exists / branch-not-found / tag-not-found，非 stderr 特征）、force 类动作（push `--force` / `-D` 删分支 / tag `-f` / worktree `--force`）双闸 = acknowledged 守卫最前、零命令执行、`git switch` 位置参数无 `--` 保护故 checkout 拆 `git branch --` + `git switch --` 两命令（非 `switch -C`）；`git remote -v` 行解析与 `git worktree list --porcelain` 块解析全自研（git 文档 + 本机 git 2.55.0.windows.2 实测，无任何来源代码搬运） | 已登记（v2 批次一 refs-admin 引擎，2026-11-08；PORTING.md C 级） |

| `packages/host/src/guard-scan.ts` | 无第三方代码来源——密钥模式表（PEM 头/AKIA/ghp_/xox/AIza/sk-/authorization 头/.env 键值）按公开 token 格式词汇自研、零新依赖（方案 §5.5/§5.10）；staged 内容读取 `git cat-file --batch-check`/`--batch` 面按 git 官方文档语义 | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记——`guard-scan.ts:9` 自述「对照仅 C 级登记」即本行；redactedMatch 脱敏延伸自已登记 sanitizeStderr 面；secret 类 D5=A 硬阻断） | 已登记（v2 批次三 提交护栏扫描引擎，2026-11-08；PORTING.md「v2 批次三」C 级） |
| `packages/host/src/stash.ts` | 无第三方代码来源——stash push/list/pop/drop 命令形态与序号/冲突语义按 git 官方文档 + 本机 git 2.55.0.windows.2 实测（`GIT_LITERAL_PATHSPECS=1` 静默破坏 `-u` untracked 收集为环境实测发现，env 墓碑摘除）；`stash list` format 行解析自研（尾分隔纪律同仓库内 LOG_PRETTY_FORMAT 自研面） | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记；D4=B includeUntracked 缺省语义为任务口径） | 已登记（v2 批次三 stash 引擎，2026-11-08；PORTING.md「v2 批次三」C 级） |
| `packages/host/src/staging-patch.ts` | 无第三方代码来源——`git apply --cached --recount --whitespace=nowarn [-R]` 命令形态与二进制/模式 hunk 前置拒绝按 git 官方文档 + 本机 git 2.55.0.windows.2 实测自研（方案 §5.3/§5.5；D7=B 两态） | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记；patch 文本经 stdin，免临时文件） | 已登记（v2 批次三 hunk 级暂存引擎，2026-11-08；PORTING.md「v2 批次三」C 级） |
| `packages/host/src/diagnostics.ts` | 无第三方代码来源——`config --get core.autocrlf/core.eol` 两键 + 顶层文本后缀 CRLF 抽样口径按方案 §5.3 收窄（TEXT_SUFFIXES 表自研；node fs 抽样纪律同 blame.ts 已登记 node 面） | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记；mixedEolFiles 清单封顶 = wire 形状承载口径，类型注已记） | 已登记（v2 批次三 仓库诊断引擎，2026-11-08；PORTING.md「v2 批次三」C 级） |
| `packages/host/src/client/diff/patch-select.ts` | 无第三方代码来源——从既有 `parsePatch` 产物（`diff/patch-hunks.ts` 移植面）裁剪组装选中 patch 的纯函数自研（方案 §5.6/§5.7：hunk 头计数重算、整 hunk 原样透传、纯 add/del 块插入点锚） | —（git unified patch 文本口径，hunk-stage.spec 覆盖） | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记；消费 patch-hunks.ts 的移植纯函数，本体无搬运） | 已登记（v2 批次三 行级勾选组装，2026-11-08；PORTING.md「v2 批次三」C 级） |
| `packages/host/src/admin-repo.ts`（init 引擎） | 无第三方代码来源——`git init`（无 `-b` 旗标）/`rev-parse --show-toplevel`/`symbolic-ref --short` 回读语义按 git 官方文档 + 本机实测；编排骨架对照仓库内已登记 refs-admin.ts 纪律（先预检再变更后回读） | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记；已是仓库前置拒绝 init-failed 零命令、stderr 脱敏进 message 面、失效链由服务面承担均为任务口径） | 已登记（v2 批次四 仓库初始化引擎，2026-11-10；PORTING.md「v2 批次四」C 级） |
| `packages/host/src/submodule.ts`（submodule 引擎） | 无第三方代码来源——`git submodule status` 行形与前缀语义（空格=clean / `-`=uninitialized / `+`=mismatch / `U`=冲突）按 git 官方文档 + 本机 git 2.55.0.windows.2 实测；默认形态 + `--cached` 双读按 path 归并；行解析器自研 | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记；`U` 映射 'dirty' 为方案枚举缺口的最贴近映射、未知前缀前向容忍均为任务口径） | 已登记（v2 批次四 submodule 引擎，2026-11-10；PORTING.md「v2 批次四」C 级） |
| `packages/host/src/pr.ts`（PR 引擎） | 无第三方代码来源——`gh auth status`/`gh pr create --title … --body-file -`（body stdin）/`gh pr view --json url,state` 命令形态按 gh CLI 官方文档语义；`rev-parse --abbrev-ref @{upstream}` head 推断按 git 官方文档；gh 非交互旗标行为未实测（方案 §6.10 施工验证点） | gh CLI 官方文档语义对照（正路径未实测，pr.spec 假 transport 承载成功形状） | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记；acknowledged 闸/分支参数首字符 `-` 拒绝零命令、pr-tool-missing/pr-create-failed 域码、prForBranch 查询失败返回 null 静默降级均为任务口径） | 已登记（v2 批次四 PR 引擎，2026-11-10；PORTING.md「v2 批次四」C 级） |
| `packages/host/src/conflicts.ts`（冲突解决引擎） | 无第三方代码来源，**不对照 codex/zode 已知实现**（v3 方案 §7.7-3 预期落点）——porcelain v2 unmerged 七码语义按 git 官方文档 + 本机 git 2.55.0.windows.2 真仓 UD/DU/AU/UA/DD 夹具逐格实测（文件头自述实测矩阵；方案 §3.4 UD/DU 两行与 git 语义相反，按实测落表未照抄方案） | git 2.55.0.windows.2 实测（2026-11-12 逐格） | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记——文件头之登记即本行；多文件中途失败已成功项不回滚、清单随 git-error details.resolved 分列均为任务口径） | 已登记（v3 批次一 冲突解决引擎，2026-11-18；PORTING.md「v3 批次一~五」C 级） |
| `packages/host/src/merge-rebase.ts`（merge/rebase 引擎） | 无第三方代码来源——`git merge`/`git rebase` 命令形态与冲突/中间态语义按 git 官方文档 + 本机实测（conflicted `-z` 口径与批次一 conflicts.ts 共享）；目标修订剥 `^{commit}` 剥壳预检按 git rev-parse 官方语义 | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记——文件头之登记即本行；从严档四组全空、annotated tag 不误报 ff、GIT_EDITOR=true 均为任务口径；冲突面复用 conflicts.ts 实测矩阵） | 已登记（v3 批次二 merge/rebase 引擎，2026-11-18；PORTING.md「v3 批次一~五」C 级） |
| `packages/host/src/agent-tools.ts`（Agent 工具面） | dsh 参照树 `packages/llm/llm/src/types.ts:517-528`（ToolSchema）+ `packages/core/tools/src/contracts.ts:17-24,40,410`（ToolOutputDefinition/execute/ToolGuard 契约）——type-only 形状对照，零代码搬运（本地最小结构接口构造，零运行期依赖纪律禁止 import dsh-tools） | dsh 树 fcc0ad46（2026-11-13 spike 实读） | MIT（dsh） | 语义学习，零代码搬运（C 级登记——文件头之登记即本行；白名单/三档语义/spike 实测坑（output.schema 显式 additionalProperties）与工具描述固定英文串均为任务口径；高危写不进白名单为 D-γ=A 定案） | 已登记（v3 批次三 Agent 工具面，2026-11-18；PORTING.md「v3 批次一~五」C 级） |
| `packages/host/src/session-watch.ts`（会话事件观察/检查点索引） | dsh 参照树 `packages/deliverables/workspace-changes/`（`src/index.ts:145-152` 的 `ctx.on('session/event')` 消费范式 + README turn 环语义「latest event for one turn replaces earlier ones」）——语义学习，零代码搬运；事件形状按 dsh 0.2.1-rc.5 声明面 type-only | dsh 树 fcc0ad46 | MIT（dsh） | 语义学习，零代码搬运（C 级登记——文件头之登记即本行；可选切片逐次现读、降级守卫（seq/turn 缺形跳条）、per-session 环容量均为任务口径） | 已登记（v3 批次四 检查点消费底座，2026-11-18；PORTING.md「v3 批次一~五」C 级） |
| `packages/host/src/checkpoints.ts`（检查点/归因引擎） | 无第三方代码来源——`git apply -R` 反向应用/`git apply --check`/工作区状态语义按 git 官方文档 + 本机实测；消费纪律三条硬边界（私有 tree id 不可达/摘要内存态/mtime 近似归因）按 dsh workspace-changes README 形状对照（dsh 参照树） | git 2.55.0.windows.2 实测 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记——文件头之登记即本行；DB=A diff 反向应用、summary 封顶 restore-all fail-closed、逐文件部分成功如实分列均为任务口径） | 已登记（v3 批次四 检查点/归因引擎，2026-11-18；PORTING.md「v3 批次一~五」C 级） |
| `packages/host/src/automation.ts`（自动化引擎） | 无第三方代码来源——turn 生命周期（reason.kind==='completed' 过线）按 dsh 0.2.1-rc.5 SessionEventMap 声明面 type-only；编排全部复用仓库内已登记引擎（commit/scanStaged/refs-admin），`git add -A`/`git reset` 撤销语义按 git 官方文档 | dsh 0.2.1-rc.5 声明面 + git 官方文档 | —（无第三方材料入仓） | 自研实现，零代码搬运（C 级登记——文件头之登记即本行；DD=A secret 命中 `git reset` 全撤销、裸冲突硬拒、静默性（audit + automationStatus 双路）均为任务口径） | 已登记（v3 批次五 自动化引擎，2026-11-18；PORTING.md「v3 批次一~五」C 级） |

（v3 批次一~五 client 面新文件（`GitConflictPanel.tsx`/`GitMergeDialog.tsx`/`GitRebaseDialog.tsx`/`GitCheckpointTimeline.tsx`/`conflict-view-model.ts`/`checkpoint-view.ts`/`store/checkpoint-store.ts`）与既有已登记文件的续写改动（`index.ts`/`types.ts`/`error-codes.ts`/`workspace.ts`/`time-travel.ts`）——均按 v3 方案与 dsh 基线积木自研，无第三方对照来源，无登记义务。**A 级零新增**（2026-11-18 发布收口核对）。）

来源许可与版本细节以 `docs/ported-sources/SOURCES.md` 为准。

## 3. 移植文件头模板（每个登记文件必须带；spec §5.3 原文）

```ts
/*!
 * Ported from zai-org/ZCode@3c5b227649371507ddc4eb46ac5133afe6db1cab
 *   path: packages/services/src/git/repo/gitCliRepo.ts
 * License: Apache-2.0 — Copyright 2026 Z.AI Co., Ltd
 * Modifications: 2026-10-xx — child_process 换 dsh ctx.subprocess；错误类型改领域错误（RemoteError）
 * SPDX-License-Identifier: Apache-2.0
 */
```

（MIT 来源同构：`Ported from gitkraken/vscode-gitlens@020cfc1b… — packages/git/src/models/graph.ts — MIT — Copyright (c) 2021-2026 Axosoft, LLC dba GitKraken; Copyright (c) 2016-2021 Eric Amodio`。Apache-2.0 第 4(b) 条要求修改文件带显著变更说明，Modifications 行即此。）

## 4. 仓库级合规文件（spec §5.2）

- `LICENSE`（本项目 **Apache-2.0**：`Copyright 2026 dsh-git-plugin contributors`；发布 ask 改定——spec §5.2 原写「本项目 MIT」，见 THIRD_PARTY_NOTICES.md §1 版本注记）与 `THIRD_PARTY_NOTICES.md`（全文附 Apache-2.0 ×3：Z.AI Co., Ltd / OpenAI / Cline Bot Inc.；MIT ×3：opencode / GitLens Axosoft+Eric Amodio / dsh；本项目 Apache-2.0）：**已定稿（2026-11-01 评审整改；发布模块改本项目许可为 Apache-2.0）**——dsh LICENSE 版权行原文经 `packages/typert-protocol/LICENSE` 副本核实（`Copyright (c) 2026 DeepSeek`，spec §0.4-8 落实）；根与各包各放一份三件套，`tests/licenses.spec.ts`（§5.4）守卫齐备与同文性。
- 发布就绪：各包的 `files` 必须包含 `LICENSE` `NOTICE.md` `THIRD_PARTY_NOTICES.md`（已按此配置，licenses.spec 断言）。

## 5. 合规守卫（进测试；spec §5.4）

施工期新增 `tests/licenses.spec.ts`：扫描 `packages/*/src` 与 `packages/*/lib`，断言 (a) 登记表内文件均有对应来源头；(b) 全库 grep 不出现 `packages/plus`、`vscode-git-graph` 的标识符、gitamine 路径；(c) `THIRD_PARTY_NOTICES.md` 不含 mhutchie 代码文本。

## 6. 本仓库自身的第三方声明

- 除 §2 登记行外，代码为原创；`lib/typert.*.js` 为 typert-generator 生成物（自带 Generated-by 头），不属人工移植登记范围。
- 依赖项许可随各包自身声明；`packages/typert-protocol/` 是 §2 登记的 dsh MIT 再分发副本（上游文件零改动；另新增我们自己的 tsconfig.build.json——上游 npm 发布物自带 lib/，本仓库 .gitignore 排除 lib/，全新 checkout 需经它重建完整 lib/types 产物（*.js + *.d.ts，入口 exports[\".\"] 对齐 lib/types/index.js——上游 lib/index.js 为打包产物、本构建以 tsc 平铺等价替代）。

## 7. 发布薄包 `dsh-gitkit-bundle`（v0.1.0 新增；**单包合并后已退役**）

- **退役（2026-11-23，docs/single-package-merge.workflow.yaml）**：host 与 client 合为单包后，
  不再需要把两包带入 profile 的中间薄包——本地安装直接
  `dsh plugin --profile <p> add file:<repo>/packages/host`（或 npm 安装 `dsh-gitkit`）；
  `packages/host/cordis.patch.yml` 只剩一条 insert（`dsh-plugin-git` → `dsh-gitkit`），
  Web 面经同包 `exports["./client"]` + `dsh.client` 编入 boot。该包从未发布到 npm，
  退役不涉及下架。以下为 v0.1.0–v0.3.0 期间的历史形态，仅作溯源。
- 历史落点 `git-bundle/`（workspace `packages/*` 之外——发布产物，不入 workspace 拓扑）：**零代码**薄包——只有 `package.json`（`dsh.bundle.patch` 指向自带
  `cordis.patch.yml`）、`cordis.patch.yml`（insert 两行：`dsh-plugin-git` → `dsh-gitkit`、
  `dsh-plugin-client-ui-git` → `dsh-gitkit-ui`）与三件套副本；无 src/lib。
- 历史作用：`dsh plugin --profile <p> add file:<repo>/packages/git-bundle` 一次安装即把 host/client
  两包经 `file:` 依赖带入 profile（宿主 profile 用 `nodeLinker: hoisted`，`app-boot/src/profile.ts`
  `PROFILE_PNPM_WORKSPACE`），reconcile 按 git-bundle 的 `dsh.bundle` 把两行 insert 追加进
  `dsh.profile.bundles`（`plugin-manager/src/operations.ts` reconcile——按 profile 顶层 dependencies
  扫描，git-bundle 是唯一顶层依赖，两行补丁随它的 bundle 层进入）。许可随本项目（Apache-2.0）。

## 8. 商业授权与联系（Apache-2.0 之外的双许可通道）

Apache-2.0 已授予的使用、修改、再分发（含商业用途）权利不受本节影响——义务仅为保留
许可文本与本 NOTICE（被动署名：发行包携带本文件与仓库链接，即"向我说明"的实现形式）。
需要**去除/替换署名**、**闭源商业集成**、**优先支持或定制开发**等替代授权的，联系：

**GitHub @duyanta123 · 3351868726@qq.com**

本节为授权要约通道，不构成对 Apache-2.0 授予权利的任何限制；上游第三方代码
（THIRD_PARTY_NOTICES.md 所列）按其原许可独立授权。
