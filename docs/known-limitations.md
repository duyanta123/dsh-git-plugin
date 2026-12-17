# 已知限制全量清单

本文件是「已知限制」的**唯一权威台账**，由 2026-12-16 版 README 的 §5「已知限制」原样平移而来；
现行门面的 §4「边界与不做」只保留用户最先会撞上的 8 条，完整清单在此。逐条保留**原有证据口径与实测日期**，
引用记号沿用原义——`spec §` = `docs/capability-spec.md`，`v3 §` / `方案 §` =
`docs/v3-implementation-plan.md`（V3 五批次施工方案，其 §N 指批次内小节），
`清单 N` = `docs/feature-checklist.md`。

条目数经 2026-12-17 逐条复核 = **18 条**顶级条目（旧文与旧记录里出现的「17 条」是计数偏差，不是漏项）。
凡标 **〔main，未发布〕** 的描述位于
`main`、**不在**已发布的 npm `dsh-gitkit@0.5.0`（tag `v0.5.0` = commit `92ec268`）里。

---

1. **嵌套目录变更的角标刷新最迟 60 秒**：宿主 `ctx.fs.watch` 对仓库根是 depth:0（硬限制，
   spec §2.2）——子目录内文件的改动不产生 fs 事件，后台自动刷新回落到兜底轮询
   （`pollIntervalMs`，默认 60_000，`packages/host/src/watcher.ts:85` 的 `DEFAULT_POLL_INTERVAL_MS`）。顶层文件与
   `.git/index`/`.git/HEAD` 变更仍是准实时（150ms 防抖）。写操作（stage/commit 等）走写后失效，不受此限。
   0.5.0 迭代新增两条即时刷新途径〔main，未发布〕：变更面板底部「刷新」按钮（R5 manual），以及窗口重新聚焦 /
   页面恢复可见时去抖后对在池会话统一发 R5 manual 刷新——后台自动刷新仍受 depth:0 限制，不改宿主轮询成本。

2. **GCM（Git Credential Manager）提示**：网络命令带 `GIT_TERMINAL_PROMPT=0`
   （`packages/host/src/git-runner.ts:48`）——不会在终端挂起等输入。桌面环境首次
   push/pull/fetch 私有远端时，Git Credential Manager 可能弹出认证窗口，**在弹窗里完成认证即可**；
   无 GCM 的环境直接得到 `git/auth-failed` 域错误（stderr 已脱敏，`packages/host/src/error-codes.ts:86`）。
   PR 功能（创建 PR / 分支关联查询）依赖 **GitHub CLI（gh）**：未安装或未完成
   `gh auth login` 时返回 `git/pr-tool-missing` 可读降级文案；gh 触发的认证提示面
   与 GCM 同类——按提示完成认证即可。

3. **AI 提交信息需配置 LLM 路由**：未配置 `llmProvider`/`llmModel`（且会话无模型捕获）时，
   `git/generateCommitMessage` 返回 `git/llm-route-unresolved`——端点已服务，属确定性域错误。
   AI 生成 PR 描述（`generatePrDescription`，批次四）走同一路由，限制相同。

4. **事件传输 = `followStatus` 流 + 写后失效**：dsh 对出树插件无事件广播（spec §②），状态经 typert stream 推送
   （`.git/index` / `.git/HEAD` / 仓库根 depth 0 的 fs watch + 150ms 防抖 + ≤60s 兜底轮询）——嵌套目录下的改动
   只能由兜底轮询捕获。

5. **多 session 单仓库口径与写保护**：0.5.0 起读写同源——每个请求显式携带会话作用域（wire `gitRepoScopeId` → ScopeResolver 解析），状态面按会话分片、面板跟随在屏会话；写作用域缺失或不可解析时 fail-closed 拒绝（工具无 agent 上下文 ⇒ `git/scope-required` no-session-context；会话/目录不可解析 ⇒ `git/scope-unavailable`）。原 0.4.1 Phase 0 的进程级写守卫（`writeGuard`）已删除——逐请求 scope 下无歧义可守，保留会误拒多会话写。`autoFetch` 仍在 override 空时暂停（按活跃会话重设计归 Phase 3）。子模块仓库不展开。

6. **命令面板/全局快捷键**（清单 51）：**已交付客户端半**——'/' 菜单贡献「打开变更面板」「提交图」
   （纯 UI 动作，`ctx.commandUi.register`）+ 全局快捷键 `Ctrl/Cmd+Shift+E` / `Ctrl/Cmd+Shift+G`
   （`ctx.shortcuts.register`；可在 dsh 设置 → 快捷键改键，命令自动进快捷键参考页）。仍存的限制：
   提交/推送/拉取/获取/切换分支/stash 等**写动作未进 '/' 命令面板**（宿主命令注册面未落地，
   入口仍为 header 菜单与各 tab）；dsh 无 VS Code 式「全局命令面板」产品面，最接近的可搜索面是
   快捷键参考页（只查/改键，不执行）；桌面原生菜单为固定模板，不挂第三方命令。

7. **push 真实凭证/网络失败未自动化**：sync 测试用本地 bare 远端 + stderr 分类器夹具覆盖
   （无凭证管理器，可离线确定）；真实网络路径靠 verify:load 的人工走查。

8. **冲突面板的部分失败仅以错误条呈现**：面板逐文件提交解决/标记请求（v3 §3.7 单文件面）
   ——resolve/mark 中途失败时已成功项不回滚（git 级别也难回滚），已成功清单随
   `git/git-error` details.resolved 如实分列（wire 面；v3 §3.10 与 conflicts.spec 真仓断言）。
   UI 无「部分成功」计数文案：面板单文件提交下该文案不可达，评审定案随死代码移除
   （conflict.partial 键与 partialResolveView 已删，locales.spec 死键断言锁定）。

9. **merge/rebase 从严档——工作区必须干净**：分支合并（branchMerge）与变基（rebase）
   要求 fresh status **四组全空**（staged/unstaged/untracked/conflicted——`snapshot.clean`，
   `packages/host/src/merge-rebase.ts:226-232`），任意非空即拒 `git/dirty-worktree`
   （details 带四组路径计数）。这比 git 原生「允许部分脏合并」**更严**（插件口径：干净
   工作区的合并/变基才可预测，方案 §4.9 如实登记的口径争议项）——遇拒可先在 stash 面板
   一键暂存（V2 面板直达）再操作。

10. **Agent 工具面（`agentTools`，默认 off）**：dsh 挂载 tools 服务时可按档位向模型注册
    11 个 `git_*` 工具（readonly 8 + readwrite 增 stage/unstage/commit；merge/rebase/
    cherry-pick/reset 等高危写**不进白名单**——模型直接改写历史的口子不开，v3 §5.4）。
    三条如实口径（v3 §5.3/§5.4/§5.10 义务行）：
    ① `agentToolBlockShellGit` 的 shell+git guard 是**引导性防线非安全边界**——多行脚本
    与启发式可绕过、误报面如实存在，不得当安全隔离用（默认关）；
    ② **工具面降级**：dsh-tools 未挂载 ⇒ 静默不注册（宽限期单次 log），`agentToolsStatus()`
    的 `toolsFaceAvailable` 可查（观测锚，REMOTE_METHODS 51 号）；
    ③ model-facing 工具描述为**固定英文串**（模型面非 UI 面）——不进 locale 词典、不受
    `check:locale` 约束。

11. **归因徽标是近似判定（v3 §6.9，[40] 消费式固有边界）**：徽标语义 =「该回合内被改动」
    ——回合内用户与 agent 交替编辑无法区分（快照是 turn 级）；mixed = 文件 mtime 晚于最近
    命中回合的 endedAt 的近似判定；被恢复过的文件之后 mtime 更新 ⇒ 会归为 mixed。unknown =
    宿主重启前/服务未挂载的回合无记录（徽标 tooltip 明示，不冒充任何态）。归因记录与检查点
    摘要同在 Host 内存（DE=A）——Session 处置/宿主重启即失（`checkpoints.ts` 文件头如实）：
    重启后时间线清空、归因落 unknown，不伪造历史。

12. **检查点恢复（restore）的位置与 mode 近似（v3 §6.3，checkpoints.ts 文件头如实）**：
    恢复走 `git apply -R` 反向应用 diff hunks——零上下文 hunk 按行号定位，回合后的并发编辑
    若只增删了目标区间之后的行，patch 仍按原行号应用（恢复的是该回合自身的改动，回合后
    追加的行保留）；恢复新建/删除文件时 mode 钉死 `100644`——可执行位与符号链接恢复后
    失真（checkpoint-face 不携带 mode 信息，消费式固有近似）。

13. **检查点摘要 500 文件封顶对恢复的影响（v3 §6.9）**：workspace-changes 的 summary.files
    受 recorder maxFiles 封顶（默认 500，total 仍计全量，时间线显示「共 N 文件」口径）。
    封顶记录上「恢复此回合」**fail-closed**（`git/checkpoint-unavailable` 零命令——全量恢复
    会静默欠恢复，文案给出 N/M 与补救路径）；显式点名恢复只能选清单内文件（封顶截去的文件
    无法寻址）；多会话并发下 diff/restore 带 sessionId 判别（wire 可选项，client 回传当前
    会话 id——seq 是会话内序号，裸 seq 碰撞仍歧义硬拒）。

14. **workspace-changes 未挂载的部署降级（v3 §6.2 可选切片口径）**：时间线只依赖事件流照常
    构建，摘要不可用——`checkpointList` 条目的 `summary` 为 null（诚实呈现）、
    `checkpointDiff`/`checkpointRestore` 落 `git/checkpoint-unavailable` 硬拒
    （`checkpoints.ts:184/193/221/266`——消费点经 face 逐次现读，不伪造数据）。

15. **自动化无 UI 报错通道（v3 §7.3 设计口径）**：auto-commit/auto-branch 失败不投 UI
    （无事件通道下的诚实口径）——结果经 `automationStatus()` 的 lastActions 环（20 条）与
    `auditLog` 双路可查，状态刷新照常走写后失效/轮询。

16. **autoCommitMessage='ai' 的每回合一 LLM 调用**：completed turn 一次 message-gen 路由；
    未配置 LLM 路由或生成失败 ⇒ 回落模板（不阻断自动提交）。成本/时延敏感部署用默认
    `template`（零 LLM 调用）。

17. **auto-branch 分支蔓延**：每个符合条件的新会话建一支 `autoBranchPrefix+短id` 任务分支
    （不会自动删除）——配合 `autoBranchProtected` 收窄启用面 + 手动清理（分支删除 UI 已有）。

18. **自动提交的 secret 命中 = `git reset` 全撤销 staged**：护栏硬阻断（不可豁免）会撤销
    **index 全部条目**——若用户此前手工暂存了其他文件，会连带退回 unstaged（worktree 内容
    原样保留，方案 DD=A 原文语义，如实告知）；敏感场景建议 `autoCommitMode: off` 或先清
    护栏命中项。

---

## 非目标（明确不做的事）

- **不改写历史的自动化**：merge/rebase/cherry-pick/reset 不进 Agent 工具白名单（见第 10 条）；
  高危写（force push、`-D` 强删、reset 硬档、stash drop、worktree 强制移除、checkpoint restore）
  一律 UI danger 确认 + host `acknowledged` 双闸。
- **不做进程级/全局仓库记忆**：0.5.0 起 host 不持有任何跨会话状态，一切读写按请求作用域解析
  （见第 5 条）；无 `process.cwd` 兜底，也绝不回落到别的会话。
- **不做宿主内嵌终端 / 任意 git 命令透传**：能力面是结构化 RPC（56 方法），不是 shell。
- **不接管宿主凭证**：凭证走系统 Git Credential Manager / `gh auth login`（见第 2 条）。

## 相关文档

- 门面摘要：`README.md` §4 / `README.zh-CN.md` §4
- 接口与配置权威：`docs/capability-spec.md`
- 实跑与验收记录：`docs/verification-log.md`
- 宿主兼容与发布锚定：`docs/host-compatibility.md`
