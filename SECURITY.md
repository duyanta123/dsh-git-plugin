# 安全策略

本文件说明 `dsh-gitkit`（dsh / DeepSeek Harness 的 Git 插件）的漏洞报告方式、代码里**已经存在**的安全边界，以及**刻意不是**安全边界的东西。最后一节给使用者最小风险建议。

## 1. 报告漏洞

**不要开公开 Issue 描述漏洞细节**，也不要发 PR 来「顺手修」——那会让漏洞在被修复前对所有人可见。

1. **优先走 GitHub 的私有漏洞报告**：仓库页 **Security → Advisories → Report a vulnerability**（GitHub 称之为 Private vulnerability reporting）。该入口会把报告限制在你和维护者之间。
   > 现状注记（2026-12-16 用 `gh api repos/duyanta123/dsh-git-plugin/private_reporting` 探测返回 404）：本仓库当前**无法确认**该功能已启用。如果页面上看不到这个按钮，请走第 2 步，不要因此放弃报告。
2. **入口不可用时**：开一个**不含敏感细节**的 Issue，标题与正文只写「发现一个安全问题，需要私密沟通渠道」，把复现细节留在外面；维护者账号是 [duyanta123](https://github.com/duyanta123)。
3. **希望直接私下联系时**：用 `README.zh-CN.md` §7「商业授权与联系」里**已公开发布**的联系方式（GitHub @duyanta123 / 3351868726@qq.com）。本文件不另设一套渠道——那处即权威；邮件主题写「安全问题」即可，正文同样先按上面口径脱敏。（同一小节在英文门面 `README.md` §7「Commercial licensing and contact」。）
4. 已有公告：`gh api repos/duyanta123/dsh-git-plugin/security-advisories` 目前为空数组（2026-12-16 实测）——也就是说本仓库还没有发布过安全公告，也没有 CVE 编号历史。

**报告时请尽量给出**：插件版本（`packages/host/package.json` 的 `version`，或 `npm view dsh-gitkit version`）、dsh 宿主版本、`agentTools` / `autoCommitMode` / `workspaceOverride` 的配置取值、最小复现步骤。

**请不要在报告里粘贴**：完整的 stderr 原文、`.env` 内容、token、私钥、真实提交正文。需要证据时先按 `sanitizeStderr` 的口径自己脱敏（`packages/host/src/error-codes.ts:159`：遮蔽 URL userinfo，以及 `token` / `access_token` / `password` / `passwd` / `pwd` / `secret` / `api_key` / `authorization` 后接 `=` 或 `:` 的键值）。

仓库侧已开启 GitHub secret scanning 与 push protection（2026-12-16 `gh api .../repos/duyanta123/dsh-git-plugin` 的 `security_and_analysis` 实测），贡献里意外带上的凭证会在 push 时被拦；这不改变第 1 节的报告流程。

## 2. 代码里已经存在的安全边界

每条都可在源码核对；文件路径相对仓库根。

### 2.1 git 命令执行面

- **四个 `GitRunner` 实例**（`readonly` / `write` / `commit` / `network`），两套安全前缀 × 三档超时（工厂在 `packages/host/src/git-runner.ts:244-257`，超时配置见 `packages/host/src/index.ts:320-322`，默认 30 s / 120 s / 120 s）。
- **每个实例都带** `-c safe.bareRepository=explicit`——裸仓库必须显式寻址，禁止从 cwd 隐式发现（`git-runner.ts:61`）。
- **只读实例额外**：`--no-optional-locks`（不刷新 index）、`-c core.hooksPath=/dev/null`（不跑用户 hook）、`-c core.fsmonitor=false`（不调文件系统监控 helper）（`git-runner.ts:70-74`）。写 / 提交 / 网络实例**刻意不含**这些——用户的 pre-commit hook 与正常锁必须保留，否则插件会静默改变仓库行为。
- **洗除后的环境**（`git-runner.ts:41-54`）：仓库/配置选择器一律置为墓碑（`GIT_DIR`、`GIT_WORK_TREE`、`GIT_INDEX_FILE`、`GIT_CONFIG`、`GIT_CONFIG_PARAMETERS`、`GIT_CEILING_DIRECTORIES` 等——`undefined` 值即从合并结果删键），并钉死 `GIT_TERMINAL_PROMPT=0`（不在终端挂起等输入）、`GIT_CONFIG_COUNT=0`、`GIT_LITERAL_PATHSPECS=1`（路径参数按字面量处理）、`LC_ALL=C`（输出解析稳定）。
- **命令一律带 `--` 分隔符**，把选项注入面挡在路径参数之外（如 `packages/host/src/mutations.ts:97` 的 stage、`packages/host/src/refs-admin.ts:170` 的分支删除、`packages/host/src/conflicts.ts:390`、`packages/host/src/diff.ts:390`）。
- **变更前存在性预检 + 变更后回读**，失败域码化而不是把 git 的原样报错抛给 UI（`refs-admin.ts` 各方法：先 `rev-parse --verify`，再变更，再失效）。
- **非零退出是结果不是异常**；stdout 被截断算错误，绝不静默解析（`error-codes.ts` 的 `assertGitOk`）。

### 2.2 输出与信息泄漏面

- **stderr 一律过 `sanitizeStderr` 再入 details / 日志 / 线**（定义在 `packages/host/src/error-codes.ts:159`）。遮蔽 URL userinfo（`https://user:token@host` ⇒ `https://***:***@`）与 `token` / `access_token` / `password` / `passwd` / `pwd` / `secret` / `api_key` / `authorization` 后接 `=` 或 `:` 的键值，并按上限保留尾部。收口点是中央工厂 `gitRunError`（`error-codes.ts:210-211`）与 `assertGitOk`（`:252`）——引擎不必各自记得脱敏，这是 `stash.ts` / `time-travel.ts` 不出现显式调用却依然受同一纪律约束的原因；此外 `git-runner.ts`（spawn 失败 `:221` 与 git 可执行文件解析失败 `:269` 两条出口）、`commit.ts`、`remote-ops.ts`、`refs-admin.ts`、`merge-rebase.ts`、`checkpoints.ts`、`staging-patch.ts`、`admin-repo.ts`、`automation.ts`、`pr.ts`、`message-gen.ts`、`guard-scan.ts`、`index.ts` 有各自的显式调用（2026-12-16 按 `grep -rn sanitizeStderr packages/host/src/` 实测；`types.ts` 只在注释里声明该口径）。
- **日志不写提交正文与文件内容**；写操作审计环的 summary 只含**白名单字段组装**的 op 参数摘要，失败出口的 summary 为空串（`packages/host/src/audit.ts:12`、`:85`，另有 `audit.spec` 负断言兜底）。
- **提交护栏对 secret 命中只展示掩码**，不落明文（`packages/host/src/guard-scan.ts:20-23` 的 redactedMatch 纪律）。

### 2.3 破坏性操作的双闸

force / 覆盖 / 删除类动作要 **UI danger 勾选确认 + host `acknowledged` 守卫**，host 侧守卫置于最前，未确认 ⇒ `git/bad-request`（reason `force-unacknowledged` / `unacknowledged`），**零命令执行**：

- force push（`packages/host/src/remote-ops.ts:201`；force 态刻意跳过 diverged 预检，语义即覆盖远端）；
- 强删分支 `-D`（`packages/host/src/refs-admin.ts:161`）；
- 覆盖标签 `-f`（`refs-admin.ts:192`）；
- 脏 worktree 移除 `--force`（`refs-admin.ts`，注释见 `:344-347`）；
- stash drop（`packages/host/src/stash.ts:231`）、cherry-pick / revert / reset 硬档（`packages/host/src/time-travel.ts:13`、`:183`）；
- merge / rebase（`packages/host/src/merge-rebase.ts:100`、`:141`）——除 acknowledged 与 `baseRevision` 乐观并发外还多一道**从严档**：fresh status 四组（staged/unstaged/untracked/conflicted）全空才执行，任一非空即拒 `git/dirty-worktree`（`merge-rebase.ts:229`），比 git 原生「允许部分脏合并」更严；
- 检查点恢复（`packages/host/src/checkpoints.ts:303` 的 `baseRevision` 乐观并发 + danger 勾选闸）；
- 丢弃工作区变更（`packages/host/src/index.ts:866` 的三重守卫 + `mutations.ts` 的 acknowledged 零命令闸）；
- **创建 PR** —— 这是对外可见的动作，同样挂 acknowledged 闸（`packages/host/src/pr.ts:142`，零命令）。

### 2.4 提交护栏

`scanStaged` 在 commit 前自动扫（`packages/host/src/guard-scan.ts`）：secret 特征（token 格式 / PEM 头 / `.env` 键值）**硬阻断不可豁免**（`git/commit-blocked`，`overridable: false`）；`.env` 文件、大文件（默认阈值 1 MiB）、构建产物目录（`node_modules`/`dist`/`build`/`out`/`coverage`/`.next`/`.nuxt`/`.turbo`/`vendor`/`target`）、CRLF 混行为可勾选豁免类。auto-commit 命中 secret 时先 `git reset` 撤销全部 staged 再跳过。

### 2.5 作用域信任边界

这是 0.5.0 的核心安全属性：

- **`sessionId` 只来自可信来源**——UI 槽位的 sessionId、`ToolRunContext.agent.id`、自动化事件的 sessionId；**绝不接受模型参数里的 sessionId**（`packages/host/src/agent-tools.ts:110`、`:505`；`packages/host/src/index.ts:149`）。后台 autoFetch 用的是插件自身的合成 id `auto-fetch`，不是模型可控值。
- 每个请求显式携带 `gitRepoScope`（wire 只有 `gitRepoScopeId`），由 `packages/host/src/scope.ts` 解析；解析失败不缓存、**绝不回落到别的会话**、没有 `process.cwd` 兜底 ⇒ `git/scope-unavailable { sessionId }`。这挡住了「一个会话的操作落到另一个仓库」这类跨会话/跨仓库串扰。
- host 不持有进程级会话记忆，因此不存在「跟随最近会话」的全局状态可被别的会话改写。

### 2.6 模型可触达面

- `agentTools` 默认 **`off`**（`packages/host/src/index.ts:344`）。开启后 readonly 档注册 8 个 `git_*` 工具，readwrite 档增 stage/unstage/commit；**merge / rebase / cherry-pick / reset 等直接改写历史的高危写不进白名单**。
- `git_commit` 工具内嵌 `scanStaged` 的 secret 硬阻断前检；写工具挂审计双出口。
- dsh tools 服务未挂载的部署静默不注册（`agentToolsStatus().toolsFaceAvailable` 可观测）。

## 3. 这些**不是**安全边界

把下面三条当安全控制来依赖是错的：

1. **`agentToolBlockShellGit` 是引导性防线，不是安全边界**（`packages/host/src/agent-tools.ts:371`；默认 `false`，见 `index.ts:345`）。它拦截 shell 里调 git 的形态，但多行脚本与启发式可绕过，也存在误报面。要真正禁止模型跑 git，请在宿主侧做工具权限裁剪，不要指望这个 guard。
2. **嵌套目录变更依赖兜底轮询，这与权限无关**（`packages/host/src/watcher.ts`）。宿主 `ctx.fs.watch` 对仓库根是 depth:0（平台硬限制），子目录内的改动只能由 `pollIntervalMs`（默认 60 s，`watcher.ts:85`）的轮询捕获。这是**可见性延迟**问题，不是访问控制机制——它既不能保证「改动立刻被发现」，也不构成任何审批。
3. **本插件不代理、不存储 git 凭证**。凭证解析完全交给本机 git 与其 credential helper：`GIT_TERMINAL_PROMPT=0` 只是让命令不在终端挂起等输入（`git-runner.ts:48`），私有远端在桌面环境首次 push/pull/fetch 时 Git Credential Manager 仍可能弹认证窗；无 helper 的环境直接得到 `git/auth-failed`（stderr 已脱敏）。同理，PR 功能依赖外部 `gh` CLI 及其登录态，插件不接管 gh 的认证。任何「已有 dsh 插件在，所以凭证是安全的」的推论都不成立。

另外如实登记两条边界：本插件对**远端仓库内容**没有任何审查能力（push 出去就是出去）；`force push` 会覆盖远端，其误用面由第 2.3 节的双闸承担，闸门不校验「被覆盖的那份历史是否还有人需要」。

## 4. 给使用者的最小风险建议

按有效性从高到低：

1. **用 `workspaceOverride` 钉死工作区**（配置入口见 `README.md` §3「Configure」；`Config` 全 32 键的权威归口是 `docs/capability-spec.md` §1.0.2「Host Config」——该节接口块展开 24 键，其余 8 键按该节末「配置面权威口径」注记指向 §1.9 / §1.10 的补录行）。这是最省心的隔离方式：解析链第 1 级先于会话校验，任何 sessionId 都只会解析到这个目录，作用域歧义从根上消失。同时注意——`autoFetch` 仅在 `workspaceOverride` 非空时运行，所以钉死之后 ahead/behind 才会自动刷新。
2. **不要把 `agentTools` 开到 `readwrite`，除非你信任该会话里的模型**。默认 `off`；只读排查用 `readonly`。需要模型改代码时，让它走 stage/commit 之外的人工确认路径。
3. **保留提交护栏**（默认开）。`guardSecretPatterns` 只能**追加**特征、叠在内置表上，不能替换内置表；不要用配置把 secret 类绕过——secret 类本来就是 `overridable: false`。注意自动提交的 secret 命中会撤销 **index 全部条目**（手工暂存的其他文件会一并退回 unstaged，见 `README.md` §4「Limits & non-goals」与 `docs/known-limitations.md` 第 18 条）。
4. **敏感场景把 `autoCommitMode` 设为 `off`**（默认即 `off`），避免回合结束自动落提交；`autoCommitMessage` 保持默认 `template`，否则每回合会多一次 LLM 调用。
5. **`autoBranchProtected` 收窄自动建分支的启用面**（默认 `main` / `master`），避免任务分支蔓延；已建的分支不会被自动删除，需要手动清理。
6. 生产部署前跑一次 `pnpm run verify:install`（两相）与 `pnpm run verify:load`，并把结果按 `docs/verification-log.md` §5 的实跑回填表登记——**未实跑的项不要当作已通过**。

## 5. 范围外

以下不属于本插件的安全职责，请不要按第 1 节报告：

- dsh 宿主自身的实现（网关、会话、subprocess 服务的漏洞）——请向 dsh 上游报告；
- 本机 git 配置与 credential helper 的行为；
- 你的远端托管平台（GitHub / GitLab / 自建）的访问控制；
- 由你自己在 profile 里放宽的配置（例如 `agentTools: readwrite`、`workspaceOverride` 指向包含敏感内容的仓库）所导致的结果——这类是部署选择，不是插件缺陷。
