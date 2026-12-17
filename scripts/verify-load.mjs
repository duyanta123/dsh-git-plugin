#!/usr/bin/env node
/**
 * verify-load.mjs — 真实 dsh 宿主装载验证（runbook §5 作业单的自包含版）。
 *
 * 依据 research/notes/real-host-install-startup-test.md（任务口径的
 * host-debug-runbook.md 不存在 —— map ⑧.1，本脚本按其正对本 runbook 的第⑤节施工）：
 *   ① 隔离 DSH_HOME（mktemp），`dsh plugin --profile <dbg> add file:<packages/host>` 安装单包
 *      dsh-gitkit（host + client 同包；通道 A 生产形态，file: 零下载）；
 *   ② 启动真实 web 宿主 `node --import tsx/esm apps/cli/src/bin.ts web --no-open --port 0`
 *      （runbook §2.1 实测命令；--port 0 = 随机，runbook §2.2）；
 *   ③ 断言：
 *      A. 安装 exit 0 且 profile package.json 记入 dependencies（且无已退役的 dsh-gitkit-ui）；
 *      B. boot 日志打印 `dsh web: http://…/?token=…`，且无 "did not activate" / "failed to import"；
 *      C. client 半进入 `window.__DSH_BOOT__` 花名册（entry id = 包名，
 *         packages/client/modules/src/client/manifest.ts:52-54），其 url 服务出的 bundle
 *         含闭包工厂标记、按钮注册代码与生成的 remote 描述符（#git/ping、#git/identity）；
 *      D. ping RPC 往返：POST /api/git/ping（API 操作员 cookie 经 /connect?token=
 *         换取 —— packages/client/connection/src/index.ts:160-166、browser-auth.ts:308-351；
 *         线格式照 packages/client/connection/src/client/rpc.ts:41-56）返回
 *         {ok:true, gitVersion:"git version …", protocolVersion:1}（协议版本供 client
 *         判定宿主是否仍缓存旧 Typert 描述符）；
 *      E. identity RPC 往返（remote 地基模块）：profile 层 cordis.patch.yml 把
 *         `workspaceOverride` 钉到临时真仓库 → `git/identity` 返回该仓库本地
 *         user.name/email（world 重读比对）、workspace/workspaceSource 字段；
 *         0.5.0 会话级作用域（计划 v3 §3.2/§3.3）：首参 `gitRepoScope` 经 typert
 *         lookup 过线（wire 名 `gitRepoScopeId`），次参改名 `identityScope`。
 *         全链 scope 首参方法统一经 `gitRpc()` 注入 `gitRepoScopeId`——override
 *         钉死 ⇒ ScopeResolver 规则 1 先于会话校验，任何 sessionId 都解析到夹具仓库。
 *      F. strict 注册判别 + wire 参数面（§⑧-2 动态安装链路；0.5.0 重做）：生成产物
 *         lib/typert.host.js 经 typert-loader 自动注册后——① 非字符串
 *         `gitRepoScopeId` 被 strict codec 在网关拒绝为 `gateway/input-invalid`
 *         （SRC 反射兜底下会放行到方法内 → git/git-error，gateway/src/index.ts decode
 *         分支）——以此证明生成产物经 file: 安装在真宿主动态注册成功；② 旧客户端
 *         （缺 `gitRepoScopeId`）与退役参数名（`scope`）一律 `gateway/arguments-invalid`
 *         （lookup id 永不可省略——gateway assertExactArguments 实读）；③ `git/diff`
 *         的 `diffScope` 改名参数真往返（world 造 untracked 改动 → files 路径对照）。
 *      G. 反向：POST /api/git/<未知端点> 返回 ok:false + gateway/invocation-unavailable
 *         （packages/api/gateway/src/index.ts:908-910），证明派发层真实解析了 git 命名空间。
 *      H. client 地基模块：bundle 内联装配骨架与状态源数据面——GitHeaderButton 注册
 *         id（dsh-plugin.git.header）、两个右栏 tab kind、生成的 git/status 与
 *         git/followStatus 描述符、基线 store 引擎的注入 require、zh 词典词条；并跑
 *         `git/status` RPC 往返（夹具仓库钉死 workspaceOverride）断言 unborn 快照
 *         （[清单 64]）与 repoRoot 投影。
 *      I. F 变更面板模块：bundle 内联变更审查 tab body——会话域地址前缀
 *         （dsh-resource://git-changes/session/）、keyed 注册 key（dsh-plugin.git.changes）、
 *         变更卡片/diff 视图 data 锚、ui-primitives 基线 require（useCodeHighlighter）、
 *         changes/diff 词典词条。
 *      J. ④-K 提交对话框模块：bundle 内联提交对话框——样式注入器标记（data-plugin-css，
 *         P2 样式管线）、对话框 children 包裹层 data 锚（data-git-commit-dialog）、
 *         消息编辑器锚、aria-keyshortcuts 快捷键组、commit.* 词典词条（AI 生成/修订/
 *         提交并推送）、生成的 git/commit、git/push、git/generateCommitMessage 描述符；
 *      K. 提交链路 RPC 往返（M11 全断言的闭环半）：workspaceOverride 钉住的夹具仓库
 *         **带一笔种子提交**（分支字段全量可断言）→ git/status 返回 ok:true（ready，
 *         即 host StatusEngine availability='ready' 的 wire 投影——wire 形状是裸
 *         GitStatusSnapshot，无 {kind} 包装，见文件头注记）与分支字段（name/oid/
 *         abbrevOid/upstream/ahead/behind/detached/unborn）→ git/stage + git/status
 *         （staged=1/clean=false）→ git/generateCommitMessage 负往返（无路由 ⇒
 *         git/llm-route-unresolved，端点已服务的域错误路径）→ git/commit 成功且
 *         **world 重读**（execFileSync git log -1 比对 oid/subject）→ git/status
 *         （oid 前进、clean 回真）→ git/commit 空 staged ⇒ git/nothing-staged
 *         （[清单 11] 守卫的真实宿主面）→ git/log({limit:1}) 返回新 HEAD（amend
 *         预填数据面）。
 *      L. v2 批次一 refs 管理面九方法各一条真宿主 RPC 往返（docs/v2-implementation-plan.md
 *         §3.7「verify-load 断言面扩展」硬前提——断言链 A–K 不自动覆盖新方法，漏扩 =
 *         本批端到端零覆盖）：remoteList（夹具仓库补 origin 指向姊妹 bare）→
 *         branchCreate（world 重读 refs/heads）→ branchCreate 重名 ⇒ git/branch-exists →
 *         worktreeAdd（姊妹目录 newBranch；world 重读新 worktree 的 HEAD 符号引用）→
 *         worktreeList（含主仓 + 新 worktree 两条目）→ branchSwitch（world 重读
 *         symbolic-ref HEAD）→ tagCreate（annotated；world 重读 cat-file -t = tag）→
 *         tagCreate 重名 ⇒ git/tag-exists → branchSwitch 回 main → branchDelete（-d，
 *         wasMerged=true；world 重读 ref 消失）→ branchDelete 再删 ⇒ git/branch-not-found →
 *         tagDelete（world 重读 tag 消失）→ tagDelete 再删 ⇒ git/tag-not-found →
 *         git/push force 无 acknowledged ⇒ git/bad-request 'force-unacknowledged'
 *         （[清单 27] 双闸 host 半的真宿主面）→ worktreeRemove（world 重读目录消失 +
 *         list 回落单条目）→ worktreeRemove 再删 ⇒ git/worktree-failed。
 *      M. v2 批次二历史面六方法各一条真宿主 RPC 往返（docs/v2-implementation-plan.md
 *         §4.7「verify-load 断言面扩展」硬前提——断言链 A–L 不自动覆盖新方法，漏扩 =
 *         本批端到端零覆盖）：blame（world re-read `git blame --porcelain` 首段 oid
 *         对照）→ compareBranches（world 建分支 + 提交后 ahead/behind 计数与列表、
 *         mergeBase 对照 git merge-base）→ reset 三档（soft/hard/mixed 各自 world 重读
 *         HEAD/staged/工作区）→ reset hard 无 acknowledged ⇒ git/bad-request
 *         'unacknowledged'（零命令）→ cherryPick 冲突 ⇒ git/merge-conflict 真宿主形状
 *         （details.op='cherry-pick'、conflicted == world diff-filter=U、abortable）+
 *         CHERRY_PICK_HEAD 在场 ⇒ git/operation-in-progress（cherryPick/reset 叠加皆
 *         拒）→ abortOperation（world 重读 HEAD/中间态/工作区复原；再 abort 幂等
 *         null）→ cherryPick 成功路径（world HEAD 前进）→ revert 成功（world 文件消失）
 *         → 空 revert ⇒ git-error op 'revert'。
 *         **批次三硬前提（plan §5.7）**：stashPop 落地时本断言面必须随之扩展——
 *         stashPop 冲突断言 `git/merge-conflict` 真宿主形状（op 'stash-pop'，该码
 *         注册于批次二 §4.4；§8 D9 对调时随移）+ stashPush/List/Pop/Drop 各一条往返，
 *         否则批次三新方法端到端零覆盖（§3.8 注同款纪律）。
 *      N. v2 批次三提交链路与护栏七方法各一条真宿主 RPC 往返（docs/v2-implementation-plan.md
 *         §5.7「verify-load 断言面扩展」硬前提——断言链 A–M 不自动覆盖新方法，漏扩 =
 *         本批端到端零覆盖）：commit 链路断言 `CommitResult.process` 字段（K 段）→
 *         stagePatch（world 重读 staged diff 只含选中 hunk）→ scanStaged 密钥样例
 *         （blocked + redactedMatch 无明文断言）→ commit 密钥硬阻断 ⇒ git/commit-blocked
 *         overridable:false（D5=A，world 零提交）→ repoDiagnostics（autocrlf=fixture
 *         钉死值 + 抽样计数形状）→ stashPush（D4=B 缺省含 untracked；world 重读 stash
 *         与干净工作区）→ stashList（index/oid world 对照）→ stashPop（内容恢复、stash
 *         清空）→ stashPop 冲突 ⇒ git/merge-conflict（op 'stash-pop'、conflicted 与
 *         world diff-filter=U 一致、**stash 未丢**）→ stashDrop 无 acknowledged ⇒
 *         git/bad-request 'unacknowledged'（零命令）→ stashDrop（acknowledged；world
 *         重读 stash 清空）→ stashDrop 再删 ⇒ git/stash-not-found。
 *      O. v2 批次四体验集成六方法各一条真宿主断言（docs/v2-implementation-plan.md
 *         §6.7「verify-load 断言面扩展」硬前提——断言链 A–N 不自动覆盖新方法，漏扩 =
 *         本批端到端零覆盖；**createPr/prForBranch 只断负路径**——评审定案 §6.7/§6.10：
 *         真宿主进程无 face 注入通道，Config 是唯一可编程面，profile 补丁设
 *         `ghCommand` 指向解析不到的固件名 ⇒ git/pr-tool-missing；真 gh 正路径会创建
 *         真实 PR 且需网络凭证，不进任何自动门禁）：
 *         initRepository 负路径（profile 钉死的 workspaceOverride 已是仓库 ⇒
 *         git/init-failed reason='already-a-repository'——正路径由 admin-repo.spec.ts
 *         真临时目录承载；单宿主单 Config 无法在本列给出非仓库工作区）→
 *         submoduleStatus 正路径（world 侧 push main 到姊妹 bare + `git submodule add`
 *         ——protocol.file.allow=always；RPC 列 1 条 clean，oid/recordedOid 与 world
 *         `git -C sub rev-parse HEAD` / `git ls-files -s` 对照）→ auditLog 正路径
 *         （A–N 链全部写操作的环内记录：newest-first 时序、含 stage/commit/stashDrop
 *         等已知 op、失败出口 ok:false+code 在环（§6.5 双出口）、字段形状、**summary
 *         不含 commit message 正文与文件内容的负断言**、since 过滤）→
 *         generatePrDescription 负路径（无 LLM 路由 ⇒ git/llm-route-unresolved，同
 *         generateCommitMessage 既有负往返形态）→ createPr 双负路径（无 acknowledged
 *         ⇒ git/bad-request 'unacknowledged' 零命令；ghCommand 固件名 ⇒
 *         git/pr-tool-missing details.tool=gh）→ prForBranch 负路径（ghCommand 固件名
 *         ⇒ git/pr-tool-missing；成功/null 降级形状由 pr.spec transport 切片单测承载）。
 *      P. v3 批次一冲突解决面三方法各一条真宿主断言（docs/v3-implementation-plan.md
 *         §3.8「verify-load 断言面扩展」硬前提——断言链 A–O 不自动覆盖新方法，漏扩 =
 *         本批端到端零覆盖；§3.9 门禁 = 四件套 + 本脚本，本链先扩再跑）：
 *         cherry-pick 冲突中间态（world 夹具 cf.txt 双改 + RPC cherryPick ⇒
 *         git/merge-conflict，同 M-4 形态）→ operationContinue 负路径（unmerged 未解
 *         ⇒ git/bad-request 'conflicts-remaining'，零命令）→ conflictList 真宿主形状
 *         （conflicts[0] = {path,code:'UU',kind:'modified',oursExists,theirsExists} +
 *         operation='cherry-pick' + abortable，路径集 == world diff-filter=U）→
 *         conflictResolve（theirs；world 重读 unmerged 清空 + index 落对方侧内容）+
 *         git/status.conflicted 空 → operationContinue 正路径（done:true；world 重读
 *         HEAD 前进为被摘提交、CHERRY_PICK_HEAD 清空、工作区干净——GIT_EDITOR=true
 *         防编辑器挂起的真宿主面）。
 *      Q. v3 批次二 merge/rebase 两方法各一条真宿主断言 + 两负路径（docs/v3-implementation-plan.md
 *         §4.7「verify-load 断言面扩展」硬前提——断言链 A–P 不自动覆盖新方法，漏扩 =
 *         本批端到端零覆盖；§4.8 门禁 = 批次一同款四件套 + 本脚本，本链先扩再跑）：
 *         branchMerge 正路径（ff-only 可 ff 合并 verify-ff 分支——fastForward=true、
 *         newOid=目标 oid、world 重读 HEAD=verify-ff、rev-list --parents 无合并提交）→
 *         branchMerge 负路径 dirty（untracked 在场 ⇒ git/dirty-worktree pathCount≥1，
 *         零命令）→ branchMerge 冲突（no-ff 双改 seed.md ⇒ git/merge-conflict
 *         op='merge'、conflicted == world diff-filter=U、abortable）→ rebase 负路径
 *         operation-in-progress（MERGE_HEAD 在场 ⇒ git/operation-in-progress op='merge'，
 *         零命令、无 rebase 目录）→ abortOperation（aborted='merge'；world 重读 HEAD
 *         回原、MERGE_HEAD 清空、干净）→ rebase 正路径（线性三提交 verify-rb 变基到
 *         main——done=true、world 重读 rev-list --count main..verify-rb=3、merge-base
 *         =main tip、subjects 顺序、文件内容）→ rebase up-to-date 幂等（再 rebase ⇒
 *         done=true、HEAD 不动）。
 *      R. v3 批次三 Agent 工具面两相断言（docs/v3-implementation-plan.md §5.8「verify-load
 *         断言面扩展」硬前提——断言链 A–Q 不自动覆盖新面，漏扩 = 本批端到端零覆盖；
 *         断言形态按批次三 spike verifyForm 定案：挂载 ⇒ toolsFaceAvailable=true +
 *         registered 白名单面断言，未挂载 ⇒ WARN 登记 + 降级一致性断言，绝不 fail）：
 *         第一相（默认 off 档、主断言链宿主上）——ping 后 agentToolsStatus 形状
 *         （ok:true + mode='off' + registered 深等 [] + toolsFaceAvailable boolean，
 *         false ⇒ WARN）+ client bundle 内联 git/agentToolsStatus 生成描述符锚；
 *         第二相（主链收口后）——taskkill 停第一相宿主 → profile 补丁 config 块内
 *         追加 agentTools: 'readonly'（脚本自撰 ghCommand 行之后）→ 同 profile 重启
 *         宿主 → 重换 cookie → agentToolsStatus：mode='readonly'（Config plumb-through
 *         真宿主面），toolsFaceAvailable=true ⇒ registered 深等 readonly 8 工具名
 *         （§5.4 表、注册序）；false ⇒ WARN + registered=[] 降级一致性。两相共用
 *         profile 与夹具仓库（第二相只读观测，零 repo 交互）。
 *      S. v3 批次四检查点/归因三断言 + client bundle 描述符锚（docs/v3-implementation-plan.md
 *         §6.7「verify-load 断言面扩展」硬前提——断言链 A–R 不自动覆盖新面，漏扩 =
 *         本批端到端零覆盖；§6.8 门禁 = 批次一同款四件套 + 本脚本，本链先扩再跑）：
 *         checkpointList（真宿主一回合后 entries≥1——本链为裸 RPC 驱动、不开真实聊天
 *         回合 ⇒ entries=0 时降级 WARN 登记（agentToolsStatus R 相先例，绝不 fail；
 *         entries≥1 时走严格形状断言 sessionId/seq/turn/endedAt/summary 投影））→
 *         checkpointDiff 负路径（环外 seq ⇒ git/checkpoint-unavailable details.seq 回带）→
 *         attributionGet 形状（entries 数组 + path/turns/attribution 四态词汇）。
 *      T. v3 批次五自动化两相断言 + client bundle 描述符锚（docs/v3-implementation-plan.md
 *         §7.6「verify-load 断言面扩展」）：第一相——automationStatus off 档形状
 *         （autoCommitMode/autoBranchMode 深等 'off' + lastActions 深等 []——off 全程
 *         零动作的端到端面）；第二相——profile 补丁追加 autoCommitMode='turn-end' +
 *         autoBranchMode='session-start'（与 agentTools:'readonly' 同一次重启）⇒
 *         automationStatus 双 mode plumb-through 断言；「开启 + 夹具 turn 完成 ⇒ 新提交」
 *         断言按 §7.6 预案降级 status-only + 人工走查登记（本链无可编程的起一回合面，
 *         completed turn 无法产生——WARN 如实，不硬凑；lastActions 意外非空时升级为
 *         严格条目形状 + 夹具仓 trailer 提交 world 重读）。
 *      U. 0.5.0 流面（计划 v3 §7.3/§8）：`git/followStatus` 经真载波往返——`/connect`
 *         换一次性 API 操作员 cookie → `new WebSocket(ws://…/api/remote.mux,
 *         { headers: { cookie } })` → `open` 帧带 `{args:{gitRepoScopeId}}` → 首帧
 *         `reason='initial'` → 上行 `{type:'refresh'}` → `reason='manual'` 帧 →
 *         `cancel` + 关流（关流即销毁该 API peer——一次性 cookie 语义实读）。
 *         载波能力：全局 WebSocket 的 `headers` 选项（Node ≥24 实测支持）由本机
 *         能力探针判定，不支持时降级 WARN 登记（绝不把未跑的流面记为通过）——
 *         整体 outcome 记 `PASS-DEGRADED`（RESULT 行带 `stream=NOT-RUN`）、默认
 *         exit 1，仅 DSH_VERIFY_ALLOW_SKIP=1 时 exit 0，永不记 PASS。
 *      V. 0.5.0 作用域拒绝面（计划 v3 §3.1 规则 5 / §7.3）：第三相宿主——profile 补丁
 *         删去 `workspaceOverride`（回到自动解析）→ 合成 sessionId 无目录 ⇒ 读
 *         （git/status）与写（git/stage）皆 `git/scope-unavailable` 且
 *         `details.sessionId` 回带；写尝试**零审计入环**（方法体未进入——解析发生在
 *         gateway lookup）；豁免方法（git/ping）仍服务。
 *
 *   ④ 结束清理：taskkill 宿主进程树 + 删临时 DSH_HOME（runbook §6.9 清理纪律）。
 *
 * 退出码纪律（P3 门禁矩阵）：全部断言通过 = 0；任何一步失败 = 1（打印宿主输出尾部
 * 诊断）；npm 列 skip（npm-cli.js 缺失 / npm view|install 失败）= 2，设
 * DSH_VERIFY_ALLOW_SKIP=1 时 exit 0 但 RESULT 行 outcome=SKIPPED-ALLOWED（永不把
 * skip 记 pass）；DSH_SPEC 低于本包 `engines.dsh` 下限 = outcome=SKIPPED-ENGINES-FLOOR
 * 且 exit 0（不安装不启动，永不记 pass，DSH_VERIFY_ALLOW_SKIP 不适用）；DSH_SPEC 未钉
 * 精确版本（dist-tag/区间/无版本，装前无法判定下限）= outcome=SKIPPED-FLOOR-UNVERIFIED
 * 且 exit 0（同上 fail-closed）。每列结束打印 RESULT 行。
 *
 * 列矩阵（列解析与发布形态安装见 ./verify-target.mjs，报告 §2.3）：缺省 = dev-tree 列
 * （与上列 ①-④ 行为逐位一致，断言面全严格）；`DSH_SPEC=@deepseek-ai/dsh@<ver>` = npm 列
 * （npm view 探活 + npm i --prefix <tmp>，装后裸 node lib/bin.js 启动；boot 行 /
 * 激活 marker / dump-config 无层标签断言——本脚本本无层标签断言——按列放宽，marker
 * 降级 'GitService active' 子串 + WARN）；DSH_SPEC 低于本包 `engines.dsh` 下限
 * （0.5.0 起两条 NEGATIVE_SPECS 0.1.7-rc.2 / 0.2.1-rc.2 均在此闸内）= SKIPPED-ENGINES-FLOOR
 * （不安装不启动，exit 0）；观测列（KNOWN-UNSUPPORTED exit 0 纯记录式 / PASS-UNEXPECTED
 * exit 1 双结局合法）保留给 ≥ 下限的已知不支持形态；`DSH_BIN=<pkgRoot>/lib/bin.js` =
 * 现成可执行列。strict typert 注册
 * 断言（⑤-F）按列 flag target.strictTypert（矩阵列默认 true——0.2.1-rc.5 的 typert
 * loader src 与 HEAD 零 diff 普查实证；首跑 fail 的处置是该列置 false 并记录，
 * 非全局放宽）。
 *
 * 注记（ask ④ 口径与 wire 实形的差异，不硬凑）：ask 写「status() 断言 {kind:'ready'}」，
 * 但 wire 上 git/status 返回裸 GitStatusSnapshot（packages/host/src/types.ts:89 无 kind
 * 字段；{kind} 形状只存在于 followStatus 帧 GitStatusFrame.kind='status' 与 host 引擎
 * 内部 StatusAvailability 'ready'，status.ts:50）。本脚本按实形断言 ok:true + 全量
 * 快照字段，语义等价（仓库就绪 + 分支字段），差异已记 ModuleResult openIssues。
 */
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  EXIT_FAIL,
  EXIT_PASS,
  SkipError,
  applySkipDiscipline,
  bootLineMatch,
  npmInstallToPrefix,
  resolveTarget,
} from './verify-target.mjs'
import {
  assert,
  exchangeTokenForCookie,
  extractJsonAfter,
  killTree,
  rpcCall,
  tail,
  tokenQueryCookie,
} from './verify-rpc.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(here, '..')
// 列解析（P3 §2.3）：模块顶层同步、零网络；缺省 = dev-tree 列（env DSH_TREE 可改指向）。
const target = resolveTarget()
const PROFILE = 'dshgit-verify'
const BOOT_TIMEOUT_MS = 180_000
const INSTALL_TIMEOUT_MS = 300_000

const step = (message) => console.log(`[verify] ${message}`)
const fail = (message) => {
  console.error(`[verify] FAIL: ${message}`)
}

/**
 * 0.5.0 会话级作用域（计划 v3 §3.2）：verify 链的合成会话身份。profile 补丁钉死
 * `workspaceOverride` ⇒ ScopeResolver 规则 1 先于会话校验，任何 sessionId 都解析到
 * 夹具仓库——合成 id 即可（第三相 V 删去 override 后，同一 id 即无目录 ⇒ 拒绝面）。
 */
const VERIFY_SESSION_ID = 'verify-session'
/** 六个豁免方法（无 scope 首参；index.ts REMOTE_METHODS 注记同源）。 */
const SCOPE_EXEMPT_ENDPOINTS = new Set([
  'git/ping',
  'git/agentToolsStatus',
  'git/auditLog',
  'git/automationStatus',
  'git/checkpointList',
  'git/checkpointDiff',
])
/** scope 首参方法的统一 RPC 入口：非豁免端点注入 `gitRepoScopeId`（显式传入者覆盖）。 */
function gitRpc(origin, cookie, endpoint, args = {}) {
  return rpcCall(origin, cookie, endpoint, SCOPE_EXEMPT_ENDPOINTS.has(endpoint)
    ? args
    : { gitRepoScopeId: VERIFY_SESSION_ID, ...args })
}

/**
 * 全局 WebSocket 的 `headers` 选项能力探针（回环 HTTP 升级：服务端记录收到的
 * cookie 头即判定支持）。流面断言依赖它把一次性 API 操作员 cookie 带上升级请求；
 * 不支持的运行时（如把第二参当 `protocols` 的旧载波）降级 WARN，绝不假装跑过。
 */
function webSocketSupportsHeaders() {
  return new Promise((resolveProbe) => {
    const server = createServer()
    let settled = false
    const settle = (value) => {
      if (settled) return
      settled = true
      server.close()
      resolveProbe(value)
    }
    server.on('upgrade', (request, socket) => {
      socket.destroy()
      settle(request.headers.cookie === 'dsh-verify-probe')
    })
    server.on('error', () => { settle(false) })
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      try {
        const probe = new WebSocket(`ws://127.0.0.1:${port}/probe`, { headers: { cookie: 'dsh-verify-probe' } })
        probe.addEventListener('error', () => { /* 服务端 destroy——upgrade 事件已判定 */ })
        probe.addEventListener('open', () => { probe.close() })
      } catch {
        settle(false)
      }
    })
    setTimeout(() => { settle(false) }, 5_000).unref()
  })
}

// assert / killTree / tail / extractJsonAfter / rpcCall / tokenQueryCookie /
// exchangeTokenForCookie 收口至 ./verify-rpc.mjs（verify 系公共助手单源；本脚本为
// load 列语义——无信号 fetch，extractJsonAfter 缺失消息 'not found'，cookie 助手的
// step 行经本模块 step 落 '[verify]' 前缀）。

/** spawn once, capture output, enforce a timeout, kill the tree on timeout.
 *  shell 透传与 install 同构（本脚本现无 shell 调用点，保留同形签名）；spawn 失败
 *  （ENOENT 等）会触发 child 'error' 事件：run() 此前无监听器（报告 §2.3 备注级
 *  修订）——现显式兜底，与 DSH_BIN 列的存在性断言构成两道防线。 */
function run(cmd, args, { cwd, env, timeoutMs, shell }) {
  return new Promise((resolveRun) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], shell })
    let out = ''
    const collect = (chunk) => { out += chunk.toString('utf8') }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    const timer = setTimeout(() => {
      killTree(child.pid)
      resolveRun({ code: -1, out: `${out}\n[verify] process timed out after ${timeoutMs}ms` })
    }, timeoutMs)
    child.on('error', (error) => {
      clearTimeout(timer)
      resolveRun({ code: -1, out: `${out}\n[verify] spawn failed: ${error?.message ?? error}` })
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      resolveRun({ code: code ?? -1, out })
    })
  })
}

// killTree（Windows 进程树 taskkill，runbook §6.9）收口至 ./verify-rpc.mjs。

/** Spawn the dsh web host once（R 断言两相复用）；output 经回调累积（诊断尾打印）。 */
function spawnHost(env, onOutput) {
  const child = spawn(target.cli, [...target.cliArgs, '--profile', PROFILE, '--no-open', '--port', '0'], {
    cwd: target.cliCwd, env, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const collect = (chunk) => { onOutput(chunk.toString('utf8')) }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)
  return child
}

/** Wait for the boot line (bootLineMatch per column)——spawnHost 的成对等待半。 */
function waitBootLine(child, getOutput, timeoutMs = BOOT_TIMEOUT_MS) {
  return new Promise((resolveBoot, rejectBoot) => {
    const timer = setTimeout(() => rejectBoot(new Error(`host boot timed out after ${timeoutMs}ms`)), timeoutMs)
    // spawn 失败（DSH_BIN 指错等）只触发 'error' 事件不触发 'exit'——显式兜底 reject。
    child.on('error', (error) => {
      clearTimeout(timer)
      rejectBoot(new Error(`host spawn failed: ${error?.message ?? error}`))
    })
    child.stdout.on('data', function pump() {
      // boot 行按列匹配：dev-tree 严格形；npm/bin 列宽松兜底形（verify-target.bootLineMatch）。
      const bootURL = bootLineMatch(getOutput(), target)
      if (bootURL) {
        clearTimeout(timer)
        child.stdout.off('data', pump)
        resolveBoot(bootURL)
      }
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      rejectBoot(new Error(`host exited early (code ${code}):\n${getOutput().slice(-3000)}`))
    })
  })
}

/** Graceful-ish stop：taskkill 进程树 + 等待 exit（上限 10s——finally 清理同纪律）。 */
async function stopHost(child) {
  if (!child?.pid || child.exitCode !== null) return
  killTree(child.pid)
  await new Promise((resolveExit) => {
    const timer = setTimeout(resolveExit, 10_000)
    child.on('exit', () => { clearTimeout(timer); resolveExit() })
  })
}

// extractJsonAfter（balanced-brace JSON 提取）收口至 ./verify-rpc.mjs。

/**
 * Phase 2 拆分（main → 阶段函数）：断言链 A–T 各段提为具名 phase* 函数，跨阶段状态
 * （宿主句柄/累积输出、origin/token/cookie、夹具路径与 world 重读助手、commit oid）
 * 经共享 ctx 对象传递；main() 收缩为编排 + 退出码/RESULT 收口。硬约束：退出码 0/1/2
 * 纪律、RESULT 行格式、各 [verify] 步骤行文本逐字节不变——各阶段体即原 main() 内
 * 对应段落（仅跨阶段变量改经 ctx / 顶部解构，段内原文不动）。
 */

/** 阶段①（§0 前置检查，读侧断言：失败属仓库/宿主破损，直接抛出 → FAIL；观测列不吞）。 */
function phasePrecheck(ctx) {
  // ── 0. 前置检查（读侧断言：失败属仓库/宿主破损，直接抛出 → FAIL；观测列不吞）──
  assert(target.cli !== null && target.cliArgs !== null && target.cliCwd !== null,
    `verify target CLI unresolved (kind=${target.kind}) — npm column install step missing?`)
  const hostPkgDir = join(REPO, 'packages', 'host')
  const hostLib = join(hostPkgDir, 'lib', 'index.js')
  const hostTypert = join(hostPkgDir, 'lib', 'typert.host.js')
  const hostRemoteClient = join(hostPkgDir, 'lib', 'typert.remote-client.js')
  const hostPatch = join(REPO, 'packages', 'host', 'cordis.patch.yml')
  // 单包合并：client 半与 host 同包（packages/host），client bundle = packages/host/lib/client.js。
  const clientPkg = hostPkgDir
  const clientLib = join(clientPkg, 'lib', 'client.js')
  assert(existsSync(clientLib), `client bundle missing: ${clientLib} — run \`pnpm build\` first`)
  if (target.kind === 'dev-tree') {
    // binTs 断言仅 dev-tree 列执行（npm 发布包只有 lib/*.js，无 src —— P3 根因①）。
    const binTs = join(target.cliCwd, 'apps', 'cli', 'src', 'bin.ts')
    assert(existsSync(binTs), `dsh CLI entry missing: ${binTs}（env DSH_TREE 可改指向）`)
  }
  assert(existsSync(hostLib), `host lib missing: ${hostLib} — run \`pnpm build\` first`)
  assert(existsSync(hostTypert), `generated host typert artifact missing: ${hostTypert} — run \`pnpm build\` first`)
  assert(existsSync(hostRemoteClient), `generated remote-client artifact missing: ${hostRemoteClient} — run \`pnpm build\` first`)
  assert(readFileSync(hostPatch, 'utf8').includes("name: 'dsh-gitkit'"), 'host cordis.patch.yml mismatch')
  ctx.hostPkgDir = hostPkgDir
  step(`dsh target: ${target.label}; repo: ${REPO}`)
}

/**
 * 阶段①②（夹具铸造）：status/commit 往返夹具：临时真仓库 + 本地身份 + 一笔种子提交
 * （M11 全断言：分支字段全量可断言——unborn 空仓库断言（④-E H 段）按 ask ④ 的
 * 「ready + 分支字段」口径替换；unborn 形状仍由 host tests/status.spec [清单 64]
 * 真仓库覆盖）。world 重读助手（原 §5.95 段定义）提升至此——M/N/O/P/Q/R2 跨阶段
 * 消费（ctx.fixtureNorm/worldGit/worldStatusPorcelain/worldStaged/pseudoHeadExists）。
 */
function phaseFixture(ctx) {
  const fixtureRepo = mkdtempSync(join(process.env.TEMP ?? '/tmp', 'dshgit-verify-ws-'))
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: fixtureRepo, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'verify-user'], { cwd: fixtureRepo, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'verify@example.com'], { cwd: fixtureRepo, stdio: 'ignore' })
  // 断言 M 的文件内容 world 重读（abort 后 seed.md 内容对照）需要确定性行尾：钉死
  // autocrlf=false（本机全局 true 会把恢复的检出文件 smudge 成 CRLF）。
  execFileSync('git', ['config', 'core.autocrlf', 'false'], { cwd: fixtureRepo, stdio: 'ignore' })
  writeFileSync(join(fixtureRepo, 'seed.md'), 'dsh verify-load seed\n')
  execFileSync('git', ['add', 'seed.md'], { cwd: fixtureRepo, stdio: 'ignore' })
  execFileSync('git', ['commit', '-q', '-m', 'chore: verify-load seed'], { cwd: fixtureRepo, stdio: 'ignore' })
  const seedOid = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fixtureRepo, encoding: 'utf8' }).trim()
  step(`identity fixture repo: ${fixtureRepo} (seed commit ${seedOid.slice(0, 7)}, local user verify-user <verify@example.com>)`)
  // 断言 L 的姊妹面（v2 批次一）：origin 指向的本地 bare 远端 + worktreeAdd 目标目录
  // （都放夹具仓库旁的固定派生名，finally 统一清理——不进 mkdtemp 随机名以保持可读诊断）。
  const fixtureBare = `${fixtureRepo}-origin.git`
  const fixtureWt = `${fixtureRepo}-wt`
  // world 重读助手（原 §5.95 段与 §5.9 段的同款定义，提升至此；fixtureRepo 闭包）。
  const fixtureNorm = (p) => String(p).replaceAll('\\', '/').toLowerCase()
  const worldGit = (...args) => execFileSync('git', args, { cwd: fixtureRepo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const worldStatusPorcelain = () => execFileSync('git', ['status', '--porcelain'], { cwd: fixtureRepo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const worldStaged = () => worldStatusPorcelain().split('\n').filter((line) => line.startsWith('M ') || line.startsWith('A ') || line.startsWith('D '))
  const pseudoHeadExists = (head) => {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', head], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })
      return true
    } catch {
      return false
    }
  }
  ctx.fixtureRepo = fixtureRepo
  ctx.seedOid = seedOid
  ctx.fixtureBare = fixtureBare
  ctx.fixtureWt = fixtureWt
  ctx.fixtureNorm = fixtureNorm
  ctx.worldGit = worldGit
  ctx.worldStatusPorcelain = worldStatusPorcelain
  ctx.worldStaged = worldStaged
  ctx.pseudoHeadExists = pseudoHeadExists

  const home = mkdtempSync(join(process.env.TEMP ?? '/tmp', 'dsh-git-verify-'))
  ctx.home = home
  ctx.env = { ...process.env, DSH_HOME: home }
  ctx.profileDir = join(home, 'profiles', PROFILE)
}

async function main() {
  // 共享断言面上下文（阶段函数间的可变状态；见文件头 Phase 2 拆分注记）。
  const ctx = {
    host: null,
    hostOutput: '',
    origin: null,
    token: null,
    apiCookie: null,
    hostPkgDir: null,
    fixtureRepo: null,
    fixtureBare: null,
    fixtureWt: null,
    seedOid: null,
    home: null,
    env: null,
    profileDir: null,
    profilePatchPath: null,
    commitOid: null,
    fixtureNorm: null,
    worldGit: null,
    worldStatusPorcelain: null,
    worldStaged: null,
    pseudoHeadExists: null,
  }
  let outcome = 'FAIL'
  let exitCode = EXIT_FAIL
  // §0 前置检查与夹具铸造在 try 外（原位：读侧断言失败冒泡到模块级 catch → fail(error?.stack)）。
  phasePrecheck(ctx)
  phaseFixture(ctx)
  try {
    await phaseInstall(ctx)
    await phaseBoot(ctx)
    await phaseBundle(ctx)
    await phasePing(ctx)
    await phaseAgentToolsOff(ctx)
    await phaseIdentity(ctx)
    await phaseStatus(ctx)
    await phaseCommit(ctx)
    await phaseRefs(ctx)
    await phaseHistory(ctx)
    await phaseCommitGuards(ctx)
    await phaseExperience(ctx)
    await phaseConflicts(ctx)
    await phaseMergeRebase(ctx)
    await phaseCheckpoints(ctx)
    await phaseAutomationOff(ctx)
    await phaseStrictTypert(ctx)
    await phaseStreamUplink(ctx)
    await phaseNegative(ctx)
    await phaseRestartReadonly(ctx)
    await phaseScopeUnavailable(ctx)
    if (streamPhaseRun) {
      outcome = 'PASS'
      exitCode = EXIT_PASS
      step('ALL CHECKS PASSED')
    } else {
      // 流面未跑 ≠ 通过（头注纪律）：整体记 PASS-DEGRADED，永不记 PASS；
      // 默认 exit 1，仅 DSH_VERIFY_ALLOW_SKIP=1 时放行 exit 0（仍不记 PASS）。
      console.warn('[verify] WARN: the followStatus stream/uplink phase did NOT run — outcome=PASS-DEGRADED (never recorded as PASS); exit 1 unless DSH_VERIFY_ALLOW_SKIP=1')
      outcome = 'PASS-DEGRADED'
      exitCode = process.env.DSH_VERIFY_ALLOW_SKIP === '1' ? EXIT_PASS : EXIT_FAIL
      step('ALL ASSERTED PHASES PASSED — followStatus stream/uplink NOT RUN (outcome=PASS-DEGRADED)')
    }
  } catch (error) {
    if (error instanceof SkipError) {
      ({ outcome, exit: exitCode } = applySkipDiscipline(error, '[verify]'))
    } else if (target.observation) {
      // 观测列：KNOWN-UNSUPPORTED 行改纯记录式（报告 §2.3）——不预设失败形态，
      // 记录实际失败与宿主输出尾部；exit 0（观测列 KNOWN-UNSUPPORTED 亦 0）。
      console.warn(`[verify] KNOWN-UNSUPPORTED（观测列纯记录，双结局合法）: ${error?.message ?? String(error)}`)
      if (ctx.hostOutput) console.warn(`---- host output tail ----\n${tail(ctx.hostOutput, 4000)}`)
      outcome = 'KNOWN-UNSUPPORTED'
      exitCode = EXIT_PASS
    } else {
      fail(error?.message ?? String(error))
      if (ctx.hostOutput) console.error(`---- host output tail ----\n${tail(ctx.hostOutput, 4000)}`)
      outcome = 'FAIL'
      exitCode = EXIT_FAIL
    }
  } finally {
    // ── 7. 清理（runbook §6.9）──
    if (ctx.host?.pid && ctx.host.exitCode === null) {
      step(`stopping host pid ${ctx.host.pid} (taskkill /T /F)`)
      await stopHost(ctx.host)
    }
    try {
      rmSync(ctx.home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
      step(`removed temp DSH_HOME ${ctx.home}`)
    } catch (error) {
      console.warn(`[verify] WARN: could not remove temp home ${ctx.home}: ${error?.message ?? error}`)
    }
    try {
      rmSync(ctx.fixtureRepo, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
      step(`removed identity fixture repo ${ctx.fixtureRepo}`)
    } catch (error) {
      console.warn(`[verify] WARN: could not remove fixture repo ${ctx.fixtureRepo}: ${error?.message ?? error}`)
    }
    for (const derived of [ctx.fixtureWt, ctx.fixtureBare]) {
      try {
        if (existsSync(derived)) {
          rmSync(derived, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
          step(`removed fixture sibling ${derived}`)
        }
      } catch (error) {
        console.warn(`[verify] WARN: could not remove fixture sibling ${derived}: ${error?.message ?? error}`)
      }
    }
  }
  return { outcome, exit: exitCode }
}

/** 阶段①（§1 通道 A 安装 + §1.5 profile 层补丁；runbook §3.A：file: 安装零下载，reconcile 自动挂 bundles）。 */
async function phaseInstall(ctx) {
  const { env, profileDir, fixtureRepo, hostPkgDir } = ctx
  // ── 1. 通道 A 安装（runbook §3.A：file: 安装零下载，reconcile 自动挂 bundles）──
    // 单包合并：一次 file: 安装 dsh-gitkit 即带入 host + client 两面（原「host + client-ui
    // 两次安装」与 git-bundle 薄包形态退役）。
    const label = 'dsh-gitkit（host + client 同包）'
    const dir = hostPkgDir
    step(`installing ${label}: dsh plugin --profile ${PROFILE} add file:${dir.replaceAll('\\', '/')}`)
    const spec = `file:${dir.replaceAll('\\', '/')}`
    const install = await run(target.cli, [...target.cliArgs, 'plugin', '--profile', PROFILE, 'add', spec], {
      cwd: target.cliCwd, env, timeoutMs: INSTALL_TIMEOUT_MS,
    })
    assert(install.code === 0, `install failed for ${label} (exit ${install.code}):\n${install.out.slice(-2000)}`)
    step(`installed ${label} (exit 0)`)
    const profilePackageJson = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
    const deps = profilePackageJson.dependencies ?? {}
    assert(deps['dsh-gitkit'] !== undefined, `profile dependencies missing dsh-gitkit: ${JSON.stringify(deps)}`)
    assert(deps['dsh-gitkit-ui'] === undefined, `profile dependencies still carry the retired dsh-gitkit-ui: ${JSON.stringify(deps)}`)
    // dsh plugin add 的 init 只给 DEFAULT_PROFILE_BUNDLES = [dsh-base]
    // （packages/util/official-bundles/src/bundles.ts:43-44 实读）；web 宿主需要 shipped
    // web 模板的 [dsh-base, dsh-web-app]（bundles.ts:18-21）。profile manifest 是用户层文件
    // （runbook §3.D），在此补齐 web-app bundle 层。
    const bundles = profilePackageJson.dsh?.profile?.bundles
    assert(Array.isArray(bundles), `profile dsh.profile.bundles missing: ${JSON.stringify(profilePackageJson.dsh)}`)
    if (!bundles.includes('@deepseek-ai/dsh-web-app')) {
      const baseAt = bundles.indexOf('@deepseek-ai/dsh-base')
      if (baseAt >= 0) {
        bundles.splice(baseAt + 1, 0, '@deepseek-ai/dsh-web-app')
      } else {
        // indexOf=-1 时 splice(-1+1=0,0,…) 会静默把 dsh-web-app 插到队首（P3 修复）：
        // 改为队尾追加 + WARN。
        console.warn('[verify] WARN: profile bundles lack dsh-base — appending dsh-web-app at the end (indexOf=-1 silent queue-head insert fixed)')
        bundles.push('@deepseek-ai/dsh-web-app')
      }
      writeFileSync(join(profileDir, 'package.json'), JSON.stringify(profilePackageJson, null, 2) + '\n')
      step(`profile bundles patched to include dsh-web-app: ${JSON.stringify(bundles)}`)
    }
    step('profile dependencies recorded for both packages')

    // ── 1.5 profile 层补丁：把 git 服务的 workspaceOverride 钉到夹具仓库 + ghCommand
    //        钉到解析不到的固件名（map §1.4：profile 层按 id 覆盖行、config 整块替换，
    //        其余键回落 schema 默认）。ghCommand 是批次四 createPr/prForBranch 负路径
    //        断言的唯一注入点（方案 §6.7/§6.10 评审定案：真宿主无 face 注入通道，
    //        Config 是唯一可编程面——解析不到 ⇒ git/pr-tool-missing）。
    //        Windows 路径写成正斜杠，避开 YAML 反斜杠转义。
    const profilePatchPath = join(profileDir, 'cordis.patch.yml')
    ctx.profilePatchPath = profilePatchPath
    const ghFixtureCommand = 'dshgit-fixture-no-such-gh'
    const overrideRow = [
      '# verify-load.mjs: pin the git service workspace to the fixture repository; pin ghCommand to an unresolvable fixture name (batch-four negative paths)',
      '- id: dsh-plugin-git',
      '  config:',
      `    workspaceOverride: '${fixtureRepo.replaceAll('\\', '/')}'`,
      `    ghCommand: '${ghFixtureCommand}'`,
      '',
    ].join('\n')
    const existingPatch = existsSync(profilePatchPath) ? readFileSync(profilePatchPath, 'utf8') : ''
    // initProfile 可能留下空补丁（`[]` 或纯注释/空白）——空列表后直接续写条目是非法
    // YAML（宿主 parsePatchList 实测报 "document separator is expected"），此处整体替换。
    const stripped = existingPatch.split('\n')
      .map((line) => line.replace(/#.*$/, '').trim())
      .filter((line) => line.length > 0)
      .join('\n')
    if (stripped === '' || stripped === '[]') {
      writeFileSync(profilePatchPath, overrideRow)
      step('profile cordis.patch.yml: empty patch replaced with the workspaceOverride row')
    } else {
      writeFileSync(profilePatchPath, existingPatch.endsWith('\n') || existingPatch === ''
        ? existingPatch + overrideRow
        : `${existingPatch}\n${overrideRow}`)
      step('profile cordis.patch.yml: workspaceOverride row appended')
    }
}

/** 阶段②（§2 启动真实 web 宿主；host 句柄/累积输出/origin/token 落 ctx）。 */
async function phaseBoot(ctx) {
    // ── 2. 启动真实 web 宿主。CLI 语法（apps/cli/src/args.ts:9-13 实读）：
    //        `dsh web` 是 `--profile web` 的缩写；显式 --profile dbg 时不能再写 'web' 词
    //        （它会变成内层 app 参数 → "too many arguments"——首跑实测踩坑），
    //        app 由 profile 的 dsh-web-app bundle 层挂载，--no-open/--port 是内层 app flags。──
    step('starting dsh web host…')
    ctx.host = spawnHost(ctx.env, (chunk) => { ctx.hostOutput += chunk })
    const bootLine = await waitBootLine(ctx.host, () => ctx.hostOutput)
    const base = new URL(bootLine)
    const token = base.searchParams.get('token')
    ctx.origin = base.origin
    ctx.token = token
    step(`host booted: ${base.origin} (token acquired)`)

    // ── 3. 断言 B：无装载失败标记（runbook §5.4 反向判据）──
    assert(!/entry did not activate/.test(ctx.hostOutput), `host log reports "did not activate":\n${tail(ctx.hostOutput)}`)
    assert(!/failed to import/.test(ctx.hostOutput), `host log reports "failed to import":\n${tail(ctx.hostOutput)}`)
    // 激活 marker 按列（P3）：dev-tree 全串严格（打点整串来自插件自身
    // packages/host/src/index.ts:253 的 process.stdout.write 字面量）；npm/bin 列
    // 降级 'GitService active' 子串 + WARN（宿主可能改写 stdout 行格式）。
    const fullMarker = ctx.hostOutput.includes('[dsh-plugin-git] GitService active')
    if (target.strictActivationMarker) {
      assert(fullMarker, 'GitService activation marker missing from host stdout — plugin did not activate')
      step('host load marker "[dsh-plugin-git] GitService active": present')
    } else {
      assert(ctx.hostOutput.includes('GitService active'),
        'GitService activation marker missing from host stdout — plugin did not activate（npm/bin 列降级子串判据仍失败）')
      if (!fullMarker) {
        console.warn('[verify] WARN: full marker "[dsh-plugin-git] GitService active" not found — degraded to "GitService active" substring（npm/bin 列）')
      }
      step(`host load marker: ${fullMarker ? 'full' : 'degraded substring'} "GitService active": present`)
    }
}

/** 阶段③（§4 断言 C：client 半进入 boot 花名册 + bundle 被服务；tokenQueryCookie 经 ctx.origin/token）。 */
async function phaseBundle(ctx) {
    // ── 4. 断言 C：client 半进入 boot 花名册 + bundle 被服务 ──
    // 浏览器 cookie 与 API cookie 是两种凭据（browser-auth.ts 实读）：index 的
    // 浏览器 cookie 由 GET /?token= 铸造（authorizeIndex → 303）；/api 的操作员
    // cookie 由 GET /connect?token= 铸造（version 2）。
    const browserCookie = await tokenQueryCookie(ctx.origin, ctx.token, { step })
    const indexResponse = await fetch(ctx.origin, { headers: { cookie: browserCookie }, redirect: 'manual' })
    assert(indexResponse.status === 200, `authenticated index returned ${indexResponse.status}`)
    const indexHtml = await indexResponse.text()
    const boot = extractJsonAfter(indexHtml, '__DSH_BOOT__')
    const entries = boot.entries ?? []
    const clientEntry = entries.find((entry) => entry.id === 'dsh-gitkit')
    assert(clientEntry !== undefined,
      `boot graph has no entry 'dsh-gitkit'（单包合并后 client 条目 id = 包名）; ids: ${JSON.stringify(entries.map((e) => e.id))}`)
    assert(entries.every((entry) => entry.id !== 'dsh-gitkit-ui'),
      `boot graph still carries the retired entry 'dsh-gitkit-ui'; ids: ${JSON.stringify(entries.map((e) => e.id))}`)
    // inject = 本行 factory 到达前须先到达的包行（manifest.ts WebBootEntry.inject）；同包后
    // 自身不得出现在 inject 里（自依赖边）。
    assert(Array.isArray(clientEntry.inject) && !clientEntry.inject.includes('dsh-gitkit'),
      `client entry inject must not self-reference 'dsh-gitkit': ${JSON.stringify(clientEntry.inject)}`)
    assert(Array.isArray(clientEntry.inject) && clientEntry.inject.includes('@deepseek-ai/dsh-client-ui-slots'),
      `client entry inject edges missing '@deepseek-ai/dsh-client-ui-slots': ${JSON.stringify(clientEntry.inject)}`)
    // v2 批次四（[清单 51] 命令面板/快捷键 spike 落地）：client 半 inject 增两个服务边。
    assert(clientEntry.inject.includes('@deepseek-ai/dsh-client-shortcuts')
      && clientEntry.inject.includes('@deepseek-ai/dsh-client-ui-commands'),
    `client entry inject edges missing the batch-four services (shortcuts/ui-commands): ${JSON.stringify(clientEntry.inject)}`)
    step(`boot graph: client entry present (rev ${clientEntry.rev}), inject edges: ${JSON.stringify(clientEntry.inject)}`)
    const bundleResponse = await fetch(new URL(clientEntry.url, ctx.origin), { headers: { cookie: browserCookie } })
    assert(bundleResponse.status === 200, `client bundle fetch ${clientEntry.url} → ${bundleResponse.status}`)
    const bundleBody = await bundleResponse.text()
    assert(bundleBody.includes('__ModuleLoader__'), 'served client bundle lacks the closure-factory marker')
    assert(bundleBody.includes('conversation.session.header.utilities'), 'served client bundle lacks the header-utilities registration')
    // 生成产物内联判据（remote 地基模块）：client 半挂的是 typert-generator 生成的
    // 描述符（生成物里 package 字段与 `"git/<method>"` 方法键分立，id 由
    // createTypertRemoteInfo 在运行时以 `${package}#${endpoint}` 拼出）。
    assert(bundleBody.includes('"dsh-gitkit"'), 'client bundle lacks the generated remote package field')
    assert(bundleBody.includes('"git/ping"'), 'client bundle lacks the generated git/ping method descriptor')
    assert(bundleBody.includes('"git/identity"'), 'client bundle lacks the generated git/identity method descriptor')
    // 0.5.0 会话级作用域（计划 v3 §3.2）：scope 首参是 typert lookup——bundle 内联的
    // 生成描述符逐字带 name/wire/source/lookup 四字段（wire 名 `gitRepoScopeId`）。
    assert(/name:\s*["']gitRepoScope["'],\s*wire:\s*["']gitRepoScopeId["'],\s*source:\s*["']lookup["'],\s*lookup:\s*["']gitRepoScope["']/.test(bundleBody),
      'client bundle lacks the generated gitRepoScope lookup parameter descriptor (name/wire/source/lookup)')
    assert(bundleBody.includes('git/scope-unavailable') && bundleBody.includes('git/session-workspace-unresolved'),
      'client bundle lacks the 0.5.0 scope error codes (git/scope-unavailable / git/session-workspace-unresolved)')
    // client 地基模块断言：装配骨架 + 状态源数据面 + 词典。
    assert(bundleBody.includes('"git/status"'), 'client bundle lacks the generated git/status method descriptor')
    assert(bundleBody.includes('"git/followStatus"'), 'client bundle lacks the generated git/followStatus stream descriptor')
    assert(bundleBody.includes('dsh-plugin.git.header'), 'client bundle lacks the GitHeaderButton registration id (dsh-plugin.git.header)')
    assert(bundleBody.includes('conversation.session.header.utilities'), 'client bundle lacks the header-utilities slot key')
    assert(bundleBody.includes('dsh-resource://git-changes/session/'), 'client bundle lacks the changes tab resource address prefix (F 变更面板: dsh-resource://git-changes/session/{id})')
    assert(bundleBody.includes('"git-changes"') && bundleBody.includes('"git-graph"'), 'client bundle lacks the two sidebar tab type kinds')
    assert(bundleBody.includes('require("@deepseek-ai/dsh-client-store")')
      || bundleBody.includes("require('@deepseek-ai/dsh-client-store')"),
    'client bundle does not consume the baseline store engine via injected require')
    assert(bundleBody.includes('处变更') && bundleBody.includes('不是 git 仓库'),
      'client bundle lacks the zh locale dictionary entries (header.badge / header.noRepo)')
    // F 变更面板模块断言：tab body 注册、diff 渲染底座、ui-primitives 基线、词典新键组。
    assert(bundleBody.includes('dsh-plugin.git.changes'), 'client bundle lacks the changes tab body registration key')
    assert(bundleBody.includes('data-git-change-card'), 'client bundle lacks the ChangeCard data anchor')
    assert(bundleBody.includes('data-git-diff-line'), 'client bundle lacks the FileDiffView diff row anchor')
    assert(bundleBody.includes('require("@deepseek-ai/dsh-client-ui-primitives")')
      || bundleBody.includes("require('@deepseek-ai/dsh-client-ui-primitives')"),
    'client bundle does not consume dsh-client-ui-primitives (useCodeHighlighter) via injected require')
    assert(bundleBody.includes('已暂存') && bundleBody.includes('差异加载中'),
      'client bundle lacks the changes/diff zh dictionary entries (changes.staged / diff.loading)')
    // ④-K 提交对话框模块断言（J）：样式注入器标记/对话框包裹层与编辑器锚、快捷键组、词典、生成描述符。
    assert(bundleBody.includes('data-git-commit-dialog'), 'client bundle lacks the commit dialog wrapper anchor')
    assert(bundleBody.includes('data-git-commit-editor'), 'client bundle lacks the commit message editor anchor')
    assert(bundleBody.includes('data-plugin-css'), 'client bundle lacks the inline style injector tag (data-plugin-css — P2 样式管线：git.css 编译进 factory 执行时注入 <style>)')
    assert(bundleBody.includes('aria-keyshortcuts'), 'client bundle lacks the aria-keyshortcuts shortcut set (ask ②)')
    assert(bundleBody.includes("'Control+Enter Meta+Enter'") || bundleBody.includes('"Control+Enter Meta+Enter"'),
      'client bundle lacks the Ctrl/Cmd+Enter shortcut string')
    assert(bundleBody.includes('AI 生成') && bundleBody.includes('修订上一次提交') && bundleBody.includes('提交并推送'),
      'client bundle lacks the commit.* zh dictionary entries (commit.generate / commit.amend / commit.commitPush)')
    assert(bundleBody.includes('"git/commit"'), 'client bundle lacks the generated git/commit method descriptor')
    assert(bundleBody.includes('"git/push"'), 'client bundle lacks the generated git/push method descriptor')
    assert(bundleBody.includes('"git/generateCommitMessage"'), 'client bundle lacks the generated git/generateCommitMessage method descriptor')
    // v2 批次四体验集成模块断言（O 链的 client 半 bundle 面；docs/v2-implementation-plan.md
    // §6.6/§6.7）：6 新方法生成描述符 + 批次四组件锚 + 词典 + 命令面板/快捷键注册 id。
    assert(bundleBody.includes('"git/initRepository"') && bundleBody.includes('"git/submoduleStatus"')
      && bundleBody.includes('"git/auditLog"') && bundleBody.includes('"git/generatePrDescription"')
      && bundleBody.includes('"git/createPr"') && bundleBody.includes('"git/prForBranch"'),
    'client bundle lacks the batch-four generated method descriptors (initRepository/submoduleStatus/auditLog/generatePrDescription/createPr/prForBranch)')
    // v3 批次三（[清单 45] R 相第一半）：生成描述符 += agentToolsStatus（50→51——
    // client 四处同步的最小面随本批落位，bundle 内联即证）。
    assert(bundleBody.includes('"git/agentToolsStatus"'), 'client bundle lacks the batch-three generated agentToolsStatus method descriptor')
    // v3 批次四（[清单 39/40/41] S 相第一半）：生成描述符 += checkpointList/
    // checkpointDiff/checkpointRestore/attributionGet（51→55——四处同步随本批落位）。
    assert(bundleBody.includes('"git/checkpointList"') && bundleBody.includes('"git/checkpointDiff"')
      && bundleBody.includes('"git/checkpointRestore"') && bundleBody.includes('"git/attributionGet"'),
    'client bundle lacks the batch-four generated checkpoint/attribution method descriptors')
    // v3 批次五（[清单 42/43] T 相第一半）：生成描述符 += automationStatus（55→56——
    // 只读观测面；client 状态行随本批落位，bundle 内联即证）。
    assert(bundleBody.includes('"git/automationStatus"'), 'client bundle lacks the batch-five generated automationStatus method descriptor')
    assert(bundleBody.includes('data-git-init-card'), 'client bundle lacks the init empty-state card anchor ([清单 8])')
    assert(bundleBody.includes('data-git-pr-dialog') && bundleBody.includes('data-git-pr-confirm'),
      'client bundle lacks the PR dialog + danger-confirm anchors ([清单 46])')
    assert(bundleBody.includes('data-git-submodule-panel'), 'client bundle lacks the submodule panel anchor ([清单 61])')
    assert(bundleBody.includes('data-git-push-create-pr') && bundleBody.includes('data-git-push-link'),
      'client bundle lacks the push-done create-PR / PR-link anchors ([清单 69])')
    assert(bundleBody.includes('git.changes.open') && bundleBody.includes('git.graph.open'),
      'client bundle lacks the shortcut/command registration ids ([清单 51] commands-face)')
    assert(bundleBody.includes('初始化 Git 仓库') && bundleBody.includes('子模块详情') && bundleBody.includes('关联 PR'),
      'client bundle lacks the batch-four zh dictionary entries (menu.initRepo / submodule.details / pr.linkLabel)')
    step(`client bundle served (${bundleBody.length} bytes, closure factory + header registration + generated remote descriptors + locale verified)`)
}

/** 阶段④（§5 断言 D：ping RPC 往返；API 操作员 cookie 铸造落 ctx.apiCookie）。 */
async function phasePing(ctx) {
    // ── 5. 断言 D：ping RPC 往返（runbook §2.3 token fence → API cookie）──
    const apiCookie = await exchangeTokenForCookie(ctx.origin, ctx.token, { step })
    ctx.apiCookie = apiCookie
    const pingResult = await gitRpc(ctx.origin, apiCookie, 'git/ping', {})
    assert(pingResult.ok === true, `git/ping failed: ${JSON.stringify(pingResult)}`)
    const gitVersion = pingResult.value?.gitVersion
    assert(typeof gitVersion === 'string' && /^git version \S+/.test(gitVersion),
      `git/ping returned unexpected value: ${JSON.stringify(pingResult)}`)
    assert(pingResult.value?.protocolVersion === 1,
      `git/ping missing current protocolVersion: ${JSON.stringify(pingResult)}`)
    const localGit = await run('git', ['--version'], { cwd: REPO, env: process.env, timeoutMs: 15_000 })
    step(`ping RPC round-trip OK: gitVersion=${JSON.stringify(gitVersion)} (local \`git --version\`: ${localGit.out.trim()})`)
}

/** 阶段⑤（§5.1 断言 R 第一相：agentToolsStatus off 档形状）。 */
async function phaseAgentToolsOff(ctx) {
  const { apiCookie } = ctx
    // ── 5.1 断言 R 第一相（v3 批次三 §5.8）：agentToolsStatus off 档形状。默认
    //        Config（profile 补丁未设 agentTools）⇒ mode='off' + registered 深等 []
    //        （off 档零注册——plan §5.4/§5.5）；toolsFaceAvailable 是观测面（off 档
    //        也观测——agent-tools.ts 注册面全档位观测语义）：true = dsh-tools 挂载在
    //        场（spike 结论：base bundle 透传 tools 行）；false = 部署未挂载 ⇒ WARN
    //        登记（spike verifyForm：未挂载分支绝不 fail——其他部署的 overlay 可能
    //        禁用该行）。readonly 数量断言在第二相（R 第二相，主链收口后重启）。──
    const agentStatusOff = await gitRpc(ctx.origin, apiCookie, 'git/agentToolsStatus', {})
    assert(agentStatusOff.ok === true, `git/agentToolsStatus failed: ${JSON.stringify(agentStatusOff)}`)
    assert(agentStatusOff.value?.mode === 'off',
      `agentToolsStatus.mode should be 'off' (default config, no profile patch): ${JSON.stringify(agentStatusOff)}`)
    assert(Array.isArray(agentStatusOff.value?.registered) && agentStatusOff.value.registered.length === 0,
      `agentToolsStatus.registered should be [] at mode=off: ${JSON.stringify(agentStatusOff)}`)
    assert(typeof agentStatusOff.value?.toolsFaceAvailable === 'boolean',
      `agentToolsStatus.toolsFaceAvailable should be a boolean: ${JSON.stringify(agentStatusOff)}`)
    if (agentStatusOff.value.toolsFaceAvailable === true) {
      step('agentToolsStatus off-shape OK: mode=off, registered=[], toolsFaceAvailable=true (dsh-tools face mounted and observed)')
    } else {
      console.warn('[verify] WARN: toolsFaceAvailable=false at mode=off — the dsh-tools face was not observed on this deployment（降级口径，非失败——spike verifyForm：未挂载分支 WARN 登记）')
      step('agentToolsStatus off-shape OK: mode=off, registered=[] (tools face not observed — degraded, see WARN)')
    }
}

/**
 * 阶段⑥（§5.5 断言 E：identity RPC 往返——带参方法；workspaceOverride → 夹具仓库本地身份）。
 * 0.5.0 会话级作用域（计划 v3 §3.2/§7.3）：identity 首参 `gitRepoScope`（lookup，
 * wire 名 `gitRepoScopeId`）、次参改名 `identityScope`——scope 由 `gitRpc()` 注入；
 * override 钉死夹具仓库 ⇒ 任何 sessionId 都解析到它（ScopeResolver 规则 1 先于
 * 会话校验），合成 id 即可。
 */
async function phaseIdentity(ctx) {
  const { apiCookie, fixtureRepo } = ctx
    // ── 5.5 断言 E：identity RPC 往返（带参方法；workspaceOverride → 夹具仓库本地身份）。
    const identity = await gitRpc(ctx.origin, apiCookie, 'git/identity', {})
    assert(identity.ok === true, `git/identity (scope only) failed: ${JSON.stringify(identity)}`)
    assert(identity.value?.name === 'verify-user' && identity.value?.email === 'verify@example.com',
      `git/identity returned unexpected identity: ${JSON.stringify(identity)}`)
    assert(identity.value?.complete === true && Array.isArray(identity.value?.missing) && identity.value.missing.length === 0,
      `git/identity completeness wrong: ${JSON.stringify(identity)}`)
    assert(identity.value?.workspaceSource === 'workspace-override',
      `git/identity workspaceSource should be workspace-override: ${JSON.stringify(identity)}`)
    const fixtureReal = fixtureRepo.replaceAll('\\', '/')
    assert(typeof identity.value?.workspace === 'string' && identity.value.workspace.toLowerCase().replace(/\\/g, '/') === fixtureReal.toLowerCase().replace(/\\/g, ''),
      `git/identity workspace should resolve to the fixture repo: ${JSON.stringify(identity.value?.workspace)} vs ${fixtureReal}`)
    step(`identity RPC round-trip OK: name=verify-user email=verify@example.com workspace=${identity.value.workspace}`)

    // identityScope 参数显式过线（strict 描述符 codec：z.literal 联合；0.5.0 改名）。
    const identityLocal = await gitRpc(ctx.origin, apiCookie, 'git/identity', { identityScope: 'local' })
    assert(identityLocal.ok === true && identityLocal.value?.name === 'verify-user' && identityLocal.value?.email === 'verify@example.com',
      `git/identity(identityScope=local) failed: ${JSON.stringify(identityLocal)}`)
    step('identity RPC identityScope=local OK (parameter traversed the wire)')
}

/** 阶段⑦（§5.7 断言 K：status RPC 往返 = 状态源数据面真值 + ready 快照分支字段全量断言）。 */
async function phaseStatus(ctx) {
  const { apiCookie, fixtureRepo, seedOid } = ctx
    // ── 5.7 断言 K（④-K 提交对话框模块，M11 全断言）：status RPC 往返 = 状态源的
    //        数据面真值 + 提交链路闭环。夹具仓库带一笔种子提交 ⇒ 快照 ready（ok:true
    //        ——wire 为裸 GitStatusSnapshot，无 {kind} 包装，见文件头注记），分支字段
    //        全量断言：main / 40hex oid / 7 位短 oid / 无 upstream / ahead=behind=null /
    //        非 detached / 非 unborn / clean。
    const status = await gitRpc(ctx.origin, apiCookie, 'git/status', {})
    assert(status.ok === true, `git/status failed: ${JSON.stringify(status)}`)
    const snapshot = status.value ?? {}
    const branch = snapshot.branch ?? {}
    assert(branch.name === 'main', `git/status branch.name should be 'main': ${JSON.stringify(branch)}`)
    assert(typeof branch.oid === 'string' && /^[0-9a-f]{40}$/.test(branch.oid),
      `git/status branch.oid should be a full 40-hex oid: ${JSON.stringify(branch)}`)
    assert(typeof branch.abbrevOid === 'string' && /^[0-9a-f]{7}$/.test(branch.abbrevOid),
      `git/status branch.abbrevOid should be a 7-char short oid: ${JSON.stringify(branch)}`)
    assert(branch.unborn === false && branch.detached === false,
      `seeded repo should be on a born, attached branch: ${JSON.stringify(branch)}`)
    assert(branch.upstream === null && branch.ahead === null && branch.behind === null,
      `seeded repo has no remote, so upstream/ahead/behind should be null: ${JSON.stringify(branch)}`)
    assert(Array.isArray(snapshot.staged) && snapshot.staged.length === 0
      && Array.isArray(snapshot.unstaged) && snapshot.unstaged.length === 0
      && Array.isArray(snapshot.untracked) && snapshot.untracked.length === 0
      && Array.isArray(snapshot.conflicted) && snapshot.conflicted.length === 0,
      `seeded fixture repo should start clean: ${JSON.stringify(snapshot)}`)
    assert(snapshot.clean === true, `seeded fixture repo should be clean: ${JSON.stringify(snapshot)}`)
    const fixtureReal = fixtureRepo.replaceAll('\\', '/')
    assert(typeof snapshot.repoRoot === 'string'
      && snapshot.repoRoot.toLowerCase().replace(/\\/g, '/') === fixtureReal.toLowerCase().replace(/\\/g, '/'),
      `git/status repoRoot should be the pinned fixture repo: ${JSON.stringify(snapshot.repoRoot)} vs ${fixtureReal}`)
    assert(branch.oid === seedOid, `branch.oid should equal the world-read seed HEAD: ${branch.oid} vs ${seedOid}`)
    step(`status RPC round-trip OK: ready snapshot on 'main' @ ${branch.abbrevOid}, clean, repoRoot=${snapshot.repoRoot}`)
}

/** 阶段⑧（§5.8 K 链路半：stage → AI 负往返 → commit → world 重读 → status → 空 staged 守卫 → log）；K 链提交 oid 落 ctx.commitOid。 */
async function phaseCommit(ctx) {
  const { apiCookie, fixtureRepo } = ctx
    // ── 5.8 K 链路半：stage → AI 负往返（无路由）→ commit → world 重读 → status →
    //        空 staged 守卫 → log(limit:1)（amend 预填数据面）。
    writeFileSync(join(fixtureRepo, 'chain.txt'), 'dsh verify-load commit chain\n')
    const staged = await gitRpc(ctx.origin, apiCookie, 'git/stage', { paths: ['chain.txt'] })
    assert(staged.ok === true && staged.value?.staged === 1, `git/stage failed: ${JSON.stringify(staged)}`)
    const stagedStatus = await gitRpc(ctx.origin, apiCookie, 'git/status', {})
    assert(stagedStatus.ok === true && stagedStatus.value?.staged?.length === 1 && stagedStatus.value?.clean === false,
      `post-stage status should show 1 staged entry and clean=false: ${JSON.stringify(stagedStatus.value)}`)
    step('stage RPC round-trip OK: world-visible staged entry (clean=false)')

    // AI 生成负往返：本环境无 llm 路由（Config.llmProvider/llmModel 空 + 无 request/header
    // 捕获），nothing-staged 前置已过（有 staged diff）⇒ 确定性 git/llm-route-unresolved
    // ——证明端点被真实派发且域错误过线（M7 路由解析链的真宿主面）。
    const generate = await gitRpc(ctx.origin, apiCookie, 'git/generateCommitMessage', {})
    assert(generate.ok === false, `git/generateCommitMessage unexpectedly succeeded: ${JSON.stringify(generate)}`)
    assert(generate.error?.code === 'git/llm-route-unresolved',
      `expected git/llm-route-unresolved (no LLM route in this environment), got ${JSON.stringify(generate.error)}`)
    step('generateCommitMessage negative round-trip OK: git/llm-route-unresolved (endpoint served, domain error crosses the wire)')

    // git/commit 的 wire 形状：strict 描述符按**命名参数**封装（参数名 options——
    // gateway/arguments-invalid 报文实测口径），client 代理由 typert 运行时折算；
    // 本脚本的裸 RPC 直接给 { options: CommitOptions }。
    const commitMessage = 'feat: verify-load commit chain'
    const commit = await gitRpc(ctx.origin, apiCookie, 'git/commit', {
      options: { message: commitMessage, amend: false, skipHooks: false },
    })
    assert(commit.ok === true, `git/commit failed: ${JSON.stringify(commit)}`)
    const commitValue = commit.value ?? {}
    ctx.commitOid = commitValue.oid
    assert(typeof commitValue.oid === 'string' && /^[0-9a-f]{40}$/.test(commitValue.oid),
      `commit result should carry a full oid: ${JSON.stringify(commitValue)}`)
    assert(commitValue.branch === 'main' && commitValue.amended === false,
      `commit result metadata wrong: ${JSON.stringify(commitValue)}`)
    assert(commitValue.message === commitMessage,
      `commit result message should round-trip: ${JSON.stringify(commitValue)}`)
    // v2 批次三 [清单 63]：CommitResult.process 捕获（`git commit` 进程整体输出，
    // 含 hook 输出——诚实命名；空输出置 null，git commit 自身恒有 stdout 汇总行 ⇒ 非 null）。
    const processOutput = commitValue.process
    assert(processOutput !== null && typeof processOutput === 'object',
      `commit result should carry the process capture: ${JSON.stringify(commitValue)}`)
    assert(processOutput.timedOut === false && typeof processOutput.durationMs === 'number'
      && typeof processOutput.stdout === 'string' && typeof processOutput.stderr === 'string'
      && processOutput.stdout.includes('[main') === true,
    `commit process capture shape wrong: ${JSON.stringify(processOutput)}`)
    step(`commit process capture OK: stdout carries the git summary line, timedOut=false, durationMs=${String(processOutput.durationMs)}ms`)
    // world 重读（spec §6 断言纪律）：独立 git log 比对，不信 RPC 自述。
    const worldHead = execFileSync('git', ['-C', fixtureRepo, 'log', '-1', '--format=%H%x00%s'], { encoding: 'utf8' })
    const [worldOid, worldSubject] = worldHead.trim().split('\0')
    assert(worldOid === commitValue.oid && worldSubject === commitMessage,
      `world re-read mismatch: git log says ${worldOid} ${JSON.stringify(worldSubject)}, RPC said ${commitValue.oid} ${JSON.stringify(commitValue.message)}`)
    step(`commit RPC round-trip OK: ${commitValue.shortOid} on 'main', world re-read matches (git log -1)`)

    const afterCommit = await gitRpc(ctx.origin, apiCookie, 'git/status', {})
    assert(afterCommit.ok === true && afterCommit.value?.clean === true
      && afterCommit.value?.branch?.oid === commitValue.oid,
      `post-commit status should be clean at the new oid: ${JSON.stringify(afterCommit.value)}`)
    step(`status after commit OK: clean at ${afterCommit.value?.branch?.abbrevOid} (R3 失效后新快照)`)

    // [清单 11] 空提交守卫的真宿主面：clean 仓库上 commit ⇒ git/nothing-staged。
    const emptyCommit = await gitRpc(ctx.origin, apiCookie, 'git/commit', {
      options: { message: 'feat: should never land', amend: false, skipHooks: false },
    })
    assert(emptyCommit.ok === false && emptyCommit.error?.code === 'git/nothing-staged',
      `empty-staged commit should be rejected with git/nothing-staged, got ${JSON.stringify(emptyCommit)}`)
    step('empty-commit guard OK: clean repo rejects commit with git/nothing-staged ([清单 11])')

    // amend 预填数据面：log({limit:1}) 返回新 HEAD（client headCommit 折算的数据源）。
    // wire 形状同 git/commit：参数名 options（命名参数封装）。
    const headPage = await gitRpc(ctx.origin, apiCookie, 'git/log', { options: { limit: 1, skip: 0 } })
    assert(headPage.ok === true && headPage.value?.commits?.length === 1
      && headPage.value.commits[0]?.oid === commitValue.oid
      && headPage.value.commits[0]?.subject === commitMessage,
      `git/log(limit:1) should return the new HEAD: ${JSON.stringify(headPage)}`)
    step('log(limit:1) OK: amend-prefill data plane returns the new HEAD commit')
}

/** 阶段⑨（§5.9 断言 L：refs 管理面九方法各一条真宿主往返 + force 双闸负往返；fixtureNorm/world 重读助手经 ctx）。 */
async function phaseRefs(ctx) {
  const { apiCookie, fixtureRepo, fixtureBare, fixtureWt, fixtureNorm } = ctx
  // K 链提交的 oid（phaseCommit 落 ctx.commitOid——以 commitValue.oid 形状别名保持段内原文）。
  const commitValue = { oid: ctx.commitOid }
    // ── 5.9 断言 L（v2 批次一 §3.7 verify-load 扩展）：refs 管理面九方法各一条真宿主
    //        往返 + force 双闸负往返。world 重读纪律同 K：每个写断言后用独立 git 进程
    //        重读 refs/HEAD/tag/目录，不信 RPC 自述。夹具仓库当前 HEAD = commitValue.oid
    //        （main，clean）。
    // bare 目录须先存在——spawnSync 的 cwd 不存在会以 ENOENT 报错（首跑踩坑：误报
    // "spawnSync git ENOENT"，与 git 可执行文件无关）。
    mkdirSync(fixtureBare, { recursive: true })
    execFileSync('git', ['init', '--bare', '-q', '-b', 'main'], { cwd: fixtureBare, stdio: 'ignore' })
    execFileSync('git', ['remote', 'add', 'origin', fixtureBare], { cwd: fixtureRepo, stdio: 'ignore' })

    const remoteList = await gitRpc(ctx.origin, apiCookie, 'git/remoteList', {})
    assert(remoteList.ok === true, `git/remoteList failed: ${JSON.stringify(remoteList)}`)
    assert(Array.isArray(remoteList.value?.remotes) && remoteList.value.remotes.length === 1,
      `git/remoteList should list exactly the origin remote: ${JSON.stringify(remoteList.value)}`)
    assert(remoteList.value.remotes[0]?.name === 'origin'
      && fixtureNorm(remoteList.value.remotes[0]?.url) === fixtureNorm(fixtureBare)
      && remoteList.value.remotes[0]?.pushUrl === null,
      `git/remoteList origin entry wrong: ${JSON.stringify(remoteList.value.remotes[0])}`)
    step(`remoteList RPC round-trip OK: origin → ${remoteList.value.remotes[0].url} (pushUrl null = 未显式配置)`)

    const branchCreate = await gitRpc(ctx.origin, apiCookie, 'git/branchCreate', { options: { name: 'verify-branch' } })
    assert(branchCreate.ok === true, `git/branchCreate failed: ${JSON.stringify(branchCreate)}`)
    assert(branchCreate.value?.name === 'verify-branch' && branchCreate.value?.oid === commitValue.oid
      && branchCreate.value?.checkedOut === false,
      `git/branchCreate value wrong: ${JSON.stringify(branchCreate.value)}`)
    const worldBranch = execFileSync('git', ['-C', fixtureRepo, 'rev-parse', '--verify', 'refs/heads/verify-branch'], { encoding: 'utf8' }).trim()
    assert(worldBranch === commitValue.oid, `world re-read refs/heads/verify-branch mismatch: ${worldBranch}`)
    step(`branchCreate RPC round-trip OK: verify-branch @ ${String(branchCreate.value.oid).slice(0, 7)}, world re-read matches`)

    const branchExists = await gitRpc(ctx.origin, apiCookie, 'git/branchCreate', { options: { name: 'verify-branch' } })
    assert(branchExists.ok === false && branchExists.error?.code === 'git/branch-exists',
      `duplicate branchCreate should be git/branch-exists: ${JSON.stringify(branchExists)}`)
    step('branchCreate duplicate OK: git/branch-exists (typed pre-check on the real host)')

    const worktreeAdd = await gitRpc(ctx.origin, apiCookie, 'git/worktreeAdd', { options: { path: fixtureWt, newBranch: 'verify-wt' } })
    assert(worktreeAdd.ok === true, `git/worktreeAdd failed: ${JSON.stringify(worktreeAdd)}`)
    assert(worktreeAdd.value?.branch === 'verify-wt' && /^[0-9a-f]{40}$/.test(worktreeAdd.value?.head ?? ''),
      `git/worktreeAdd value wrong: ${JSON.stringify(worktreeAdd.value)}`)
    const worldWtBranch = execFileSync('git', ['-C', fixtureWt, 'symbolic-ref', '--quiet', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
    assert(worldWtBranch === 'verify-wt', `world re-read worktree HEAD mismatch: ${worldWtBranch}`)
    step(`worktreeAdd RPC round-trip OK: ${worktreeAdd.value.path} on verify-wt, world re-read matches`)

    const worktreeList = await gitRpc(ctx.origin, apiCookie, 'git/worktreeList', {})
    assert(worktreeList.ok === true && Array.isArray(worktreeList.value?.worktrees) && worktreeList.value.worktrees.length === 2,
      `git/worktreeList should list main + new worktree: ${JSON.stringify(worktreeList.value)}`)
    const wtEntry = worktreeList.value.worktrees.find((entry) => fixtureNorm(entry?.path) === fixtureNorm(fixtureWt))
    const mainEntry = worktreeList.value.worktrees.find((entry) => fixtureNorm(entry?.path) === fixtureNorm(fixtureRepo))
    assert(wtEntry?.branch === 'verify-wt' && wtEntry?.bare === false && wtEntry?.detached === false && wtEntry?.locked === false,
      `worktreeList entry for the new worktree wrong: ${JSON.stringify(wtEntry)}`)
    assert(mainEntry?.branch === 'main' && mainEntry?.head === commitValue.oid,
      `worktreeList entry for the main worktree wrong: ${JSON.stringify(mainEntry)}`)
    step('worktreeList RPC round-trip OK: main + verify-wt entries with branch/head/bare/detached/locked fields')

    const branchSwitch = await gitRpc(ctx.origin, apiCookie, 'git/branchSwitch', { name: 'verify-branch' })
    assert(branchSwitch.ok === true && branchSwitch.value?.from === 'main' && branchSwitch.value?.to === 'verify-branch',
      `git/branchSwitch failed: ${JSON.stringify(branchSwitch)}`)
    const worldHeadBranch = execFileSync('git', ['-C', fixtureRepo, 'symbolic-ref', '--quiet', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
    assert(worldHeadBranch === 'verify-branch', `world re-read HEAD after switch mismatch: ${worldHeadBranch}`)
    step('branchSwitch RPC round-trip OK: main → verify-branch, world re-read matches')

    const tagCreate = await gitRpc(ctx.origin, apiCookie, 'git/tagCreate', { options: { name: 'verify-tag', message: 'verify annotated tag' } })
    assert(tagCreate.ok === true && tagCreate.value?.name === 'verify-tag' && tagCreate.value?.annotated === true
      && /^[0-9a-f]{40}$/.test(tagCreate.value?.oid ?? ''),
      `git/tagCreate failed: ${JSON.stringify(tagCreate)}`)
    const worldTagType = execFileSync('git', ['-C', fixtureRepo, 'cat-file', '-t', 'verify-tag'], { encoding: 'utf8' }).trim()
    assert(worldTagType === 'tag', `world re-read tag object type mismatch: ${worldTagType}`)
    step(`tagCreate RPC round-trip OK: annotated verify-tag peeled @ ${String(tagCreate.value.oid).slice(0, 7)}, world re-read matches`)

    const tagExists = await gitRpc(ctx.origin, apiCookie, 'git/tagCreate', { options: { name: 'verify-tag' } })
    assert(tagExists.ok === false && tagExists.error?.code === 'git/tag-exists',
      `duplicate tagCreate should be git/tag-exists: ${JSON.stringify(tagExists)}`)
    step('tagCreate duplicate OK: git/tag-exists')

    const switchBack = await gitRpc(ctx.origin, apiCookie, 'git/branchSwitch', { name: 'main' })
    assert(switchBack.ok === true && switchBack.value?.to === 'main',
      `git/branchSwitch back to main failed: ${JSON.stringify(switchBack)}`)
    assert(execFileSync('git', ['-C', fixtureRepo, 'symbolic-ref', '--quiet', '--short', 'HEAD'], { encoding: 'utf8' }).trim() === 'main',
      'world re-read HEAD should be back on main')
    step('branchSwitch back to main OK')

    // verify-branch 与 main 同指（K 链提交后未再前进）⇒ -d 可删（wasMerged=true）。
    const branchDelete = await gitRpc(ctx.origin, apiCookie, 'git/branchDelete', { options: { name: 'verify-branch' } })
    assert(branchDelete.ok === true && branchDelete.value?.deleted === 'verify-branch' && branchDelete.value?.wasMerged === true,
      `git/branchDelete failed: ${JSON.stringify(branchDelete)}`)
    let branchGone = false
    try {
      execFileSync('git', ['-C', fixtureRepo, 'rev-parse', '--verify', '--quiet', 'refs/heads/verify-branch'], { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch {
      branchGone = true
    }
    assert(branchGone, 'world re-read: refs/heads/verify-branch should be gone after delete')
    step('branchDelete RPC round-trip OK: verify-branch deleted (wasMerged=true), world re-read gone')

    const branchMissing = await gitRpc(ctx.origin, apiCookie, 'git/branchDelete', { options: { name: 'verify-branch' } })
    assert(branchMissing.ok === false && branchMissing.error?.code === 'git/branch-not-found',
      `deleting a missing branch should be git/branch-not-found: ${JSON.stringify(branchMissing)}`)
    step('branchDelete missing OK: git/branch-not-found')

    const tagDelete = await gitRpc(ctx.origin, apiCookie, 'git/tagDelete', { name: 'verify-tag' })
    assert(tagDelete.ok === true && tagDelete.value?.deleted === 'verify-tag',
      `git/tagDelete failed: ${JSON.stringify(tagDelete)}`)
    let tagGone = false
    try {
      execFileSync('git', ['-C', fixtureRepo, 'cat-file', '-e', 'verify-tag'], { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch {
      tagGone = true
    }
    assert(tagGone, 'world re-read: verify-tag should be gone after delete')
    step('tagDelete RPC round-trip OK: verify-tag deleted, world re-read gone')

    const tagMissing = await gitRpc(ctx.origin, apiCookie, 'git/tagDelete', { name: 'verify-tag' })
    assert(tagMissing.ok === false && tagMissing.error?.code === 'git/tag-not-found',
      `deleting a missing tag should be git/tag-not-found: ${JSON.stringify(tagMissing)}`)
    step('tagDelete missing OK: git/tag-not-found')

    // force 双闸 host 半的真宿主面：force=true 无 acknowledged ⇒ git/bad-request
    // 'force-unacknowledged'（守卫最前，零命令——夹具此时连 upstream 都没有也不影响）。
    const forceUnack = await gitRpc(ctx.origin, apiCookie, 'git/push', {
      options: { setUpstream: false, force: true, acknowledged: false },
    })
    assert(forceUnack.ok === false && forceUnack.error?.code === 'git/bad-request',
      `force push without acknowledgement should be git/bad-request: ${JSON.stringify(forceUnack)}`)
    assert(forceUnack.error?.details?.reason === 'force-unacknowledged',
      `force-unacknowledged reason should cross the wire: ${JSON.stringify(forceUnack.error)}`)
    step('push force guard OK: force without acknowledged rejected as git/bad-request force-unacknowledged')

    const worktreeRemove = await gitRpc(ctx.origin, apiCookie, 'git/worktreeRemove', { options: { path: fixtureWt } })
    assert(worktreeRemove.ok === true && fixtureNorm(worktreeRemove.value?.removed) === fixtureNorm(fixtureWt),
      `git/worktreeRemove failed: ${JSON.stringify(worktreeRemove)}`)
    assert(!existsSync(fixtureWt), `worktree directory should be gone after remove: ${fixtureWt}`)
    const worktreeListAfter = await gitRpc(ctx.origin, apiCookie, 'git/worktreeList', {})
    assert(worktreeListAfter.ok === true && worktreeListAfter.value?.worktrees?.length === 1,
      `worktreeList should fall back to the main worktree only: ${JSON.stringify(worktreeListAfter.value)}`)
    step('worktreeRemove RPC round-trip OK: directory gone, worktreeList back to 1 entry')

    const worktreeMissing = await gitRpc(ctx.origin, apiCookie, 'git/worktreeRemove', { options: { path: fixtureWt } })
    assert(worktreeMissing.ok === false && worktreeMissing.error?.code === 'git/worktree-failed',
      `removing a missing worktree should be git/worktree-failed: ${JSON.stringify(worktreeMissing)}`)
    step('worktreeRemove missing OK: git/worktree-failed')
}

/** 阶段⑩（§5.95 断言 M：历史面六方法各一条真宿主往返 + 时间旅行冲突真宿主形状；world 重读助手经 ctx——定义提升至 phaseFixture）。 */
async function phaseHistory(ctx) {
  const { apiCookie, fixtureRepo, worldGit, worldStatusPorcelain, worldStaged, pseudoHeadExists } = ctx
  // K 链提交的 oid（phaseCommit 落 ctx.commitOid——以 commitValue.oid 形状别名保持段内原文）。
  const commitValue = { oid: ctx.commitOid }
    // ── 5.95 断言 M（v2 批次二 §4.7 verify-load 扩展）：历史面六方法各一条真宿主
    //        往返 + 时间旅行冲突真宿主形状。world 重读纪律同 K/L：每个写断言后用独立
    //        git 进程重读 HEAD/refs/工作区，不信 RPC 自述。夹具当前 HEAD = main @
    //        commitValue.oid（K 链提交），clean。

    // M-1 blame：chain.txt（K 链提交的单行文件）→ world 首段 oid 对照。
    const blame = await gitRpc(ctx.origin, apiCookie, 'git/blame', { options: { path: 'chain.txt' } })
    assert(blame.ok === true, `git/blame failed: ${JSON.stringify(blame)}`)
    assert(blame.value?.truncated === false && blame.value?.lineCount === 1
      && Array.isArray(blame.value?.ranges) && blame.value.ranges.length === 1
      && Array.isArray(blame.value?.commits) && blame.value.commits.length === 1,
    `git/blame value wrong for a one-line file: ${JSON.stringify(blame.value)}`)
    const worldBlameFirst = worldGit('blame', '--porcelain', '--', 'chain.txt').split('\n')[0] ?? ''
    const worldBlameOid = worldBlameFirst.split(' ')[0] ?? ''
    assert(/^[0-9a-f]{40}$/.test(worldBlameOid) && blame.value.ranges[0]?.oid === worldBlameOid,
      `git/blame range oid should match world re-read git blame --porcelain: ${String(blame.value?.ranges?.[0]?.oid)} vs ${worldBlameOid}`)
    assert(blame.value.commits[0]?.oid === worldBlameOid, 'git/blame commits[0].oid should match world re-read')
    step(`blame RPC round-trip OK: chain.txt @ ${worldBlameOid.slice(0, 7)} (world re-read git blame --porcelain matches)`)

    // M-2 compareBranches：world 建分支 verify-cmp @ commitValue + main 前进一笔 →
    // ahead = main 独有 1 笔、behind = 0、mergeBase = verify-cmp。
    worldGit('branch', 'verify-cmp', commitValue.oid)
    writeFileSync(join(fixtureRepo, 'cmp.txt'), 'dsh verify-load compare seed\n')
    worldGit('add', 'cmp.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load compare commit')
    const cmpOid = worldGit('rev-parse', 'HEAD')
    const compare = await gitRpc(ctx.origin, apiCookie, 'git/compareBranches', { options: { base: 'verify-cmp', compare: 'main' } })
    assert(compare.ok === true, `git/compareBranches failed: ${JSON.stringify(compare)}`)
    assert(compare.value?.aheadCount === 1 && compare.value?.behindCount === 0
      && Array.isArray(compare.value?.ahead) && compare.value.ahead.length === 1
      && compare.value.ahead[0]?.oid === cmpOid,
    `git/compareBranches value wrong: ${JSON.stringify(compare.value)}`)
    assert(compare.value?.mergeBase === commitValue.oid,
      `mergeBase should equal world git merge-base (verify-cmp): ${String(compare.value?.mergeBase)} vs ${commitValue.oid}`)
    assert(worldGit('merge-base', 'verify-cmp', 'main') === compare.value.mergeBase,
      'mergeBase should match world re-read git merge-base')
    step('compareBranches RPC round-trip OK: main ahead 1 of verify-cmp, mergeBase world-matched')

    // M-3 reset 三档 world 重读（K 链夹具是真仓库，reset 目标 = 对比提交链）。
    writeFileSync(join(fixtureRepo, 'cmp2.txt'), 'dsh verify-load reset seed\n')
    worldGit('add', 'cmp2.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load reset commit')
    const cmp2Oid = worldGit('rev-parse', 'HEAD')
    const resetSoft = await gitRpc(ctx.origin, apiCookie, 'git/reset', {
      options: { kind: 'soft', target: 'HEAD~1', acknowledged: true, baseRevision: cmp2Oid },
    })
    assert(resetSoft.ok === true && resetSoft.value?.op === 'reset'
      && resetSoft.value?.oldOid === cmp2Oid && resetSoft.value?.newOid === cmpOid,
    `git/reset soft failed: ${JSON.stringify(resetSoft)}`)
    assert(worldGit('rev-parse', 'HEAD') === cmpOid && worldStaged().length === 1,
      `after reset --soft the world should be HEAD=cmpOid with 1 staged entry (got porcelain ${JSON.stringify(worldStatusPorcelain())})`)
    step('reset soft RPC OK: HEAD stepped back, cmp2.txt staged (world re-read)')

    const resetHard = await gitRpc(ctx.origin, apiCookie, 'git/reset', {
      options: { kind: 'hard', target: null, acknowledged: true, baseRevision: cmpOid },
    })
    assert(resetHard.ok === true && resetHard.value?.op === 'reset' && resetHard.value?.newOid === cmpOid,
      `git/reset hard failed: ${JSON.stringify(resetHard)}`)
    assert(worldGit('rev-parse', 'HEAD') === cmpOid && worldStatusPorcelain() === '',
      'after reset --hard the world should be clean at cmpOid (cmp2.txt gone from index and worktree)')
    step('reset hard RPC OK: index and worktree reset, world clean')

    // 无 acknowledged ⇒ git/bad-request 'unacknowledged'（零命令——HEAD 不动）。
    const resetUnack = await gitRpc(ctx.origin, apiCookie, 'git/reset', {
      options: { kind: 'hard', target: null, acknowledged: false, baseRevision: cmpOid },
    })
    assert(resetUnack.ok === false && resetUnack.error?.code === 'git/bad-request'
      && resetUnack.error?.details?.reason === 'unacknowledged',
    `reset hard without acknowledgement should be git/bad-request unacknowledged: ${JSON.stringify(resetUnack)}`)
    assert(worldGit('rev-parse', 'HEAD') === cmpOid, 'rejected reset should execute zero commands (HEAD unchanged)')
    step('reset guard OK: hard without acknowledged rejected (zero commands)')

    writeFileSync(join(fixtureRepo, 'cmp3.txt'), 'dsh verify-load mixed seed\n')
    worldGit('add', 'cmp3.txt')
    const resetMixed = await gitRpc(ctx.origin, apiCookie, 'git/reset', {
      options: { kind: 'mixed', target: null, acknowledged: true, baseRevision: worldGit('rev-parse', 'HEAD') },
    })
    assert(resetMixed.ok === true && resetMixed.value?.op === 'reset',
      `git/reset mixed failed: ${JSON.stringify(resetMixed)}`)
    assert(worldStaged().length === 0 && worldStatusPorcelain() === '?? cmp3.txt',
      `after reset --mixed the staged entry should be untracked in the world: ${JSON.stringify(worldStatusPorcelain())}`)
    step('reset mixed RPC OK: staged entry returned to the worktree as untracked (world re-read)')
    rmSync(join(fixtureRepo, 'cmp3.txt'), { force: true })

    // M-4 cherryPick 冲突 ⇒ git/merge-conflict 真宿主形状 + 叠加拒绝 + abort 复原。
    worldGit('checkout', '-q', '-b', 'verify-cp')
    writeFileSync(join(fixtureRepo, 'seed.md'), 'cp branch edit\n')
    worldGit('add', 'seed.md')
    worldGit('commit', '-q', '-m', 'chore: verify-load cp edit')
    const cpOid = worldGit('rev-parse', 'HEAD')
    worldGit('checkout', '-q', 'main')
    writeFileSync(join(fixtureRepo, 'seed.md'), 'main edit\n')
    worldGit('add', 'seed.md')
    worldGit('commit', '-q', '-m', 'chore: verify-load main edit')
    const mainEditOid = worldGit('rev-parse', 'HEAD')
    const cpConflict = await gitRpc(ctx.origin, apiCookie, 'git/cherryPick', {
      options: { oid: cpOid, acknowledged: true, baseRevision: mainEditOid },
    })
    assert(cpConflict.ok === false && cpConflict.error?.code === 'git/merge-conflict',
      `conflicting cherryPick should be git/merge-conflict: ${JSON.stringify(cpConflict)}`)
    const worldUnmerged = worldGit('diff', '--name-only', '--diff-filter=U').split('\n').filter((line) => line !== '')
    assert(cpConflict.error?.details?.op === 'cherry-pick'
      && Array.isArray(cpConflict.error?.details?.conflicted)
      && JSON.stringify(cpConflict.error.details.conflicted) === JSON.stringify(worldUnmerged)
      && cpConflict.error?.details?.abortable === true,
    `merge-conflict details should carry op/conflicted(world diff-filter=U)/abortable: ${JSON.stringify(cpConflict.error)}`)
    assert(pseudoHeadExists('CHERRY_PICK_HEAD') === true && pseudoHeadExists('REVERT_HEAD') === false,
      'world re-read: CHERRY_PICK_HEAD should exist (and REVERT_HEAD not) after the conflicting pick')
    assert(worldGit('rev-parse', 'HEAD') === mainEditOid, 'HEAD should not advance on a conflicted pick')
    step('cherryPick conflict OK: git/merge-conflict real-host shape (conflicted world-matched, abortable)')

    const cpOverlap = await gitRpc(ctx.origin, apiCookie, 'git/cherryPick', {
      options: { oid: cpOid, acknowledged: true, baseRevision: worldGit('rev-parse', 'HEAD') },
    })
    assert(cpOverlap.ok === false && cpOverlap.error?.code === 'git/operation-in-progress'
      && cpOverlap.error?.details?.op === 'cherry-pick',
    `overlapping cherryPick during an in-progress pick should be git/operation-in-progress: ${JSON.stringify(cpOverlap)}`)
    const resetOverlap = await gitRpc(ctx.origin, apiCookie, 'git/reset', {
      options: { kind: 'soft', target: null, acknowledged: true, baseRevision: worldGit('rev-parse', 'HEAD') },
    })
    assert(resetOverlap.ok === false && resetOverlap.error?.code === 'git/operation-in-progress',
      `reset during an in-progress pick should be git/operation-in-progress: ${JSON.stringify(resetOverlap)}`)
    step('operation-in-progress OK: overlapping cherryPick and reset both rejected (CHERRY_PICK_HEAD present)')

    const abort = await gitRpc(ctx.origin, apiCookie, 'git/abortOperation', {})
    assert(abort.ok === true && abort.value?.aborted === 'cherry-pick',
      `git/abortOperation failed: ${JSON.stringify(abort)}`)
    assert(worldGit('rev-parse', 'HEAD') === mainEditOid && !pseudoHeadExists('CHERRY_PICK_HEAD')
      && worldStatusPorcelain() === ''
      && readFileSync(join(fixtureRepo, 'seed.md'), 'utf8') === 'main edit\n',
    'world re-read after abort: HEAD restored, intermediate state cleared, worktree clean, seed.md back to the main edit')
    step('abortOperation OK: world restored to the pre-pick HEAD (CHERRY_PICK_HEAD cleared)')

    const abortAgain = await gitRpc(ctx.origin, apiCookie, 'git/abortOperation', {})
    assert(abortAgain.ok === true && abortAgain.value?.aborted === null,
      `idempotent abortOperation should return aborted=null: ${JSON.stringify(abortAgain)}`)
    step('abortOperation idempotent OK: aborted=null with no intermediate state')

    // M-5 cherryPick 成功路径（非冲突提交摘到 main）：world HEAD 前进 + 文件落盘。
    worldGit('checkout', '-q', 'verify-cp')
    writeFileSync(join(fixtureRepo, 'cpfile.txt'), 'dsh verify-load cp file\n')
    worldGit('add', 'cpfile.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load cp file')
    const cpFileOid = worldGit('rev-parse', 'HEAD')
    worldGit('checkout', '-q', 'main')
    const cpOk = await gitRpc(ctx.origin, apiCookie, 'git/cherryPick', {
      options: { oid: cpFileOid, acknowledged: true, baseRevision: worldGit('rev-parse', 'HEAD') },
    })
    assert(cpOk.ok === true && cpOk.value?.op === 'cherry-pick' && cpOk.value?.oldOid === mainEditOid
      && cpOk.value?.newOid === worldGit('rev-parse', 'HEAD'),
    `git/cherryPick success path failed: ${JSON.stringify(cpOk)}`)
    assert(existsSync(join(fixtureRepo, 'cpfile.txt')) && worldStatusPorcelain() === '',
      'world re-read after the pick: cpfile.txt present and worktree clean')
    const pickedOid = worldGit('rev-parse', 'HEAD')
    step('cherryPick success RPC OK: HEAD advanced, cpfile.txt landed (world re-read)')

    // M-6 revert：逆向摘到的提交（文件消失，world HEAD 前进）；空 revert ⇒ git-error op revert。
    const revert = await gitRpc(ctx.origin, apiCookie, 'git/revert', {
      options: { oid: pickedOid, acknowledged: true, baseRevision: pickedOid },
    })
    assert(revert.ok === true && revert.value?.op === 'revert' && revert.value?.oldOid === pickedOid,
      `git/revert failed: ${JSON.stringify(revert)}`)
    assert(!existsSync(join(fixtureRepo, 'cpfile.txt')) && worldStatusPorcelain() === ''
      && worldGit('rev-parse', 'HEAD') === revert.value?.newOid,
    'world re-read after revert: cpfile.txt gone, worktree clean, HEAD advanced to the revert commit')
    const revertHead = worldGit('rev-parse', 'HEAD')
    const emptyRevert = await gitRpc(ctx.origin, apiCookie, 'git/revert', {
      options: { oid: pickedOid, acknowledged: true, baseRevision: revertHead },
    })
    assert(emptyRevert.ok === false && emptyRevert.error?.code === 'git/git-error'
      && emptyRevert.error?.details?.op === 'revert',
    `an empty revert (already reverted) should be git-error op=revert: ${JSON.stringify(emptyRevert)}`)
    assert(worldGit('rev-parse', 'HEAD') === revertHead && worldStatusPorcelain() === '' && !pseudoHeadExists('REVERT_HEAD'),
      'world re-read after the empty revert: HEAD unchanged, no intermediate state left')
    step('revert RPC OK: picked commit reverted (world re-read) + empty revert ⇒ git-error op=revert')
}

/** 阶段⑪（§5.97 断言 N：提交链路与护栏七方法各一条真宿主往返 + 密钥硬阻断真宿主形状）。 */
async function phaseCommitGuards(ctx) {
  const { apiCookie, fixtureRepo, worldGit, worldStatusPorcelain } = ctx
    // ── 5.97 断言 N（v2 批次三 §5.7 verify-load 扩展）：提交链路与护栏七方法各一条
    //        真宿主往返 + 密钥硬阻断真宿主形状。world 重读纪律同 K/L/M。夹具当前
    //        HEAD = main @ revertHead（M 链收尾），clean。──
    const worldCommitCount = () => Number(worldGit('rev-list', '--count', '--all'))
    const restoreStaged = (...paths) => execFileSync('git', ['restore', '--staged', '--', ...paths], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })

    // N-1 stagePatch：对 chain.txt 的单 hunk patch → world 重读 staged diff 只含选中行。
    const stagePatch = await gitRpc(ctx.origin, apiCookie, 'git/stagePatch', {
      options: {
        path: 'chain.txt',
        patch: [
          'diff --git a/chain.txt b/chain.txt',
          '--- a/chain.txt',
          '+++ b/chain.txt',
          '@@ -1 +1 @@',
          '-dsh verify-load commit chain',
          '+chain patched by stagePatch',
          '',
        ].join('\n'),
      },
    })
    assert(stagePatch.ok === true && stagePatch.value?.staged === 1,
      `git/stagePatch failed: ${JSON.stringify(stagePatch)}`)
    const worldStagedDiff = execFileSync('git', ['diff', '--cached', '--', 'chain.txt'], { cwd: fixtureRepo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    assert(worldStagedDiff.includes('+chain patched by stagePatch')
      && !worldStagedDiff.includes('patched by stagePatch patch'),
    `world re-read staged diff should carry the applied hunk: ${JSON.stringify(worldStagedDiff)}`)
    step('stagePatch RPC round-trip OK: hunk applied to the index, world re-read matches')
    restoreStaged('chain.txt')

    // N-2 scanStaged 密钥样例（AWS 文档假值）：blocked + redactedMatch 无明文 +
    //     commit 密钥硬阻断（D5=A overridable:false，world 零提交）。
    writeFileSync(join(fixtureRepo, 'secret-sample.txt'), 'aws_access_key_id = AKIAIOSFODNN7EXAMPLE\n')
    execFileSync('git', ['add', '--', 'secret-sample.txt'], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })
    const scanStaged = await gitRpc(ctx.origin, apiCookie, 'git/scanStaged', {})
    assert(scanStaged.ok === true && scanStaged.value?.blocked === true,
      `git/scanStaged should block the staged secret: ${JSON.stringify(scanStaged)}`)
    const secretViolation = (scanStaged.value?.violations ?? []).find((v) => v.kind === 'secret' && v.path === 'secret-sample.txt')
    assert(secretViolation !== undefined && typeof secretViolation.redactedMatch === 'string'
      && secretViolation.redactedMatch.startsWith('AKIA')
      && !secretViolation.redactedMatch.includes('IOSFODNN7EXAMPLE'),
    `secret violation should carry a redacted match without plaintext: ${JSON.stringify(secretViolation)}`)
    step('scanStaged RPC OK: secret blocked, redactedMatch masked (no plaintext crossing the wire)')
    const commitsBeforeBlock = worldCommitCount()
    const blockedCommit = await gitRpc(ctx.origin, apiCookie, 'git/commit', {
      options: { message: 'feat: sneak the key', amend: false, skipHooks: false },
    })
    assert(blockedCommit.ok === false && blockedCommit.error?.code === 'git/commit-blocked',
      `commit with a staged secret should be git/commit-blocked: ${JSON.stringify(blockedCommit)}`)
    assert(blockedCommit.error?.details?.overridable === false
      && Array.isArray(blockedCommit.error?.details?.violations)
      && blockedCommit.error.details.violations.some((v) => v.kind === 'secret'),
    `commit-blocked details should carry overridable:false + secret violations (D5=A): ${JSON.stringify(blockedCommit.error)}`)
    assert(worldCommitCount() === commitsBeforeBlock,
      'commit-blocked should execute zero commits (world re-read commit count unchanged)')
    step('commit secret hard-block OK: git/commit-blocked overridable=false (D5=A), zero commands')
    restoreStaged('secret-sample.txt')
    rmSync(join(fixtureRepo, 'secret-sample.txt'), { force: true })

    // N-3 repoDiagnostics：夹具钉死 autocrlf=false（§1 步）→ config 回读 + 抽样形状。
    const repoDiagnostics = await gitRpc(ctx.origin, apiCookie, 'git/repoDiagnostics', {})
    assert(repoDiagnostics.ok === true, `git/repoDiagnostics failed: ${JSON.stringify(repoDiagnostics)}`)
    assert(repoDiagnostics.value?.autocrlf === 'false' && repoDiagnostics.value?.coreEol === null
      && Number.isInteger(repoDiagnostics.value?.worktreeCrlfCount)
      && Array.isArray(repoDiagnostics.value?.mixedEolFiles),
    `git/repoDiagnostics value wrong: ${JSON.stringify(repoDiagnostics.value)}`)
    step(`repoDiagnostics RPC OK: autocrlf=false (pinned fixture), crlfCount=${String(repoDiagnostics.value.worktreeCrlfCount)}, mixed list=${JSON.stringify(repoDiagnostics.value.mixedEolFiles)}`)

    // N-4 stashPush/stashList/stashPop 全链（D4=B 缺省含 untracked）：world 重读。
    writeFileSync(join(fixtureRepo, 'stash-file.txt'), 'dsh verify-load stash payload\n')
    const worldStashCount = () => worldGit('stash', 'list', '--format=%H').split('\n').filter((line) => line !== '').length
    const stashPush = await gitRpc(ctx.origin, apiCookie, 'git/stashPush', {
      options: { includeUntracked: true, message: 'verify stash' },
    })
    assert(stashPush.ok === true && stashPush.value?.index === 0,
      `git/stashPush failed: ${JSON.stringify(stashPush)}`)
    assert(worldStashCount() === 1 && worldStatusPorcelain() === ''
      && !existsSync(join(fixtureRepo, 'stash-file.txt')),
    `world after stashPush: stash listed, worktree clean, untracked gone (porcelain ${JSON.stringify(worldStatusPorcelain())})`)
    step('stashPush RPC round-trip OK: untracked included (D4=B), world re-read clean with 1 stash entry')

    const stashList = await gitRpc(ctx.origin, apiCookie, 'git/stashList', {})
    assert(stashList.ok === true && Array.isArray(stashList.value?.stashes) && stashList.value.stashes.length === 1,
      `git/stashList failed: ${JSON.stringify(stashList)}`)
    const stashEntry = stashList.value.stashes[0]
    const worldStashOid = worldGit('rev-parse', 'stash@{0}')
    assert(stashEntry.index === 0 && stashEntry.oid === worldStashOid
      && stashEntry.message.includes('verify stash')
      && !Number.isNaN(Date.parse(stashEntry.authoredAt)),
    `stashList entry wrong vs world re-read: ${JSON.stringify(stashEntry)} vs ${worldStashOid}`)
    step('stashList RPC round-trip OK: index/oid world-matched, message/authoredAt shaped')

    const stashPop = await gitRpc(ctx.origin, apiCookie, 'git/stashPop', { options: {} })
    assert(stashPop.ok === true && stashPop.value?.index === 0,
      `git/stashPop failed: ${JSON.stringify(stashPop)}`)
    assert(readFileSync(join(fixtureRepo, 'stash-file.txt'), 'utf8') === 'dsh verify-load stash payload\n'
      && worldStashCount() === 0,
    'world after stashPop: payload restored, stash list empty')
    step('stashPop RPC round-trip OK: payload restored, stash cleared (world re-read)')

    // N-5 stashPop 冲突 ⇒ git/merge-conflict（op 'stash-pop'，批次二注册的码在本批
    //     语义行消费）且 **stash 未丢**（git 语义，§5.10）。
    writeFileSync(join(fixtureRepo, 'conflict-stash.txt'), 'base\n')
    execFileSync('git', ['add', '--', 'conflict-stash.txt'], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })
    execFileSync('git', ['commit', '-q', '-m', 'chore: verify-load stash conflict base'], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })
    writeFileSync(join(fixtureRepo, 'conflict-stash.txt'), 'stashed\n')
    const conflictStash = await gitRpc(ctx.origin, apiCookie, 'git/stashPush', { options: { includeUntracked: true, message: 'conflict stash' } })
    assert(conflictStash.ok === true, `git/stashPush (conflict fixture) failed: ${JSON.stringify(conflictStash)}`)
    writeFileSync(join(fixtureRepo, 'conflict-stash.txt'), 'mainline\n')
    execFileSync('git', ['add', '--', 'conflict-stash.txt'], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })
    execFileSync('git', ['commit', '-q', '-m', 'chore: verify-load stash conflict mainline'], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })
    const stashPopConflict = await gitRpc(ctx.origin, apiCookie, 'git/stashPop', { options: {} })
    assert(stashPopConflict.ok === false && stashPopConflict.error?.code === 'git/merge-conflict',
      `conflicting stashPop should be git/merge-conflict: ${JSON.stringify(stashPopConflict)}`)
    const worldUnmergedStash = worldGit('diff', '--name-only', '--diff-filter=U').split('\n').filter((line) => line !== '')
    assert(stashPopConflict.error?.details?.op === 'stash-pop'
      && JSON.stringify(stashPopConflict.error?.details?.conflicted) === JSON.stringify(worldUnmergedStash)
      && stashPopConflict.error?.details?.abortable === false,
    `merge-conflict details should carry op='stash-pop'/conflicted(world)/abortable:false: ${JSON.stringify(stashPopConflict.error)}`)
    assert(worldStashCount() === 1,
      'world re-read: the stash entry must survive a conflicted pop (git semantics, plan §5.10)')
    step('stashPop conflict OK: git/merge-conflict op=stash-pop, stash retained (world re-read)')
    execFileSync('git', ['reset', '--hard', '-q'], { cwd: fixtureRepo, stdio: ['ignore', 'pipe', 'pipe'] })

    // N-6 stashDrop danger 闸：无 acknowledged ⇒ git/bad-request 'unacknowledged'
    //     （零命令——stash 仍在）；acknowledged ⇒ 删除（world 重读清空）；再删 ⇒
    //     git/stash-not-found。
    const stashDropUnack = await gitRpc(ctx.origin, apiCookie, 'git/stashDrop', { options: { index: 0, acknowledged: false } })
    assert(stashDropUnack.ok === false && stashDropUnack.error?.code === 'git/bad-request'
      && stashDropUnack.error?.details?.reason === 'unacknowledged',
    `stashDrop without acknowledgement should be git/bad-request unacknowledged: ${JSON.stringify(stashDropUnack)}`)
    assert(worldStashCount() === 1, 'rejected stashDrop should execute zero commands (stash entry unchanged)')
    step('stashDrop guard OK: unacknowledged rejected (zero commands)')
    const stashDrop = await gitRpc(ctx.origin, apiCookie, 'git/stashDrop', { options: { index: 0, acknowledged: true } })
    assert(stashDrop.ok === true && stashDrop.value?.index === 0,
      `git/stashDrop failed: ${JSON.stringify(stashDrop)}`)
    assert(worldStashCount() === 0, 'world re-read: stash list empty after the acknowledged drop')
    step('stashDrop RPC round-trip OK: stash entry dropped (world re-read)')
    const stashDropMissing = await gitRpc(ctx.origin, apiCookie, 'git/stashDrop', { options: { index: 0, acknowledged: true } })
    assert(stashDropMissing.ok === false && stashDropMissing.error?.code === 'git/stash-not-found'
      && stashDropMissing.error?.details?.index === 0,
    `dropping a missing stash should be git/stash-not-found: ${JSON.stringify(stashDropMissing)}`)
    step('stashDrop missing OK: git/stash-not-found (typed pre-check on the real host)')
}

/** 阶段⑫（§5.985 断言 O：体验集成六方法各一条真宿主断言——createPr/prForBranch 只断负路径）。 */
async function phaseExperience(ctx) {
  const { apiCookie, fixtureRepo, fixtureBare, worldGit, fixtureNorm } = ctx
    // ── 5.985 断言 O（v2 批次四 §6.7 verify-load 扩展）：体验集成六方法各一条真宿主
    //        断言。createPr/prForBranch 只断负路径（评审定案：ghCommand 已在 profile
    //        补丁钉到解析不到的固件名 dshgit-fixture-no-such-gh）。world 重读纪律同
    //        K/L/M/N：每个状态断言用独立 git 进程重读，不信 RPC 自述。
    // O-1 initRepository 负路径：钉死的 workspaceOverride 已是仓库 ⇒ git/init-failed
    //     reason='already-a-repository'（零命令——world 重读 HEAD 不动）。正路径由
    //     admin-repo.spec.ts 真临时目录承载（单宿主单 Config 无法在本列给出非仓库
    //     工作区——§6.7 的现实约束，见文件头 O 段注记）。
    const headBeforeInit = worldGit('rev-parse', 'HEAD')
    const initFailed = await gitRpc(ctx.origin, apiCookie, 'git/initRepository', {})
    assert(initFailed.ok === false && initFailed.error?.code === 'git/init-failed',
      `initRepository on the pinned existing repository should be git/init-failed: ${JSON.stringify(initFailed)}`)
    assert(initFailed.error?.details?.reason === 'already-a-repository'
      && fixtureNorm(initFailed.error?.details?.path ?? '') === fixtureNorm(fixtureRepo),
    `init-failed details should carry reason=already-a-repository + the pinned path: ${JSON.stringify(initFailed.error)}`)
    assert(worldGit('rev-parse', 'HEAD') === headBeforeInit,
      'rejected initRepository should execute zero commands (world HEAD unchanged)')
    step('initRepository guard OK: git/init-failed already-a-repository on the pinned repo (zero commands)')

    // O-2 submoduleStatus 正路径：world 侧 push main 到姊妹 bare → `git submodule add`
    //     （protocol.file.allow=always——git ≥2.38.1 file 协议限制）→ RPC 列 1 条
    //     clean；oid/recordedOid 与 world `git -C verify-sub rev-parse HEAD` /
    //     `git ls-files -s` 对照。
    worldGit('push', '-q', 'origin', 'main')
    worldGit('-c', 'protocol.file.allow=always', 'submodule', 'add', fixtureBare, 'verify-sub')
    const subStatus = await gitRpc(ctx.origin, apiCookie, 'git/submoduleStatus', {})
    assert(subStatus.ok === true && Array.isArray(subStatus.value?.submodules) && subStatus.value.submodules.length === 1,
      `git/submoduleStatus should list the freshly added submodule: ${JSON.stringify(subStatus)}`)
    const subEntry = subStatus.value.submodules[0]
    const worldSubHead = worldGit('-C', 'verify-sub', 'rev-parse', 'HEAD')
    const worldGitlink = worldGit('ls-files', '-s', 'verify-sub').split(/\s+/)[1] ?? ''
    assert(subEntry.path === 'verify-sub' && subEntry.state === 'clean'
      && /^[0-9a-f]{40}$/.test(subEntry.oid ?? '')
      && subEntry.oid === worldSubHead && subEntry.recordedOid === worldGitlink,
    `submoduleStatus entry should match world re-read (git -C verify-sub rev-parse HEAD / ls-files -s): ${JSON.stringify(subEntry)}`)
    step(`submoduleStatus RPC round-trip OK: verify-sub clean @ ${String(subEntry.oid).slice(0, 7)} (world re-read matches)`)

    // O-3 auditLog 正路径：A–N 链全部写操作的环内记录——newest-first 时序、双出口
    //     （成功 ok:true/code=null 与失败 ok:false+code 并存，§6.5）、字段形状、
    //     **summary 不含 commit message 正文与文件内容的负断言**（§6.10）、since/limit。
    const auditLog = await gitRpc(ctx.origin, apiCookie, 'git/auditLog', { options: {} })
    assert(auditLog.ok === true && Array.isArray(auditLog.value?.entries) && auditLog.value.entries.length >= 10,
      `git/auditLog should surface the accumulated write-op ring: ${JSON.stringify(auditLog)}`)
    const auditEntries = auditLog.value.entries
    for (let i = 1; i < auditEntries.length; i++) {
      assert(Date.parse(auditEntries[i - 1].at) >= Date.parse(auditEntries[i].at),
        `auditLog entries should be newest-first: ${JSON.stringify(auditEntries.slice(0, 3))}`)
    }
    for (const entry of auditEntries) {
      assert(typeof entry.op === 'string' && entry.op !== '' && typeof entry.ok === 'boolean'
        && (entry.code === null || typeof entry.code === 'string')
        && Number.isFinite(entry.durationMs) && typeof entry.summary === 'string'
        && !Number.isNaN(Date.parse(entry.at)),
      `audit entry shape wrong: ${JSON.stringify(entry)}`)
      assert(entry.ok === true ? entry.code === null : typeof entry.code === 'string',
        `audit entry ok/code pairing wrong: ${JSON.stringify(entry)}`)
    }
    const auditOps = new Set(auditEntries.map((entry) => entry.op))
    for (const known of ['stage', 'commit', 'stashPush', 'stashPop', 'stashDrop', 'branchCreate', 'tagCreate', 'cherryPick', 'revert', 'reset']) {
      assert(auditOps.has(known), `audit ring should contain the '${known}' op from the earlier chains; ops seen: ${JSON.stringify([...auditOps])}`)
    }
    assert(auditEntries.some((entry) => entry.ok === false && entry.code === 'git/bad-request'),
      'audit ring should contain failure-exit entries (ok:false + code) from the earlier guard rejections (§6.5 dual-exit hook)')
    const auditDump = JSON.stringify(auditEntries)
    assert(!auditDump.includes('feat: verify-load commit chain'), 'audit summaries must not carry commit message bodies')
    assert(!auditDump.includes('dsh verify-load stash payload'), 'audit summaries must not carry file contents')
    const auditFuture = await gitRpc(ctx.origin, apiCookie, 'git/auditLog', { options: { since: new Date(Date.now() + 60_000).toISOString() } })
    assert(auditFuture.ok === true && auditFuture.value?.entries?.length === 0,
      `auditLog with a future since should be empty: ${JSON.stringify(auditFuture)}`)
    const auditLimited = await gitRpc(ctx.origin, apiCookie, 'git/auditLog', { options: { limit: 1 } })
    assert(auditLimited.ok === true && auditLimited.value?.entries?.length === 1
      && auditLimited.value.entries[0]?.at === auditEntries[0]?.at,
    `auditLog limit=1 should return the newest entry: ${JSON.stringify(auditLimited)}`)
    step(`auditLog RPC round-trip OK: ${String(auditEntries.length)} ring entries (newest-first, dual-exit ok:false in ring, no message/content leak, since/limit filters)`)

    // O-4 generatePrDescription 负路径：无 LLM 路由 ⇒ git/llm-route-unresolved（同
    //     generateCommitMessage 既有负往返形态——本环境无路由，确定性）。
    const prDesc = await gitRpc(ctx.origin, apiCookie, 'git/generatePrDescription', {})
    assert(prDesc.ok === false && prDesc.error?.code === 'git/llm-route-unresolved',
      `generatePrDescription without an LLM route should be git/llm-route-unresolved: ${JSON.stringify(prDesc)}`)
    step('generatePrDescription negative round-trip OK: git/llm-route-unresolved (endpoint served, domain error crosses the wire)')

    // O-5 createPr 只断负路径（评审定案 §6.7/§6.10）：无 acknowledged ⇒ bad-request
    //     'unacknowledged'（零命令，先于 gh 解析）；ghCommand 固件名 ⇒ git/pr-tool-missing。
    const createUnack = await gitRpc(ctx.origin, apiCookie, 'git/createPr', { options: { title: 't', body: 'b', acknowledged: false } })
    assert(createUnack.ok === false && createUnack.error?.code === 'git/bad-request'
      && createUnack.error?.details?.reason === 'unacknowledged',
    `createPr without acknowledgement should be git/bad-request unacknowledged: ${JSON.stringify(createUnack)}`)
    const createMissing = await gitRpc(ctx.origin, apiCookie, 'git/createPr', {
      options: { title: 'verify-load cannot create', body: 'blocked by fixture ghCommand', base: 'main', draft: false, acknowledged: true },
    })
    assert(createMissing.ok === false && createMissing.error?.code === 'git/pr-tool-missing'
      && createMissing.error?.details?.tool === 'gh',
    `createPr with the unresolvable fixture ghCommand should be git/pr-tool-missing tool=gh: ${JSON.stringify(createMissing)}`)
    step('createPr negative paths OK: unacknowledged gate (zero commands) + pr-tool-missing via the pinned fixture ghCommand (success shape lives in pr.spec transport-slice unit tests)')

    // O-6 prForBranch 负路径：ghCommand 固件名 ⇒ git/pr-tool-missing（成功/null 降级
    //     形状由 pr.spec transport 切片单测承载）。
    const prBranch = await gitRpc(ctx.origin, apiCookie, 'git/prForBranch', { branch: 'main' })
    assert(prBranch.ok === false && prBranch.error?.code === 'git/pr-tool-missing'
      && prBranch.error?.details?.tool === 'gh',
    `prForBranch with the unresolvable fixture ghCommand should be git/pr-tool-missing: ${JSON.stringify(prBranch)}`)
    step('prForBranch negative path OK: git/pr-tool-missing via the pinned fixture ghCommand')
}

/** 阶段⑬（§5.99 断言 P：冲突解决面三方法各一条真宿主断言）。 */
async function phaseConflicts(ctx) {
  const { apiCookie, fixtureRepo, worldGit, worldStatusPorcelain, pseudoHeadExists } = ctx
    // ── 5.99 断言 P（v3 批次一 §3.8 verify-load 扩展）：冲突解决面三方法各一条真宿主
    //        断言。world 重读纪律同 K/L/M/N。O-2 留下了 staged 未提交的 submodule
    //        gitlink——先收尾成提交，给 cherry-pick 夹具一个干净起点。
    worldGit('add', '-A')
    worldGit('commit', '-q', '-m', 'chore: verify-load settle submodule')
    const settleOid = worldGit('rev-parse', 'HEAD')
    // UU 夹具前提（§3.8「夹具仓制造 UU 冲突」）：cf.txt 必须先落进 merge base——
    // 双侧各自**修改**同一既有文件才是 UU；双侧各自**新增**同路径是 AA（首跑实测
    // conflictList 回 AA 致 P-2 断言红）。base 版先在 main 提交，再分叉双侧修改。
    writeFileSync(join(fixtureRepo, 'cf.txt'), 'cf base line\n')
    worldGit('add', 'cf.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load cf base')
    worldGit('checkout', '-q', '-b', 'verify-cf')
    writeFileSync(join(fixtureRepo, 'cf.txt'), 'cf branch line\n')
    worldGit('add', 'cf.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load cf branch')
    const cfOid = worldGit('rev-parse', 'HEAD')
    worldGit('checkout', '-q', 'main')
    writeFileSync(join(fixtureRepo, 'cf.txt'), 'cf main line\n')
    worldGit('add', 'cf.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load cf main')
    const cfMainOid = worldGit('rev-parse', 'HEAD')
    const cfPick = await gitRpc(ctx.origin, apiCookie, 'git/cherryPick', {
      options: { oid: cfOid, acknowledged: true, baseRevision: cfMainOid },
    })
    assert(cfPick.ok === false && cfPick.error?.code === 'git/merge-conflict',
      `conflicting cherryPick (P fixture) should be git/merge-conflict: ${JSON.stringify(cfPick)}`)
    assert(pseudoHeadExists('CHERRY_PICK_HEAD') === true && worldGit('rev-parse', 'HEAD') === cfMainOid,
      'world re-read: CHERRY_PICK_HEAD present, HEAD not advanced (intermediate state ready for the P chain)')
    assert(cfMainOid !== settleOid, 'fixture sanity: the cf main edit committed on top of the settled submodule')

    // P-1 operationContinue 负路径：unmerged 未解 ⇒ git/bad-request 'conflicts-remaining'
    //     （零命令——world HEAD 不动、unmerged 仍在）。
    const cfContinueBlocked = await gitRpc(ctx.origin, apiCookie, 'git/operationContinue', {})
    assert(cfContinueBlocked.ok === false && cfContinueBlocked.error?.code === 'git/bad-request'
      && cfContinueBlocked.error?.details?.reason === 'conflicts-remaining',
    `operationContinue with unresolved conflicts should be git/bad-request conflicts-remaining: ${JSON.stringify(cfContinueBlocked)}`)
    const cfUnmerged = worldGit('diff', '--name-only', '--diff-filter=U').split('\n').filter((line) => line !== '')
    assert(worldGit('rev-parse', 'HEAD') === cfMainOid && cfUnmerged.includes('cf.txt'),
      'rejected operationContinue should execute zero commands (HEAD unchanged, unmerged intact)')
    step('operationContinue guard OK: conflicts-remaining on the real host (zero commands)')

    // P-2 conflictList 真宿主形状：UU 条目全字段 + operation='cherry-pick' + abortable，
    //     路径集与 world diff-filter=U 一致。
    const cfList = await gitRpc(ctx.origin, apiCookie, 'git/conflictList', {})
    assert(cfList.ok === true && Array.isArray(cfList.value?.conflicts), `git/conflictList failed: ${JSON.stringify(cfList)}`)
    const cfEntry = cfList.value.conflicts[0]
    assert(cfList.value.conflicts.length === 1 && cfEntry?.path === 'cf.txt' && cfEntry?.code === 'UU'
      && cfEntry?.kind === 'modified' && cfEntry?.oursExists === true && cfEntry?.theirsExists === true,
    `conflictList entry should carry the full UU shape: ${JSON.stringify(cfEntry)}`)
    assert(cfList.value?.operation === 'cherry-pick' && cfList.value?.abortable === true,
      `conflictList should detect the in-progress cherry-pick: ${JSON.stringify(cfList.value)}`)
    assert(JSON.stringify(cfList.value.conflicts.map((e) => e.path)) === JSON.stringify(cfUnmerged),
      'conflictList paths should equal the world diff-filter=U read-back')
    step('conflictList RPC OK: UU entry full shape + operation=cherry-pick, paths world-matched')

    // P-3 conflictResolve（theirs）：RPC resolved 回带 + world 重读 unmerged 清空、
    //     index 落对方侧内容 + git/status.conflicted 空。
    const cfResolve = await gitRpc(ctx.origin, apiCookie, 'git/conflictResolve', {
      options: { choices: [{ path: 'cf.txt', resolution: 'theirs' }] },
    })
    assert(cfResolve.ok === true && JSON.stringify(cfResolve.value?.resolved) === JSON.stringify(['cf.txt']),
      `git/conflictResolve failed: ${JSON.stringify(cfResolve)}`)
    assert(worldGit('diff', '--name-only', '--diff-filter=U').trim() === ''
      && readFileSync(join(fixtureRepo, 'cf.txt'), 'utf8') === 'cf branch line\n'
      && worldGit('ls-files', '-s', '--', 'cf.txt').trim().split(/\s+/)[2] === '0',
    'world re-read after resolve: unmerged cleared, worktree + index carry the theirs side')
    const statusAfterResolve = await gitRpc(ctx.origin, apiCookie, 'git/status', {})
    assert(statusAfterResolve.ok === true && Array.isArray(statusAfterResolve.value?.conflicted)
      && statusAfterResolve.value.conflicted.length === 0,
    `git/status.conflicted should be empty after conflictResolve: ${JSON.stringify(statusAfterResolve.value?.conflicted)}`)
    step('conflictResolve RPC OK: unmerged cleared, theirs side staged, status.conflicted empty (world re-read)')

    // P-4 operationContinue 正路径：done:true + world 重读（HEAD 前进为被摘提交、
    //     序役伪引用清空、工作区干净——GIT_EDITOR=true 防挂起的真宿主面）。
    const cfContinue = await gitRpc(ctx.origin, apiCookie, 'git/operationContinue', {})
    assert(cfContinue.ok === true && cfContinue.value?.op === 'cherry-pick' && cfContinue.value?.done === true
      && Array.isArray(cfContinue.value?.conflicted) && cfContinue.value.conflicted.length === 0,
    `git/operationContinue should complete the pick: ${JSON.stringify(cfContinue)}`)
    assert(worldGit('rev-parse', 'HEAD') !== cfMainOid && !pseudoHeadExists('CHERRY_PICK_HEAD')
      && worldStatusPorcelain() === ''
      && worldGit('log', '-1', '--format=%s') === 'chore: verify-load cf branch'
      && readFileSync(join(fixtureRepo, 'cf.txt'), 'utf8') === 'cf branch line\n',
    'world re-read after continue: pick committed (GIT_EDITOR=true kept it non-interactive), sequencer cleared, worktree clean')
    step('operationContinue RPC OK: done=true, HEAD advanced to the picked commit (world re-read)')
}

/** 阶段⑭（§5.995 断言 Q：merge/rebase 两方法各一条真宿主正路径 + dirty / operation-in-progress 两负路径）。 */
async function phaseMergeRebase(ctx) {
  const { apiCookie, fixtureRepo, worldGit, worldStatusPorcelain, pseudoHeadExists } = ctx
    // ── 5.995 断言 Q（v3 批次二 §4.7 verify-load 扩展）：merge/rebase 两方法各一条真宿主
    //        正路径 + dirty / operation-in-progress 两负路径。world 重读纪律同 K/L/M/N/O/P。
    //        夹具起点：main @ 'chore: verify-load cf branch' 的 pick（clean，无中间态）。
    const gitPathState = (marker) => {
      try {
        return existsSync(resolve(fixtureRepo, worldGit('rev-parse', '--git-path', marker)))
      } catch {
        return false
      }
    }

    // Q-1 branchMerge 正路径：ff-only 可 ff 合并 verify-ff ⇒ fastForward=true、
    //     newOid=目标 oid（world 重读：HEAD 前进、无合并提交、干净、内容落盘）。
    worldGit('checkout', '-q', '-b', 'verify-ff')
    writeFileSync(join(fixtureRepo, 'ff.txt'), 'ff branch line\n')
    worldGit('add', 'ff.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load ff branch')
    const ffOid = worldGit('rev-parse', 'HEAD')
    worldGit('checkout', '-q', 'main')
    const ffMainOid = worldGit('rev-parse', 'HEAD')
    const ffMerge = await gitRpc(ctx.origin, apiCookie, 'git/branchMerge', {
      options: { branch: 'verify-ff', fastForward: 'ff-only', acknowledged: true, baseRevision: ffMainOid },
    })
    assert(ffMerge.ok === true, `git/branchMerge (ff-only) failed: ${JSON.stringify(ffMerge)}`)
    assert(ffMerge.value?.oldOid === ffMainOid && ffMerge.value?.newOid === ffOid && ffMerge.value?.fastForward === true,
      `branchMerge ff result should be {oldOid, newOid=target, fastForward:true}: ${JSON.stringify(ffMerge.value)}`)
    assert(worldGit('rev-parse', 'HEAD') === ffOid
      && worldGit('rev-list', '--parents', '-n', '1', 'HEAD').trim().split(/\s+/).length === 2
      && worldStatusPorcelain() === ''
      && readFileSync(join(fixtureRepo, 'ff.txt'), 'utf8') === 'ff branch line\n',
    'world re-read after ff merge: HEAD advanced to verify-ff, no merge commit (1 parent), worktree clean')
    step('branchMerge RPC OK: ff-only fast-forward (fastForward=true, newOid=target, world re-read)')

    // Q-2 branchMerge 负路径 dirty：untracked 在场 ⇒ git/dirty-worktree（零命令——
    //     HEAD 不动、无 MERGE_HEAD）；清场后工作区回干净。
    writeFileSync(join(fixtureRepo, 'dirty.txt'), 'dsh verify-load dirty sample\n')
    const dirtyMerge = await gitRpc(ctx.origin, apiCookie, 'git/branchMerge', {
      options: { branch: 'verify-cp', fastForward: 'auto', acknowledged: true, baseRevision: null },
    })
    assert(dirtyMerge.ok === false && dirtyMerge.error?.code === 'git/dirty-worktree'
      && typeof dirtyMerge.error?.details?.pathCount === 'number' && dirtyMerge.error.details.pathCount >= 1
      && dirtyMerge.error?.details?.branch === 'main',
    `branchMerge on a dirty worktree should be git/dirty-worktree with pathCount/branch: ${JSON.stringify(dirtyMerge)}`)
    assert(worldGit('rev-parse', 'HEAD') === ffOid && !pseudoHeadExists('MERGE_HEAD'),
      'rejected dirty branchMerge should execute zero commands (HEAD unchanged, no MERGE_HEAD)')
    rmSync(join(fixtureRepo, 'dirty.txt'), { force: true })
    assert(worldStatusPorcelain() === '', 'fixture cleanup: worktree clean again after removing the untracked sample')
    step('branchMerge guard OK: dirty-worktree on the real host (zero commands)')

    // Q-3 branchMerge 冲突：no-ff 双改 seed.md ⇒ git/merge-conflict（op='merge'、
    //     conflicted == world diff-filter=U、abortable=true、MERGE_HEAD 在场）。
    worldGit('checkout', '-q', '-b', 'verify-mg')
    writeFileSync(join(fixtureRepo, 'seed.md'), 'mg branch edit\n')
    worldGit('add', 'seed.md')
    worldGit('commit', '-q', '-m', 'chore: verify-load mg branch')
    worldGit('checkout', '-q', 'main')
    writeFileSync(join(fixtureRepo, 'seed.md'), 'mg main edit\n')
    worldGit('add', 'seed.md')
    worldGit('commit', '-q', '-m', 'chore: verify-load mg main')
    const mgMainOid = worldGit('rev-parse', 'HEAD')
    const mgMerge = await gitRpc(ctx.origin, apiCookie, 'git/branchMerge', {
      options: { branch: 'verify-mg', fastForward: 'no-ff', acknowledged: true, baseRevision: mgMainOid },
    })
    assert(mgMerge.ok === false && mgMerge.error?.code === 'git/merge-conflict',
      `conflicting branchMerge should be git/merge-conflict: ${JSON.stringify(mgMerge)}`)
    const mgUnmerged = worldGit('diff', '--name-only', '--diff-filter=U').split('\n').filter((line) => line !== '')
    assert(mgMerge.error?.details?.op === 'merge'
      && JSON.stringify(mgMerge.error.details.conflicted) === JSON.stringify(mgUnmerged)
      && mgMerge.error?.details?.abortable === true,
    `merge-conflict details should carry op='merge'/conflicted(world)/abortable: ${JSON.stringify(mgMerge.error)}`)
    assert(worldGit('rev-parse', 'HEAD') === mgMainOid && pseudoHeadExists('MERGE_HEAD') === true,
      'world re-read: HEAD not advanced, MERGE_HEAD present after the conflicted merge')
    step('branchMerge conflict OK: git/merge-conflict real-host shape (op=merge, conflicted world-matched, abortable)')

    // Q-4 rebase 负路径 operation-in-progress：MERGE_HEAD 在场 ⇒ git/operation-in-progress
    //     （op='merge'——批次一共享探测的真宿主面；零命令、无 rebase 目录）。
    const rbOverlap = await gitRpc(ctx.origin, apiCookie, 'git/rebase', {
      options: { upstream: 'main', acknowledged: true, baseRevision: mgMainOid },
    })
    assert(rbOverlap.ok === false && rbOverlap.error?.code === 'git/operation-in-progress'
      && rbOverlap.error?.details?.op === 'merge',
    `rebase during an in-progress merge should be git/operation-in-progress: ${JSON.stringify(rbOverlap)}`)
    assert(worldGit('rev-parse', 'HEAD') === mgMainOid && !gitPathState('rebase-merge') && !gitPathState('rebase-apply'),
      'rejected rebase should execute zero commands (HEAD unchanged, no rebase state)')
    step('rebase guard OK: operation-in-progress on the real host (shared detectOperation, zero commands)')

    // Q-5 abort 治愈：aborted='merge'（world 重读 HEAD 回原、MERGE_HEAD 清空、干净）。
    const mgAbort = await gitRpc(ctx.origin, apiCookie, 'git/abortOperation', {})
    assert(mgAbort.ok === true && mgAbort.value?.aborted === 'merge',
      `git/abortOperation should clear the merge state: ${JSON.stringify(mgAbort)}`)
    assert(worldGit('rev-parse', 'HEAD') === mgMainOid && !pseudoHeadExists('MERGE_HEAD')
      && worldStatusPorcelain() === ''
      && readFileSync(join(fixtureRepo, 'seed.md'), 'utf8') === 'mg main edit\n',
    'world re-read after abort: HEAD restored, MERGE_HEAD cleared, worktree clean, seed.md back to the main edit')
    step('abortOperation OK: conflicted merge aborted (world restored to the pre-merge HEAD)')

    // Q-6 rebase 正路径：verify-rb 线性三提交变基到 main ⇒ done=true（world 重读：
    //     计数/merge-base/subjects 顺序/文件内容/干净）。
    worldGit('checkout', '-q', '-b', 'verify-rb')
    for (const [n, body] of [[1, 'rb one\n'], [2, 'rb two\n'], [3, 'rb three\n']]) {
      writeFileSync(join(fixtureRepo, `rb${n}.txt`), body)
      worldGit('add', `rb${n}.txt`)
      worldGit('commit', '-q', '-m', `chore: verify-load rb ${n}`)
    }
    const rbTip = worldGit('rev-parse', 'HEAD')
    worldGit('checkout', '-q', 'main')
    writeFileSync(join(fixtureRepo, 'mainline.txt'), 'rb mainline\n')
    worldGit('add', 'mainline.txt')
    worldGit('commit', '-q', '-m', 'chore: verify-load rb main')
    const rbMainOid = worldGit('rev-parse', 'HEAD')
    worldGit('checkout', '-q', 'verify-rb')
    assert(worldGit('rev-list', '--count', 'main..verify-rb') === '3', 'fixture sanity: three rb commits behind main')
    const rbRebase = await gitRpc(ctx.origin, apiCookie, 'git/rebase', {
      options: { upstream: 'main', acknowledged: true, baseRevision: rbTip },
    })
    assert(rbRebase.ok === true, `git/rebase failed: ${JSON.stringify(rbRebase)}`)
    assert(rbRebase.value?.done === true && rbRebase.value?.oldOid === rbTip
      && rbRebase.value?.newOid === worldGit('rev-parse', 'HEAD'),
    `rebase result should be {oldOid, newOid=HEAD, done:true}: ${JSON.stringify(rbRebase.value)}`)
    assert(worldGit('rev-list', '--count', 'main..verify-rb') === '3'
      && worldGit('merge-base', 'main', 'verify-rb') === rbMainOid
      && worldGit('log', '--format=%s', '-n', '4').trim().split('\n').join('|')
        === 'chore: verify-load rb 3|chore: verify-load rb 2|chore: verify-load rb 1|chore: verify-load rb main'
      && readFileSync(join(fixtureRepo, 'rb1.txt'), 'utf8') === 'rb one\n'
      && worldStatusPorcelain() === '',
    'world re-read after rebase: 3 replayed commits on main (count/merge-base/subjects/content/clean)')
    step('rebase RPC OK: linear 3-commit rebase onto main (done=true, world re-read)')

    // Q-7 rebase up-to-date 幂等：已基于 main 的分支再 rebase ⇒ done=true、HEAD 不动。
    const rbHead = worldGit('rev-parse', 'HEAD')
    const rbAgain = await gitRpc(ctx.origin, apiCookie, 'git/rebase', {
      options: { upstream: 'main', acknowledged: true, baseRevision: rbHead },
    })
    assert(rbAgain.ok === true && rbAgain.value?.done === true && rbAgain.value?.newOid === rbHead,
      `idempotent rebase should succeed with an unchanged HEAD: ${JSON.stringify(rbAgain)}`)
    assert(worldGit('rev-parse', 'HEAD') === rbHead && worldGit('rev-list', '--count', 'main..verify-rb') === '3',
      'world re-read after the idempotent rebase: HEAD unchanged, commit count unchanged')
    step('rebase idempotent OK: up-to-date branch rebased with zero rewrite (git up-to-date semantics)')
}

/** 阶段⑮（§5.95 断言 S：检查点/归因三断言——entries=0 降级 WARN，绝不 fail）。 */
async function phaseCheckpoints(ctx) {
  const { apiCookie } = ctx
    // ── 5.95 断言 S（v3 批次四 §6.7 verify-load 扩展）：检查点/归因三断言。
    //        checkpointList（真宿主一回合后 entries≥1——夹具会话产生 workspace/changes
    //        事件）。本链全部为裸 RPC 驱动、不开真实聊天回合（真宿主无可编程的「起一
    //        回合」面），dev host 未挂 workspace-changes 或无会话回合 ⇒ 该断言列降级
    //        WARN 登记（agentToolsStatus R 相先例——降级形态绝不 fail，plan §6.7
    //        「施工时实测定案」的落地：entries≥1 时走严格形状断言，=0 时 WARN）。
    //        checkpointDiff 负路径（环外 seq ⇒ git/checkpoint-unavailable details.seq）与
    //        attributionGet 形状不依赖回合事件，恒严格。──
    const checkpointListS = await gitRpc(ctx.origin, apiCookie, 'git/checkpointList', {})
    assert(checkpointListS.ok === true, `git/checkpointList failed: ${JSON.stringify(checkpointListS)}`)
    assert(Array.isArray(checkpointListS.value?.entries), `checkpointList.entries should be an array: ${JSON.stringify(checkpointListS)}`)
    if (checkpointListS.value.entries.length >= 1) {
      const entryS = checkpointListS.value.entries[0]
      assert(typeof entryS.sessionId === 'string' && entryS.sessionId !== ''
        && Number.isSafeInteger(entryS.seq) && Number.isSafeInteger(entryS.turn)
        && typeof entryS.endedAt === 'string' && entryS.endedAt !== '',
      `checkpoint entry shape wrong: ${JSON.stringify(entryS)}`)
      assert(entryS.summary === null || (typeof entryS.summary === 'object'
        && Number.isSafeInteger(entryS.summary.total)
        && Number.isSafeInteger(entryS.summary.added)
        && Number.isSafeInteger(entryS.summary.deleted)
        && Array.isArray(entryS.summary.files)
        && entryS.summary.files.every((file) => typeof file.path === 'string'
          && Number.isSafeInteger(file.added) && Number.isSafeInteger(file.deleted))),
      `checkpoint summary projection wrong: ${JSON.stringify(entryS)}`)
      step(`checkpointList OK: ${checkpointListS.value.entries.length} ring entries observed (session turn recorded on this deployment)`)
    } else {
      console.warn('[verify] WARN: checkpointList returned zero entries — no session turn produced a workspace/changes event on this deployment (raw-RPC chain opens no chat turns; workspace-changes may be unmounted)（降级口径，非失败——agentToolsStatus R 相先例）')
      step('checkpointList OK (degraded): entries=[] (no session turn observed — see WARN)')
    }
    const checkpointDiffNeg = await gitRpc(ctx.origin, apiCookie, 'git/checkpointDiff', { options: { seq: 987_654_321, index: 0 } })
    assert(checkpointDiffNeg.ok === false, `git/checkpointDiff with a ring-external seq unexpectedly succeeded: ${JSON.stringify(checkpointDiffNeg)}`)
    assert(checkpointDiffNeg.error?.code === 'git/checkpoint-unavailable'
      && checkpointDiffNeg.error?.details?.seq === 987_654_321,
    `expected git/checkpoint-unavailable with details.seq, got ${JSON.stringify(checkpointDiffNeg.error)}`)
    step('checkpointDiff negative OK: ring-external seq rejected as git/checkpoint-unavailable (details.seq carried)')
    const attributionS = await gitRpc(ctx.origin, apiCookie, 'git/attributionGet', {})
    assert(attributionS.ok === true, `git/attributionGet failed: ${JSON.stringify(attributionS)}`)
    assert(Array.isArray(attributionS.value?.entries), `attributionGet.entries should be an array: ${JSON.stringify(attributionS)}`)
    for (const rowS of attributionS.value.entries) {
      assert(typeof rowS.path === 'string' && Array.isArray(rowS.turns)
        && rowS.turns.every((turn) => Number.isSafeInteger(turn))
        && ['agent', 'user', 'mixed', 'unknown'].includes(rowS.attribution),
      `attribution entry shape wrong: ${JSON.stringify(rowS)}`)
    }
    step(`attributionGet OK: ${attributionS.value.entries.length} entries, all in the four-state vocabulary (shape)`)
}

/** 阶段⑯（§5.95b 断言 T 第一相：automationStatus off 档形状——off 全程零动作）。 */
async function phaseAutomationOff(ctx) {
  const { apiCookie } = ctx
    // ── 5.95b 断言 T 第一相（v3 批次五 §7.6 verify-load 扩展）：automationStatus off
    //        档形状。默认 Config（profile 补丁未设自动化六键）⇒ autoCommitMode='off' +
    //        autoBranchMode='off' + lastActions 深等 []（off 全程零动作——引擎 observe
    //        即退的端到端面）；动作环条目形状（at/action/ok/detail）在 Phase-2 按实际
    //        观测严格断言。──
    const automationT = await gitRpc(ctx.origin, apiCookie, 'git/automationStatus', {})
    assert(automationT.ok === true, `git/automationStatus failed: ${JSON.stringify(automationT)}`)
    assert(automationT.value?.autoCommitMode === 'off' && automationT.value?.autoBranchMode === 'off',
      `automationStatus off-shape wrong (default config, no profile patch): ${JSON.stringify(automationT)}`)
    assert(Array.isArray(automationT.value?.lastActions) && automationT.value.lastActions.length === 0,
      `automationStatus.lastActions should be [] at both modes off (zero actions end-to-end): ${JSON.stringify(automationT)}`)
    step('automationStatus off-shape OK: autoCommitMode=off, autoBranchMode=off, lastActions=[]')
}

/** 阶段⑰（§5.6 断言 F：strict typert 注册判别 + 0.5.0 wire 参数面——按列 flag target.strictTypert）。 */
async function phaseStrictTypert(ctx) {
  const { apiCookie, fixtureRepo } = ctx
    // ── 5.6 断言 F：strict 注册判别（§⑧-2 动态安装链路；0.5.0 参数面重做）。
    //        生成产物 lib/typert.host.js 经 typert-loader 自动注册后，非字符串
    //        `gitRepoScopeId` 被 strict codec 在网关拒绝为 gateway/input-invalid；若
    //        仍是 SRC 反射兜底，该值会穿过网关进方法 → git/git-error。
    //        按列 flag target.strictTypert（矩阵列默认 true；首跑 fail 的处置是该列
    //        置 false 并记录，非全局放宽）。
    if (!target.strictTypert) {
      step('strict typert registration probe: not asserted for this column (target.strictTypert=false)')
    } else {
      const wrongType = await rpcCall(ctx.origin, apiCookie, 'git/identity', { gitRepoScopeId: 12_345 })
      assert(wrongType.ok === false, `git/identity(gitRepoScopeId=<number>) unexpectedly succeeded: ${JSON.stringify(wrongType)}`)
      assert(wrongType.error?.code === 'gateway/input-invalid'
        && wrongType.error?.details?.field === 'gitRepoScopeId',
        `expected gateway/input-invalid on gitRepoScopeId (strict descriptor registered), got ${JSON.stringify(wrongType.error)} — ` +
        'the generated ./typert artifact was NOT registered (SRC fallback is active)')
      step('strict descriptor registered OK: non-string gitRepoScopeId rejected as gateway/input-invalid (field=gitRepoScopeId)')

      // 旧客户端面：lookup id 永不可省略（gateway assertExactArguments 实读）——缺参
      // 与退役参数名 `scope` 一律 gateway/arguments-invalid，方法体永不进入。
      const legacyMissing = await rpcCall(ctx.origin, apiCookie, 'git/status', {})
      assert(legacyMissing.ok === false && legacyMissing.error?.code === 'gateway/arguments-invalid',
        `legacy client without gitRepoScopeId should be rejected as gateway/arguments-invalid: ${JSON.stringify(legacyMissing)}`)
      const legacyScope = await rpcCall(ctx.origin, apiCookie, 'git/identity', { scope: 'not-a-scope' })
      assert(legacyScope.ok === false && legacyScope.error?.code === 'gateway/arguments-invalid',
        `retired parameter name 'scope' should be rejected as gateway/arguments-invalid: ${JSON.stringify(legacyScope)}`)
      step('legacy-client rejection OK: missing gitRepoScopeId and the retired `scope` parameter both gateway/arguments-invalid')
    }

    // diffScope 改名参数真往返（world 造一处 untracked 改动 → files 路径对照；
    // 不依赖 strict flag——描述符在场即服务）。收尾删文件，夹具仓库回干净态。
    const scratchName = 'verify-diff-scope.txt'
    const scratchPath = join(fixtureRepo, scratchName)
    writeFileSync(scratchPath, 'diffScope round trip\n')
    try {
      const diff = await gitRpc(ctx.origin, apiCookie, 'git/diff', { diffScope: 'worktree', path: null })
      assert(diff.ok === true, `git/diff(diffScope=worktree) failed: ${JSON.stringify(diff)}`)
      const files = diff.value?.files
      assert(Array.isArray(files) && files.some((file) => file.path === scratchName),
        `git/diff(diffScope=worktree) should list the scratch untracked change: ${JSON.stringify(diff.value)}`)
      const diffLegacy = await rpcCall(ctx.origin, apiCookie, 'git/diff', { gitRepoScopeId: VERIFY_SESSION_ID, scope: 'worktree', path: null })
      assert(diffLegacy.ok === false && diffLegacy.error?.code === 'gateway/arguments-invalid',
        `git/diff with the retired 'scope' parameter should be rejected as gateway/arguments-invalid: ${JSON.stringify(diffLegacy)}`)
      step(`diff RPC round-trip OK: diffScope=worktree listed ${scratchName} (renamed parameter traversed the wire; retired 'scope' rejected)`)
    } finally {
      rmSync(scratchPath, { force: true })
    }
}

/**
 * 阶段⑱（断言 U：git/followStatus 真载波往返——stream 开流 + uplink 上行命令）。
 * 载波 = `/api/remote.mux`（gateway stream-server.ts / stream-protocol.ts 实读）：
 * 一次性 API 操作员 cookie（/connect）→ 升级请求带 cookie 头 → `open` 帧（恰好
 * type/streamId/endpoint/payload 四键，payload 恰为 `{args}`）→ 下行 `item` 帧。
 * 关闭 socket 即销毁该 API peer（authentication-token 一次性语义），故本相自换 cookie。
 */
async function phaseStreamUplink(ctx) {
  const { origin, token } = ctx
    if (!await webSocketSupportsHeaders()) {
      console.warn('[verify] WARN: this runtime\'s global WebSocket ignores the `headers` option — the followStatus stream/uplink round-trip was NOT executed（降级口径，非通过；Node ≥24 实测支持带 headers 的升级请求）')
      step('followStatus stream round-trip: NOT RUN (runtime WebSocket cannot carry the operator cookie — see WARN)')
      return
    }
    const streamCookie = await exchangeTokenForCookie(origin, token, { step })
    const authority = new URL(origin).host
    const socket = new WebSocket(`ws://${authority}/api/remote.mux`, { headers: { cookie: streamCookie } })
    const queue = []
    let waiter = null
    socket.addEventListener('message', (event) => {
      const frame = JSON.parse(String(event.data))
      if (waiter !== null) {
        const deliver = waiter
        waiter = null
        deliver(frame)
        return
      }
      queue.push(frame)
    })
    const nextFrame = (timeoutMs = 20_000) => new Promise((resolveFrame, rejectFrame) => {
      if (queue.length > 0) {
        resolveFrame(queue.shift())
        return
      }
      const timer = setTimeout(() => {
        waiter = null
        rejectFrame(new Error(`stream frame timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      waiter = (frame) => {
        clearTimeout(timer)
        resolveFrame(frame)
      }
    })
    try {
      await new Promise((resolveOpen, rejectOpen) => {
        socket.addEventListener('open', () => { resolveOpen() }, { once: true })
        socket.addEventListener('error', () => { rejectOpen(new Error('mux socket failed to open (upgrade rejected — cookie/authority mismatch?)')) }, { once: true })
        socket.addEventListener('close', (event) => { rejectOpen(new Error(`mux socket closed during handshake (code ${event.code})`)) }, { once: true })
      })
      const streamId = `verify-${randomUUID()}`
      socket.send(JSON.stringify({
        type: 'open',
        streamId,
        endpoint: 'git/followStatus',
        payload: { args: { gitRepoScopeId: VERIFY_SESSION_ID } },
      }))
      const initial = await nextFrame()
      assert(initial.type === 'item' && initial.streamId === streamId,
        `followStatus first frame should be an item of this stream: ${JSON.stringify(initial)}`)
      assert(initial.value?.kind === 'status' && initial.value?.reason === 'initial',
        `followStatus first frame should be the R1 initial status frame: ${JSON.stringify(initial.value)}`)
      assert(typeof initial.value?.snapshot?.branch?.name === 'string',
        `followStatus initial frame carries no snapshot projection: ${JSON.stringify(initial.value)}`)
      step(`followStatus stream opened: R1 initial frame (branch=${initial.value.snapshot.branch.name})`)

      // 上行命令（R5）：uplink 项经生成 codec 校验后进 pumpFollowCommands → 无条件推 manual 帧。
      socket.send(JSON.stringify({ type: 'item', streamId, value: { type: 'refresh' } }))
      let manual = null
      for (let attempt = 0; attempt < 8 && manual === null; attempt += 1) {
        const frame = await nextFrame()
        assert(frame.type !== 'error', `followStatus stream failed: ${JSON.stringify(frame.error)}`)
        if (frame.type === 'item' && frame.value?.kind === 'status' && frame.value?.reason === 'manual') manual = frame
      }
      assert(manual !== null, 'no reason=manual frame arrived after the uplink {type:"refresh"} command')
      socket.send(JSON.stringify({ type: 'cancel', streamId }))
      streamPhaseRun = true
      step('followStatus uplink OK: {type:"refresh"} → reason=manual frame (R5 manual refresh over the mux carrier)')
    } finally {
      socket.close()
    }
}

/** 阶段⑲（§6 未知端点负向检查——证明 /api 路由表真实解析了 git 命名空间）。 */
async function phaseNegative(ctx) {
  const { apiCookie } = ctx
    // ── 6. 断言 E：未知端点不被服务（证明 /api 路由表真实解析了 git 命名空间）。
    //        实测：未知端点在 Connection 传输层就 404（gateway 的 claimsEndpoint 不认领
    //        未注册端点，请求到不了 dispatchRpc），到达 dispatchRpc 的未知方法才返回
    //        gateway/invocation-unavailable。两种拒绝形状都算通过。──
    const negative = await rpcNegative(ctx.origin, apiCookie, 'git/__no_such_method__')
    assert(negative.rejected, `unknown endpoint unexpectedly succeeded: ${JSON.stringify(negative)}`)
    step(`negative check OK: unknown endpoint rejected (${negative.detail})`)
}

/**
 * 阶段⑳（§5.999 断言 R 第二相 + T 第二相：taskkill 停第一相宿主 → profile 补丁
 * agentTools='readonly' + autoCommitMode='turn-end' + autoBranchMode='session-start'
 * → 同 profile 重启 → agentToolsStatus/automationStatus plumb-through 断言）。
 */
async function phaseRestartReadonly(ctx) {
  const { env, profilePatchPath, worldGit } = ctx
    // ── 5.999 断言 R 第二相（v3 批次三 §5.8）：profile 补丁 agentTools='readonly' ⇒
    //        taskkill 停第一相宿主 → 同 profile 重启 → agentToolsStatus 数量断言。
    //        两相共用 profile 与夹具仓库（第二相只读观测，零 repo 交互——Q 链收尾的
    //        仓库状态不影响）。失败形状 = mode 未随补丁（Config plumb-through 断）或
    //        挂载面下 registered ≠ readonly 8 白名单。
    //        T 第二相并入（v3 批次五 §7.6）：同一补丁追加 autoCommitMode='turn-end' +
    //        autoBranchMode='session-start'（自动化档位 plumb-through——automationStatus
    //        双 mode 断言）。新提交断言按 §7.6 预案降级：本链为裸 RPC 驱动、无可编程的
    //        「起一回合」面（S 相 checkpointList entries=0 实测同源），completed turn
    //        无法在此环境产生 ⇒ status-only 断言 + 人工走查登记（WARN——如如实，不硬
    //        凑）；若环境意外产生了回合动作（lastActions 非空），则升级为严格形状 +
    //        夹具仓 trailer 提交 world 重读断言。──
    step('stopping phase-1 host for the agentTools=readonly phase (taskkill /T /F)')
    await stopHost(ctx.host)
    const readonlyPatchRows = "    agentTools: 'readonly'\n    autoCommitMode: 'turn-end'\n    autoBranchMode: 'session-start'"
    let patchText = readFileSync(profilePatchPath, 'utf8')
    if (!/^ {4}agentTools: /m.test(patchText)) {
      // 补丁文件为本脚本自撰（ghCommand 行必在）——三行插进同一 config 块。
      assert(/^ {4}ghCommand: .*/m.test(patchText), 'profile patch lacks the authored ghCommand row (unexpected shape)')
      patchText = patchText.replace(/^ {4}ghCommand: .*/m, (match) => `${match}\n${readonlyPatchRows}`)
      writeFileSync(profilePatchPath, patchText)
      step(`profile cordis.patch.yml: agentTools='readonly' + autoCommitMode='turn-end' + autoBranchMode='session-start' appended to the git config block`)
    }
    step('starting phase-2 web host (agentTools=readonly)…')
    // boot 行匹配只看第二相新增输出——累积输出里还有第一相的 boot 行（旧宿主已死，
    // 匹配旧 URL ⇒ /connect fetch failed——首跑实测踩坑）。
    const phase2OutputOffset = ctx.hostOutput.length
    ctx.host = spawnHost(ctx.env, (chunk) => { ctx.hostOutput += chunk })
    const bootLine2 = await waitBootLine(ctx.host, () => ctx.hostOutput.slice(phase2OutputOffset))
    const base2 = new URL(bootLine2)
    const token2 = base2.searchParams.get('token')
    step(`phase-2 host booted: ${base2.origin} (token acquired)`)
    const apiCookie2 = await exchangeTokenForCookie(base2.origin, token2, { step })
    const agentStatusRw = await gitRpc(base2.origin, apiCookie2, 'git/agentToolsStatus', {})
    assert(agentStatusRw.ok === true, `git/agentToolsStatus (phase-2) failed: ${JSON.stringify(agentStatusRw)}`)
    assert(agentStatusRw.value?.mode === 'readonly',
      `agentToolsStatus.mode should be 'readonly' after the profile patch (Config plumb-through): ${JSON.stringify(agentStatusRw)}`)
    const readonlyToolNames = ['git_status', 'git_diff', 'git_log', 'git_refs', 'git_blame', 'git_commit_detail', 'git_compare_branches', 'git_repo_diagnostics']
    if (agentStatusRw.value?.toolsFaceAvailable === true) {
      assert(JSON.stringify(agentStatusRw.value.registered) === JSON.stringify(readonlyToolNames),
        `agentToolsStatus.registered should equal the readonly 8-tool whitelist (plan §5.4, registration order): ${JSON.stringify(agentStatusRw.value.registered)}`)
      step(`agentToolsStatus readonly-phase OK: mode=readonly, toolsFaceAvailable=true, registered=${JSON.stringify(agentStatusRw.value.registered)}`)
    } else {
      console.warn('[verify] WARN: toolsFaceAvailable=false in the readonly phase — the dsh-tools face was not observed on this deployment（降级口径，非失败——spike verifyForm：未挂载分支 WARN 登记）')
      assert(Array.isArray(agentStatusRw.value?.registered) && agentStatusRw.value.registered.length === 0,
        `degraded consistency: mode=readonly without a tools face must leave registered=[]: ${JSON.stringify(agentStatusRw.value)}`)
      step('agentToolsStatus readonly-phase OK (degraded): mode=readonly, toolsFaceAvailable=false, registered=[] (consistent)')
    }
    // ── T 第二相（v3 批次五 §7.6）：automationStatus 双 mode plumb-through + 动作环
    //    形状。mode 断言 = 补丁两行随 Config 落进引擎（构造期定值）；lastActions 空 =
    //    本环境无 completed turn（status-only 降级 + 人工走查 WARN 登记——预案 §7.6）；
    //    非空 = 环境确有回合完成 ⇒ 升级严格断言（逐条 at/action/ok/detail 形状 + 夹具
    //    仓含 'Auto-committed-by: dsh-git-plugin' 提交的 world 重读）。──
    const automationRw = await gitRpc(base2.origin, apiCookie2, 'git/automationStatus', {})
    assert(automationRw.ok === true, `git/automationStatus (phase-2) failed: ${JSON.stringify(automationRw)}`)
    assert(automationRw.value?.autoCommitMode === 'turn-end' && automationRw.value?.autoBranchMode === 'session-start',
      `automationStatus modes should follow the profile patch (autoCommitMode=turn-end, autoBranchMode=session-start): ${JSON.stringify(automationRw)}`)
    assert(Array.isArray(automationRw.value?.lastActions), `automationStatus.lastActions should be an array: ${JSON.stringify(automationRw)}`)
    if (automationRw.value.lastActions.length > 0) {
      for (const entry of automationRw.value.lastActions) {
        assert(typeof entry.at === 'string' && entry.at !== ''
          && (entry.action === 'auto-commit' || entry.action === 'auto-branch')
          && typeof entry.ok === 'boolean' && typeof entry.detail === 'string' && entry.detail !== '',
        `automationStatus action entry shape wrong: ${JSON.stringify(entry)}`)
      }
      const trailerLog = worldGit('log', '--format=%B', '--all')
      assert(trailerLog.includes('Auto-committed-by: dsh-git-plugin'),
        'automation actions were recorded but the fixture repo holds no auto-commit trailer — the turn-end auto-commit path is broken')
      step(`automationStatus phase-2 OK (upgraded): modes followed the patch, ${automationRw.value.lastActions.length} action(s) observed, fixture repo holds the trailer commit (world re-read)`)
    } else {
      console.warn('[verify] WARN: automationStatus.lastActions=[] in the turn-end/session-start phase — this chain is raw-RPC driven and cannot produce a completed session turn (same root as the S-phase checkpointList entries=0 downgrade); the commit-materialization assertion is downgraded to status-only per plan §7.6 — 人工走查登记：host 真仓范式已由 packages/host/tests/automation.spec.ts 全项覆盖（16 用例），本脚本只断言 Config plumb-through 与动作环形状')
      step('automationStatus phase-2 OK (status-only downgrade): modes=turn-end/session-start, lastActions=[] (no turns fired on this deployment — see WARN)')
    }
}

/**
 * 阶段㉑（断言 V：作用域拒绝面——第三相宿主，profile 补丁删去 workspaceOverride）。
 * 回到自动解析后，合成 sessionId 既非 live 也无归档目录 ⇒ ScopeResolver 规则 2–5 全
 * 失败 → gateway lookup 解析层抛 `git/scope-unavailable`（details.sessionId 回带；
 * resolveForWire 只抛 RemoteError ⇒ 原样透传，不折叠 gateway/lookup-not-found）。
 * 写方法同码且**零审计入环**（方法体未进入——不变量 5）；豁免方法仍服务。
 */
async function phaseScopeUnavailable(ctx) {
  const { env, profilePatchPath } = ctx
    step('stopping phase-2 host for the scope-unavailable phase (taskkill /T /F)')
    await stopHost(ctx.host)
    const patchText = readFileSync(profilePatchPath, 'utf8')
    const withoutOverride = patchText.split('\n').filter((line) => !/^ {4}workspaceOverride: /.test(line)).join('\n')
    assert(withoutOverride !== patchText, 'profile patch lacks the authored workspaceOverride row (unexpected shape)')
    writeFileSync(profilePatchPath, withoutOverride)
    step('profile cordis.patch.yml: workspaceOverride row removed (auto resolution)')
    step('starting phase-3 web host (no workspaceOverride)…')
    const phase3OutputOffset = ctx.hostOutput.length
    ctx.host = spawnHost(env, (chunk) => { ctx.hostOutput += chunk })
    const bootLine3 = await waitBootLine(ctx.host, () => ctx.hostOutput.slice(phase3OutputOffset))
    const base3 = new URL(bootLine3)
    const token3 = base3.searchParams.get('token')
    step(`phase-3 host booted: ${base3.origin} (token acquired)`)
    const apiCookie3 = await exchangeTokenForCookie(base3.origin, token3, { step })

    const auditBefore = await rpcCall(base3.origin, apiCookie3, 'git/auditLog', { options: {} })
    assert(auditBefore.ok === true && Array.isArray(auditBefore.value?.entries),
      `git/auditLog (phase-3) failed: ${JSON.stringify(auditBefore)}`)

    const statusNoScope = await gitRpc(base3.origin, apiCookie3, 'git/status', {})
    assert(statusNoScope.ok === false && statusNoScope.error?.code === 'git/scope-unavailable'
      && statusNoScope.error?.details?.sessionId === VERIFY_SESSION_ID,
    `git/status without a resolvable session should fail as git/scope-unavailable (details.sessionId): ${JSON.stringify(statusNoScope)}`)
    step(`scope-unavailable read OK: git/status rejected as git/scope-unavailable (sessionId=${VERIFY_SESSION_ID})`)

    const stageNoScope = await gitRpc(base3.origin, apiCookie3, 'git/stage', { paths: ['seed.md'] })
    assert(stageNoScope.ok === false && stageNoScope.error?.code === 'git/scope-unavailable'
      && stageNoScope.error?.details?.sessionId === VERIFY_SESSION_ID,
    `git/stage without a resolvable session should fail as git/scope-unavailable: ${JSON.stringify(stageNoScope)}`)
    const auditAfter = await rpcCall(base3.origin, apiCookie3, 'git/auditLog', { options: {} })
    // 环满（默认 limit 100）时长度相等可能由「最旧一条被挤出」造成 ⇒ 必须同时比对
    // 最新一条（newest-first 队首），否则零入环断言会空过。
    assert(auditAfter.ok === true && auditAfter.value.entries.length === auditBefore.value.entries.length
      && JSON.stringify(auditAfter.value.entries[0] ?? null) === JSON.stringify(auditBefore.value.entries[0] ?? null),
    `the refused write must not enter the audit ring (length + newest entry unchanged): before=${JSON.stringify(auditBefore.value.entries[0] ?? null)} after=${JSON.stringify(auditAfter.value.entries[0] ?? null)}`)
    step('scope-unavailable write OK: git/stage refused with zero audit entries (method body never entered)')

    const pingNoScope = await rpcCall(base3.origin, apiCookie3, 'git/ping', {})
    assert(pingNoScope.ok === true, `exempt git/ping should still be served without a scope: ${JSON.stringify(pingNoScope)}`)
    step('exempt method OK: git/ping still served while scope resolution is unavailable')
}

/** 未知端点的负向检查：接受传输层 404 或 gateway 层 ok:false 两种拒绝形状。 */
async function rpcNegative(origin, cookie, endpoint) {
  const rpcId = randomUUID()
  const response = await fetch(`${origin}/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { args: {} } }),
  })
  if (response.status === 404) return { rejected: true, detail: 'HTTP 404 (transport route not claimed)' }
  const text = await response.text()
  assert(response.status === 200, `POST /api/${endpoint} → HTTP ${response.status}: ${text}`)
  const envelope = JSON.parse(text)
  assert(envelope?.type === 'server-response' && envelope.rpcId === rpcId, `unexpected envelope: ${text.slice(0, 200)}`)
  if (envelope.result?.ok === false) {
    return { rejected: true, detail: `gateway error ${envelope.result.error?.code}` }
  }
  return { rejected: false, detail: envelope.result }
}

// rpcCall（POST one Connection unary RPC，client/rpc.ts 线格式）收口至 ./verify-rpc.mjs
// ——load 列不带 fetch 上界（install 版 AbortSignal.timeout 的差异按登记保留）。
// tokenQueryCookie（/?token= → 303 + 浏览器 cookie）与 exchangeTokenForCookie
// （/connect?token= → 302 + API 操作员 cookie）同收口——step 行经本模块 step 函数注入。

// ── 编排（P3）：列解析（模块顶层）→ npm 列安装回填（try 内首步，延迟解析）→ main
//    → 统一 finally（清理 npm prefix 临时目录）→ RESULT 行 → 唯一退出点。──
let outcome = 'FAIL'
let exitCode = EXIT_FAIL
let npmPrefix = null // npm 列 --prefix 临时目录：try 内赋值、统一 finally 清理
// 流面（followStatus stream + uplink）是否真跑过：未跑时整体记 PASS-DEGRADED，永不记 PASS。
let streamPhaseRun = false
try {
  step(`verify target: ${target.label}${target.observation ? '（观测列：KNOWN-UNSUPPORTED / PASS-UNEXPECTED 双结局合法，纯记录式）' : ''}`)
  if (target.enginesFloor || target.floorUnverified) {
    // 0.5.0 engines 下限闸（计划 v3 §8）：低于声明下限的宿主不安装不启动、永不记 pass；
    // 未钉精确版本（dist-tag/区间/无版本）时装前无法判定下限 ⇒ 同样拒绝（fail-closed）；
    // DSH_VERIFY_ALLOW_SKIP 是 npm 不可达的 skip 纪律，不是下限豁免。
    const floorSubject = target.npmSpec ?? target.label
    const floorRemedy = target.npmSpec === null
      ? '；请修正 <pkgRoot>/package.json 的 version 字段'
      : '；请钉精确版本 DSH_SPEC=@deepseek-ai/dsh@<x.y.z[-pre]>'
    if (target.enginesFloor) {
      console.warn(`[verify] SKIPPED-ENGINES-FLOOR: ${floorSubject} 低于本包 engines.dsh >=${target.declaredFloor} 下限 —— 不安装不启动，永不记 pass（DSH_VERIFY_ALLOW_SKIP 不适用）`)
      outcome = 'SKIPPED-ENGINES-FLOOR'
    } else {
      console.warn(`[verify] SKIPPED-FLOOR-UNVERIFIED: ${floorSubject} 未钉精确版本（dist-tag/区间/无版本/版本不可解析），装前无法判定是否满足 engines.dsh >=${target.declaredFloor} —— 不安装不启动，永不记 pass（DSH_VERIFY_ALLOW_SKIP 不适用）${floorRemedy}`)
      outcome = 'SKIPPED-FLOOR-UNVERIFIED'
    }
    exitCode = EXIT_PASS
  } else {
    if (target.npmSpec) {
      npmPrefix = mkdtempSync(join(process.env.TEMP ?? '/tmp', 'dshgit-verify-npm-'))
      step(`npm column: installing ${target.npmSpec} into prefix ${npmPrefix}`)
      const installed = await npmInstallToPrefix(target.npmSpec, npmPrefix)
      target.cli = installed.cli
      target.cliArgs = installed.cliArgs
      target.cliCwd = installed.cliCwd
      step(`npm column ready: node ${installed.cliArgs[0]} (cwd=${installed.cliCwd}; npm view version → ${installed.viewVersion})`)
    }
    const mainResult = await main()
    outcome = mainResult.outcome
    exitCode = mainResult.exit
    // 观测列双结局落地（报告 §2.3）：全断言通过 = PASS-UNEXPECTED（exit 1）——声明下限
    // 外的宿主意外可装载 = 兼容声明被现实证伪，必须显式失败而非静默记 PASS。
    if (target.observation && outcome === 'PASS') {
      console.warn('[verify] WARN: observation column passed all assertions — recorded as PASS-UNEXPECTED (exit 1)：声明下限外宿主意外可装载')
      outcome = 'PASS-UNEXPECTED'
      exitCode = EXIT_FAIL
    }
  }
} catch (error) {
  if (error instanceof SkipError) {
    ({ outcome, exit: exitCode } = applySkipDiscipline(error, '[verify]'))
  } else {
    fail(error?.stack ?? String(error))
  }
} finally {
  if (npmPrefix) {
    try {
      rmSync(npmPrefix, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
      step(`removed npm prefix ${npmPrefix}`)
    } catch (error) {
      console.warn(`[verify] WARN: could not remove npm prefix ${npmPrefix}: ${error?.message ?? error}`)
    }
  }
}
console.log(`[verify] RESULT: outcome=${outcome}${outcome === 'PASS-DEGRADED' ? ' stream=NOT-RUN' : ''} target=${target.label}`)
process.exit(exitCode)
