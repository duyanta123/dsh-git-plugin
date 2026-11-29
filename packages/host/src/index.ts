/**
 * dsh-gitkit — host 半（node 侧）入口。
 *
 * 服务形态照 research/host-capability-map.md §2.1（对照 dsh 树 HEAD ce7073d512
 * 实读的同类 class 插件 packages/boot/plugin-manager/src/index.ts:311-378：
 * `extends TypertRemoteService` + `static inject` + `static Config` +
 * `@Remote` 方法 + `export default`）。派发机制（gateway
 * packages/api/gateway/src/index.ts:878-889 `resolveDescriptor`）：strict 描述符
 * （构建期 typert-generator 产物 `./typert`，typert-loader 自动注册）优先，
 * SRC 源码反射兜底 —— 因此 `super(ctx, 'git')` 的 serviceKey 必须是字符串字面量
 * （generator gatewayBindingArguments 契约；spec §1.0.1 样例同形）。
 *
 * 各批次接线史（⑤ status 引擎模块 / ④-C diff 引擎模块 / M9 watcher·followStatus 模块 /
 * ⑤ mutations·commit 模块 / M6 remote-ops 模块 / M7 message-gen 模块 / F7 提交图数据层模块 /
 * v2 批次一~四 / v3 批次一~五 / 0.5.0 提交序列 1~5，逐批 @Remote/域码/Config 接线明细原文）已迁
 * docs/host-wiring-notes.md §1（NOTICE.md/PORTING.md 登记面不变）。
 *
 * 0.5.0 提交序列 5（会话级改造 c5，计划 v3 §3.2/§3.3）wire 面总注：50 个 @Remote
 * 方法首参 `gitRepoScope`（typert lookup——wire 只传 `gitRepoScopeId`，host 收到
 * ScopeResolver 解析的 GitRepoScope 对象；豁免 ping/agentToolsStatus/auditLog/
 * automationStatus/checkpointList/checkpointDiff 六个）+ autoFetchOnce（非 wire，
 * 自行经 ScopeResolver 解析）= 计划口径的 51 个 scope 消费面；方法数 56 不变
 * （scope 是参数）。各方法 @throws 清单中的 git/session-workspace-unresolved /
 * git/scope-unavailable 现出自 gateway lookup 解析层（ScopeResolver.resolveForWire
 * 透传），域码语义不变；identity/diff 次参改名 identityScope/diffScope。
 *
 * 0.5.0 提交序列 6（会话级改造 c6，计划 v3 §3.6/§3.8）后台写者总注：automation
 * 与 agent-tools 的作用域来源切到 ScopeResolver（automation = 触发事件 sessionId
 * 直接 resolveForWire、agent-tools = exec.agent?.id 经 resolve({allowParent:true})；
 * 0.4.1 的「与全局解析比对」临时核对删除，WorkspaceResolver 残余消费面只剩
 * writeGuard 的 activeWorkspaces 与 autoFetch 的 override 门——均归 Phase 3 收口）；
 * AuditEntry 增条目级 sessionId（record 第六参——withWrite 传 scope.sessionId、
 * autoFetch 传 null、automation/工具传各自会话 id；不进 summary 串，§3.8/D7）；
 * message-gen 路由捕获按 sessionId 分片（Map<sessionId, LlmRoute>——Config 显式
 * 优先口径不变）。方法数 56 不变（本序列不动 wire 面）。
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { RemoteStream } from '@deepseek-ai/dsh-typert-protocol'
import type { GitCommandClass, GitRunner, SubprocessFace } from './git-runner.ts'
import { DEFAULT_OUTPUT_MAX_BYTES, createGitRunners, signalOf } from './git-runner.ts'
import { errorCodeOf, gitError, logFailure, logRead, logWrite, sanitizeStderr } from './error-codes.ts'
import type { GitLoggerFace } from './error-codes.ts'
import { configGetScalar } from './op-guards.ts'
import { DiffEngine, DIFF_FILE_PATCH_MAX_BYTES, DIFF_TOTAL_PATCH_MAX_BYTES } from './diff.ts'
import { CommitEngine } from './commit.ts'
import { MutationEngine } from './mutations.ts'
import { RemoteOpsEngine } from './remote-ops.ts'
import { MessageGenEngine, DEFAULT_LLM_MAX_INPUT_BYTES } from './message-gen.ts'
import type { GitLlmFace, GitRouteEventHost } from './message-gen.ts'
import { GraphEngine, DEFAULT_LOG_DEFAULT_LIMIT, DEFAULT_LOG_MAX_LIMIT } from './graph.ts'
import { BlameEngine } from './blame.ts'
import { TimeTravelEngine } from './time-travel.ts'
import { ConflictsEngine } from './conflicts.ts'
import { MergeRebaseEngine } from './merge-rebase.ts'
import { registerAgentTools } from './agent-tools.ts'
import type { AgentToolEngines, GitAgentToolsEventHost, GitToolsFace } from './agent-tools.ts'
import { RefsAdminEngine } from './refs-admin.ts'
import { StagingPatchEngine } from './staging-patch.ts'
import { StashEngine } from './stash.ts'
import { GuardScanEngine, DEFAULT_BUILD_PATTERNS, DEFAULT_GUARD_LARGE_FILE_BYTES } from './guard-scan.ts'
import { DiagnosticsEngine } from './diagnostics.ts'
import { AdminRepoEngine } from './admin-repo.ts'
import { SubmoduleEngine } from './submodule.ts'
import { AuditEngine, DEFAULT_AUDIT_MAX_ENTRIES } from './audit.ts'
import { PrEngine, subprocessGhTransport } from './pr.ts'
import { StatusEngine, STATUS_CACHE_TTL_MS } from './status.ts'
import { StatusWatcher, DEFAULT_DEBOUNCE_MS, DEFAULT_POLL_INTERVAL_MS } from './watcher.ts'
import type { GitFsWatchFace } from './watcher.ts'
import { WorkspaceResolver } from './workspace.ts'
import type { GitSessionEventFace, GitSessionEventHost, GitSessionFace, GitWorkspaceQueryHost } from './workspace.ts'
import { ScopeResolver } from './scope.ts'
import type {
  GitScopePersistenceFace, GitScopeProjectionCacheFace, GitScopeSessionsFace, GitScopeWorkingDirectoryFace,
} from './scope.ts'
import { SessionWatch, DEFAULT_CHECKPOINT_MAX_TURNS } from './session-watch.ts'
import type { SessionWatchHost, GitWorkspaceChangesFace } from './session-watch.ts'
import { CheckpointsEngine } from './checkpoints.ts'
import { AutomationEngine, DEFAULT_AUTO_COMMIT_TEMPLATE } from './automation.ts'
import type { AutomationStatusResult } from './types.ts'
import type {
  AbortOperationResult, AgentToolsStatusResult, AgentToolsStatusState, AttributionResult, AuditLogOptions, AuditLogResult, BlameOptions, BlameResult, BranchCompareResult, BranchCreateOptions, BranchCreateResult,
  BranchDeleteOptions, BranchDeleteResult, BranchMergeOptions, BranchMergeResult, BranchSwitchResult, CherryPickOptions,
  CheckpointDiffOptions, CheckpointFileDiff, CheckpointListResult, CheckpointRestoreOptions, CheckpointRestoreResult,
  CommitDetail, CommitOptions, CommitResult, CommitScanResult, CompareOptions, ConflictListResult,
  ConflictMarkOptions, ConflictMarkResult, ConflictResolveOptions, ConflictResolveResult, DiffResult, DiffScope,
  DiscardOptions, DiscardResult, FetchOptions, FetchResult, GeneratedCommitMessage, GitFollowCommand, GitIdentityResult, GitRepoScope,
  GitIdentityScope, GitPingResult, GitStatusFrame, GitStatusSnapshot, InitResult, LogOptions, LogPage, OperationContinueResult, PrCreateOptions,
  PrDescription, PrLinkResult, PrResult, PullResult, PushOptions,
  PushResult, RebaseOptions, RebaseResult, RefsSnapshot, RepoDiagnostics, RemoteListResult, ResetOptions, RevertOptions, ShowOptions,
  StagePatchOptions, StagePatchResult, StageResult, StashDropOptions, StashListResult, StashOpResult,
  StashPopOptions, StashPushOptions, SubmoduleStatusResult, TagCreateOptions, TagCreateResult, TagDeleteResult,
  TimeTravelResult, UnstageResult, WorktreeAddOptions, WorktreeAddResult, WorktreeListResult, WorktreeRemoveOptions, WorktreeRemoveResult,
} from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Git 插件的 host 面 RPC 服务（wire namespace = serviceKey = `git`）。 */
    git: GitService
  }
}

/** cordis bundle id，必须与 cordis.patch.yml 的 insert 行一致。 */
export const PLUGIN_ID = 'dsh-plugin-git'

/** npm 包名（host 半）。 */
export const PLUGIN_NAME = 'dsh-gitkit'

/**
 * serviceKey = Cordis 注册名 = wire namespace（端点 `git/ping` 等）。
 * 必须通过 `isTypertRemoteSegment`（`/^[A-Za-z0-9_$.-]+$/`）校验 —— map §2.1。
 * 注意：wire 值同时以字面量内联在 super(ctx, 'git')（generator 契约）。
 */
export const SERVICE_KEY = 'git'

/** 定时 fetch 默认间隔毫秒（v2 批次一 [清单 58]，D6=B 拍板默认开启；0 = 关闭）。 */
export const DEFAULT_AUTO_FETCH_INTERVAL_MS = 300_000

/**
 * identity 作用域 → `git config` 作用域旗标（查表收口，原四分支三元链）。
 * merged（与缺省 undefined）= 合并视图 = 无旗标；键集按 GitIdentityScope 全量
 * 枚举——新增作用域时编译期即报缺表项。
 */
const IDENTITY_SCOPE_FLAGS: Readonly<Record<GitIdentityScope, readonly string[]>> = Object.freeze({
  merged: [],
  local: ['--local'],
  global: ['--global'],
  system: ['--system'],
})

/**
 * autoFetch 的合成 scope 会话 id（后台定时 fetch 非 wire 请求——无调用会话可指）：
 * R7 缓解（计划 v3 §4 Phase 0 条目 6 + Phase 3 登记）下 autoFetch 仅在
 * `workspaceOverride` 非空时运行，而 ScopeResolver 规则 1 对**任何** sessionId 都
 * 解析到 override 目录（先于会话校验，scope.ts 解析规则 1）——合成 id 只作 wire
 * 身份占位，workspaceRoot 与 source 由 override 唯一决定（'workspace-override'）。
 * scope 只来自可信来源（§0.2 不变量 6）：该 id 是插件自身的后台任务标识，不是
 * 模型参数里的 sessionId。
 */
const AUTO_FETCH_SCOPE_SESSION_ID = 'auto-fetch'

/** GitRunner bounds 与工作区解析（Config；超时分档照 spec §1.0.2）。 */
export interface Config {
  /** git 可执行文件名或绝对路径；经 `subprocess.resolveExecutable` 解析。 */
  gitCommand?: string
  /** 快速命令超时：status/diff/log/refs/show（spec §1.0.2 fastTimeoutMs）。 */
  fastTimeoutMs?: number
  /** commit 超时：pre-commit hook 可能慢（spec §1.0.2 commitTimeoutMs）。 */
  commitTimeoutMs?: number
  /** 网络命令超时：push/pull/fetch（spec §1.0.2 networkTimeoutMs）。 */
  networkTimeoutMs?: number
  /** 单条 git 命令 stdout 内存上限字节（spec §1.0.2 默认 8 MiB）。 */
  outputMaxBytes?: number
  /**
   * diff/show 单文件 patch 上限字节，超过置 oversized（spec §1.0.2
   * diffFilePatchMaxBytes，默认 262_144；[清单 59]）。
   */
  diffFilePatchMaxBytes?: number
  /**
   * diff/show 单次调用 patch 总预算字节，超过停止追加 patch（spec §1.0.2
   * diffTotalPatchMaxBytes，默认 2_097_152；opencode patchBudget 语义对照）。
   */
  diffTotalPatchMaxBytes?: number
  /**
   * 工作区钉死（绝对目录）。空串 = 自动：最近顶层会话的 `session.header.cwd`
   * （workspace-changes 解析服务面，workspace.ts）；都没有 ⇒ `git/session-workspace-unresolved`。
   */
  workspaceOverride?: string
  /** fs 事件防抖毫秒（spec §1.0.2 debounceMs，默认 150——ZCode fileWatcherService DEBOUNCE_MS）。 */
  debounceMs?: number
  /**
   * 兜底轮询间隔毫秒（spec §1.0.2 pollIntervalMs，默认 60_000）。**必需项**：宿主
   * watch depth:0 不递归，嵌套目录编辑只有轮询能捕获（M9 任务口径）。
   */
  pollIntervalMs?: number
  /** host 文件监听开关（spec §1.0.2 watchEnabled，默认 true；false = 纯轮询）。 */
  watchEnabled?: boolean
  /** AI 提交信息 LLM 调用超时毫秒（spec §1.0.2 llmTimeoutMs，默认 60_000）。 */
  llmTimeoutMs?: number
  /**
   * LLM 路由显式覆盖（spec §1.0.2 llmProvider/llmModel，默认空串）。两者都非空
   * 才成对生效；否则用 host 侧缓存的最近 `request/header` 路由；都没有 ⇒
   * `git/llm-route-unresolved`（spec §1.7）。
   */
  llmProvider?: string
  llmModel?: string
  /**
   * 组装完成的 LLM 输入字节硬顶（任务口径；默认 262_144）。裁剪四上限之内
   * input 天然有界，超此硬顶 ⇒ `git/llm-failed { stage:'trim' }`（不静默二次裁剪）。
   */
  llmMaxInputBytes?: number
  /** log 每页默认条数（spec §1.0.2 logDefaultLimit，默认 500；client 传非有限 limit 时回落）。 */
  logDefaultLimit?: number
  /** log 单页上限（spec §1.0.2 logMaxLimit，默认 5_000——limit 钳制上界）。 */
  logMaxLimit?: number
  /**
   * 定时 fetch 间隔毫秒（v2 批次一 [清单 58]，D6=B 拍板默认**开启**：默认 300_000，
   * 0 = 关闭）。到点后台 fetch（upstream 三态推导复用 remote-ops 缺省解析链）；
   * 失败仅 logger.warn 不投 UI 错误（后台任务不得弹窗打扰），成功走 afterWrite
   * 语义刷新 behind（R3 帧，R2 去重下净零变化不推帧）。
   */
  autoFetchIntervalMs?: number
  /**
   * 提交护栏大文件阈值字节（v2 批次三 [清单 21]，方案 §5.5：默认 1 MiB）。
   * scanStaged 的 large-file 违规判定；commit 的 secret 硬阻断不消费此值。
   */
  guardLargeFileBytes?: number
  /**
   * 提交护栏构建产物目录模式表（v2 批次三 [清单 21]，方案 §5.5：默认常见产物目录表
   * DEFAULT_BUILD_PATTERNS）。段前缀匹配（可叠加默认表）；空串条目被忽略。
   */
  guardBuildPatterns?: string[]
  /**
   * 提交护栏密钥模式**用户叠加表**（v2 批次三 [清单 22]，方案 §5.5「可叠加」）。
   * 每条为**固定串**（大小写不敏感子串扫描——非正则，防 ReDoS/非法正则注入；登记为
   * 方案「模式表可叠加」的施工解释）。内置高置信度模式表（SECRET_PATTERNS）不受
   * 本项影响——本项只叠加。
   */
  guardSecretPatterns?: string[]
  /**
   * gh CLI 命令名或绝对路径（v2 批次四 [清单 46]，方案 §6.3：D1=A 载体；默认 'gh'，
   * 经 `subprocess.resolveExecutable` 解析——同 gitCommand 先例；解析失败/返回 null
   * ⇒ `git/pr-tool-missing`）。同时是 verify-load 负路径断言的注入点（方案 §6.7：
   * 真宿主进程无 face 注入通道，Config 是唯一可编程面——指向解析不到的固件名 ⇒
   * pr-tool-missing）。
   */
  ghCommand?: string
  /** 写操作审计环缓冲上限条数（v2 批次四 [清单 66]，方案 §6.3：默认 500）。 */
  auditMaxEntries?: number
  /**
   * Agent 工具档位（v3 批次三 [清单 45]，方案 §5.3：默认 `'off'`——工具面默认不改变
   * 既有部署行为，显式开启；D-γ=A 拍板）。`'readonly'` 注册 8 个只读工具、
   * `'readwrite'` 增 3 个写工具（git_stage/git_unstage/git_commit——白名单**不含**
   * merge/rebase/cherry-pick/reset 等历史改写类，§8 DG=A）。注册走 ctx.tools 可选
   * 切片（dsh-tools 未挂载的部署降级不注册，agentToolsStatus.toolsFaceAvailable=false
   * 可查——§5.5/§9）。
   */
  agentTools?: 'off' | 'readonly' | 'readwrite'
  /**
   * shell-git 引导 guard 开关（方案 §5.3：默认 `false`）。true 时对 shell 类工具
   * （名称匹配 bash|shell|pwsh|powershell|cmd——实际词表见 agent-tools.ts
   * SHELL_TOOL_NAME_RE，批次五评审收口对齐）的调用参数做 git 命令模式匹配，命中 ⇒
   * deny（文案引导改用 git_* 工具）。**误报/漏报面如实登记**：多行脚本/间接执行不在
   * 拦截面内；`git -c key=val commit` 形态（旗标后跟配置赋值）会漏拦（批次五评审
   * 登记）——引导性防线非安全边界（README §5 注明）。
   */
  agentToolBlockShellGit?: boolean
  /**
   * 检查点环容量（v3 批次四 [清单 39]，方案 §6.2：per-session 环的条目上限，默认
   * 50）。环只存 (sessionId, seq, turn) 索引行——容量不涉文件内容内存面。
   */
  checkpointMaxTurns?: number
  /**
   * 自动提交档位（v3 批次五 [清单 42]，方案 §7.2：默认 `'off'`——自动化默认不改变
   * 既有部署行为，显式开启；DA=C 会话锚定）。`'turn-end'` = 每回合 turn/end
   * （reason.kind==='completed'）+ 工作区非干净时自动 `add -A` → secret 扫描 →
   * 落一笔署名提交（automation.ts）。
   */
  autoCommitMode?: 'off' | 'turn-end'
  /**
   * 自动提交的消息来源（方案 §7.2：默认 `'template'`——零 LLM 调用；`'ai'` = 每次
   * completed turn 一次 message-gen 路由，未解析/失败回落模板——§7.9 成本注记）。
   */
  autoCommitMessage?: 'ai' | 'template'
  /** 自动提交模板（方案 §7.2：`{turn}` 占位符 = 回合号；默认 'chore: auto-commit session changes (turn {turn})'）。 */
  autoCommitTemplate?: string
  /**
   * 自动开分支档位（v3 批次五 [清单 43]，方案 §7.2：默认 `'off'`）。`'session-start'`
   * = 会话首回合 + 当前分支 ∈ autoBranchProtected + 工作区干净时建切
   * `autoBranchPrefix<短id>`（refs-admin 复用，branch-exists ⇒ 序号后缀递增）。
   */
  autoBranchMode?: 'off' | 'session-start'
  /** 自动分支名前缀（方案 §7.2：默认 'dsh/task-'；后缀 = 会话 id 短 token）。 */
  autoBranchPrefix?: string
  /** 受保护分支表（方案 §7.2：默认 ['main','master']——仅这些分支上才自动开任务分支）。 */
  autoBranchProtected?: string[]
  /**
   * 多工作区写守卫档位（0.4.1 Phase 0 fail-closed，计划 v3 §4 条目 3/D5：默认
   * `'ambiguity'`——`withWrite` 入口在 override 空且活跃会话的不同目录 > 1 时抛
   * `git/scope-required`（reason 'ambiguous-session-workspace'，零命令拒绝）；
   * `'off'` = 关闭守卫（启动 warn 一次）。**过渡配置**：0.5.0 逐方法 scope 首参
   * 落地后删除该键（计划 §4 Phase 3 与 §8——届时写作用域逐请求显式，无歧义可守）。
   */
  writeGuard?: 'ambiguity' | 'off'
}

/** `ping`/`identity`/`status`/`diff`/`followStatus`/写操作之外的可读常量：本服务当前端点清单（诊断用）。 */
export const REMOTE_METHODS = ['ping', 'identity', 'status', 'diff', 'followStatus', 'stage', 'unstage', 'discard', 'commit', 'push', 'pull', 'fetch', 'generateCommitMessage', 'log', 'refs', 'getCommitDetail', 'branchCreate', 'branchSwitch', 'branchDelete', 'tagCreate', 'tagDelete', 'remoteList', 'worktreeList', 'worktreeAdd', 'worktreeRemove', 'blame', 'compareBranches', 'cherryPick', 'revert', 'reset', 'abortOperation', 'stagePatch', 'stashPush', 'stashList', 'stashPop', 'stashDrop', 'scanStaged', 'repoDiagnostics', 'initRepository', 'submoduleStatus', 'auditLog', 'generatePrDescription', 'createPr', 'prForBranch', 'conflictList', 'conflictResolve', 'conflictMarkResolved', 'operationContinue', 'branchMerge', 'rebase', 'agentToolsStatus', 'checkpointList', 'checkpointDiff', 'checkpointRestore', 'attributionGet', 'automationStatus'] as const

/**
 * `REMOTE_METHODS` 的权威注释口径：16（v1）→25（批次一）→31（批次二）→38（批次三）→44（批次四：+initRepository/submoduleStatus/auditLog/generatePrDescription/createPr/prForBranch）→**48**（v3 批次一：+conflictList/conflictResolve/conflictMarkResolved/operationContinue）→**50**（v3 批次二：+branchMerge/rebase）→**51**（v3 批次三：+agentToolsStatus）→**55**（v3 批次四：+checkpointList/checkpointDiff/checkpointRestore/attributionGet）→**56**（v3 批次五：+automationStatus）→**56 不变**（0.5.0 提交序列 5，计划 v3 §3.2/§3.3：scope 是**参数**不是方法——51 个 scope 消费面 = 50 个 @Remote 方法首参 `gitRepoScope`（lookup 参数名 = key，豁免 ping/agentToolsStatus/auditLog/automationStatus/checkpointList/checkpointDiff 六个）+ autoFetchOnce（非 wire 后台面）；identity/diff 的次参改名 identityScope/diffScope）。
 */

/**
 * 写出口遥测字段对（{@link GitService.withWrite} fieldsOf 回调产物；Phase 2 样板收敛）：
 * `log` = 成功日志字段（logWrite/logRead 的 pairs——键序即消息串序，error-codes.ts
 * fields() 按插入序拼接；durationMs 位置逐方法保真：v1 四方法 commit/push/pull/fetch
 * 居首、其余居尾、autoFetch 的 logRead 无）+ `audit` = auditOk 白名单摘要字段（键序
 * 即 summary 串序，audit.ts summarizeAuditFields 同序拼接）。两表的字段面与键序被
 * tests/audit-snapshot.spec 全 op 快照逐字节钉死——改键序/字段 = 行为改动，禁。
 */
interface WriteTelemetry {
  log: Readonly<Record<string, unknown>>
  audit: Readonly<Record<string, unknown>>
}

/**
 * Git 插件 host 服务。构造即注册（`ctx.reflect.provide`），
 * 激活受 `static inject` 门控（subprocess 服务就绪才加载）。
 */
export class GitService extends TypertRemoteService {
  static inject = ['subprocess']

  static Config: z<Config> = z.object({
    gitCommand: z.string().default('git'),
    fastTimeoutMs: z.number().step(1).min(1_000).max(3_600_000).default(30_000),
    commitTimeoutMs: z.number().step(1).min(1_000).max(3_600_000).default(120_000),
    networkTimeoutMs: z.number().step(1).min(1_000).max(3_600_000).default(120_000),
    outputMaxBytes: z.number().step(1).min(1_024).default(DEFAULT_OUTPUT_MAX_BYTES),
    diffFilePatchMaxBytes: z.number().step(1).min(1).default(DIFF_FILE_PATCH_MAX_BYTES),
    diffTotalPatchMaxBytes: z.number().step(1).min(1).default(DIFF_TOTAL_PATCH_MAX_BYTES),
    workspaceOverride: z.string().default(''),
    debounceMs: z.number().step(1).min(0).max(60_000).default(DEFAULT_DEBOUNCE_MS),
    pollIntervalMs: z.number().step(1).min(1).max(3_600_000).default(DEFAULT_POLL_INTERVAL_MS),
    watchEnabled: z.boolean().default(true),
    llmTimeoutMs: z.number().step(1).min(1_000).max(3_600_000).default(60_000),
    llmProvider: z.string().default(''),
    llmModel: z.string().default(''),
    llmMaxInputBytes: z.number().step(1).min(1_024).max(16 * 1024 * 1024).default(DEFAULT_LLM_MAX_INPUT_BYTES),
    logDefaultLimit: z.number().step(1).min(1).max(100_000).default(DEFAULT_LOG_DEFAULT_LIMIT),
    logMaxLimit: z.number().step(1).min(1).max(100_000).default(DEFAULT_LOG_MAX_LIMIT),
    autoFetchIntervalMs: z.number().step(1).min(0).max(86_400_000).default(DEFAULT_AUTO_FETCH_INTERVAL_MS),
    guardLargeFileBytes: z.number().step(1).min(1).max(1024 * 1024 * 1024).default(DEFAULT_GUARD_LARGE_FILE_BYTES),
    guardBuildPatterns: z.array(z.string()).default([...DEFAULT_BUILD_PATTERNS]),
    guardSecretPatterns: z.array(z.string()).default([]),
    ghCommand: z.string().default('gh'),
    auditMaxEntries: z.number().step(1).min(1).max(10_000).default(DEFAULT_AUDIT_MAX_ENTRIES),
    // v3 批次三 [清单 45]：z.union(z.const) 联合 = dsh 树 gateway websocketCompression
    // 先例（packages/api/gateway/src/index.ts:219 同款三 const 形态）。
    agentTools: z.union([z.const('off'), z.const('readonly'), z.const('readwrite')]).default('off'),
    agentToolBlockShellGit: z.boolean().default(false),
    // v3 批次四 [清单 39]：per-session 检查点环容量（方案 §6.2 默认 50）。
    checkpointMaxTurns: z.number().step(1).min(1).max(10_000).default(DEFAULT_CHECKPOINT_MAX_TURNS),
    // v3 批次五 [清单 42/43]（方案 §7.2）：自动化六键——z.union(z.const) 联合 =
    // agentTools 三档同款先例（index.ts 构造期读取 + automation.ts 归一兜底双保险）。
    autoCommitMode: z.union([z.const('off'), z.const('turn-end')]).default('off'),
    autoCommitMessage: z.union([z.const('ai'), z.const('template')]).default('template'),
    autoCommitTemplate: z.string().default(DEFAULT_AUTO_COMMIT_TEMPLATE),
    autoBranchMode: z.union([z.const('off'), z.const('session-start')]).default('off'),
    autoBranchPrefix: z.string().default('dsh/task-'),
    autoBranchProtected: z.array(z.string()).default(['main', 'master']),
    // 0.4.1 Phase 0（计划 v3 §4 条目 3）：多工作区写守卫档位——z.union(z.const) 联合 =
    // agentTools 三档同款先例。**0.5.0 删除该键**（scope 首参落地后守卫失去存在意义）。
    writeGuard: z.union([z.const('ambiguity'), z.const('off')]).default('ambiguity'),
  })

  private readonly runners: Record<GitCommandClass, GitRunner>
  private readonly statusEngine: StatusEngine
  private readonly diffEngine: DiffEngine
  private readonly mutations: MutationEngine
  private readonly commitEngine: CommitEngine
  private readonly remoteOps: RemoteOpsEngine
  private readonly refsAdmin: RefsAdminEngine
  private readonly blameEngine: BlameEngine
  private readonly timeTravel: TimeTravelEngine
  private readonly conflicts: ConflictsEngine
  private readonly mergeRebase: MergeRebaseEngine
  private readonly stagingPatch: StagingPatchEngine
  private readonly stash: StashEngine
  private readonly guardScan: GuardScanEngine
  private readonly diagnostics: DiagnosticsEngine
  private readonly adminRepo: AdminRepoEngine
  private readonly submodule: SubmoduleEngine
  private readonly audit: AuditEngine
  private readonly pr: PrEngine
  private readonly messageGen: MessageGenEngine
  private readonly graph: GraphEngine
  private readonly statusWatcher: StatusWatcher
  private readonly workspace: WorkspaceResolver
  /**
   * 会话级仓库作用域解析器（0.5.0 提交序列 5，计划 v3 §3.1/§3.2）：wire 面的 lookup
   * provider resolve（resolveForWire——UI 路径，只抛 RemoteError）与本服务内部消费面
   * （autoFetchOnce 的后台 scope；watcher 分片每帧重解析）共用同一实例。
   * `this.workspace`（WorkspaceResolver）**尚未删除**：automation/agent-tools 的
   * 会话目录比对面（c6 scope 化收口）与写守卫歧义判据仍消费它——计划 §5.1
   * 「workspace.ts 0.5.0 删除」在 c6 落地。
   */
  private readonly scopes: ScopeResolver
  private readonly logger: GitLoggerFace
  /** Agent 工具面运行态（v3 批次三 [清单 45]——agentToolsStatus 投影宿主；registerAgentTools 原地更新）。 */
  private readonly agentToolsState: AgentToolsStatusState
  /** 会话事件观察（v3 批次四 [清单 39/40/41]——检查点环索引宿主；session-watch.ts 构造期挂监听）。 */
  private readonly sessionWatch: SessionWatch
  /** 检查点/归因引擎（v3 批次四——checkpointList/checkpointDiff/checkpointRestore/attributionGet）。 */
  private readonly checkpoints: CheckpointsEngine
  /** 自动化引擎（v3 批次五 [清单 42/43]——auto-commit/auto-branch 的会话事件驱动半）。 */
  private readonly automation: AutomationEngine
  /** 多工作区写守卫档位（0.4.1 Phase 0——writeGuard Config 投影，构造期定值）。 */
  private readonly writeGuard: 'ambiguity' | 'off'

  constructor(ctx: Context, config: Config) {
    // serviceKey 必须是源码字面量（typert-generator gatewayBindingArguments 契约）。
    super(ctx, 'git')
    const resolved = config as Required<Config>
    // `subprocess` 由宿主的 @deepseek-ai/dsh-subprocess 声明进 Context；本包不依赖其类型面，
    // 经 ctx.get 结构化取用（运行时对象即注入的 SubprocessRuntime）。
    const subprocess = ctx.get('subprocess') as unknown as SubprocessFace
    // 四实例装配：只读/写/提交/网络（spec §1.0.7 前缀两套 × §1.0.2 超时三档）。
    this.runners = createGitRunners(subprocess, {
      gitCommand: resolved.gitCommand,
      fastTimeoutMs: resolved.fastTimeoutMs,
      commitTimeoutMs: resolved.commitTimeoutMs,
      networkTimeoutMs: resolved.networkTimeoutMs,
      outputMaxBytes: resolved.outputMaxBytes,
    })
    this.workspace = new WorkspaceResolver(resolved.workspaceOverride, ctx as unknown as GitWorkspaceQueryHost)
    // 会话级作用域解析器（计划 §3.1 ScopeDeps 四切片函数式现读通道——fiber 时序跟随，
    // 缺席即逐级降级；ctx.get 的 strict 抛错吸收与形状校验在本类静态读取器）。
    this.scopes = new ScopeResolver({
      override: resolved.workspaceOverride,
      sessions: () => GitService.readSessionsFace(ctx),
      workingDirectory: () => GitService.readWorkingDirectoryFace(ctx),
      persistence: () => GitService.readSessionPersistenceFace(ctx),
      projectionCache: () => GitService.readSessionProjectionCacheFace(ctx),
    })
    // typert lookup provider 注册（0.5.0 提交序列 5，计划 v3 §3.2 落纸值；S1 spike
    // 实测结论 §3.2 条目 1/2）：wire 面全部 50 个 scope 首参方法的 `gitRepoScope`
    // 参数由本 provider 解析——gateway 收到 `gitRepoScopeId`（wire 身份 = sessionId）
    // 后调 resolve，resolveForWire 失败抛 RemoteError 原样透传（绝不返回 undefined
    // ——那会折叠成 gateway/lookup-not-found，丢域码诊断）。
    // 注册时序：`ctx.inject(['sessions','typert'])`（不裸 ctx.get）——插件 fiber 内
    // 注册，宿主两服务就绪即生效；tests 裸 Context 无 sessions/typert 时不触发（直连
    // 调用面不消费 provider，无影响）。`resource` 按 S1 结论省略（§3.2「resource 缺席
    // 差异」落纸）：TypertResourceKindFor 依赖 TypertResourceMap 声明合并，本包类型
    // 程序无 session 资源注册 ⇒ 声明即 never，resource:'session' 类型不可达；resource
    // 只影响资源声明面、不影响 lookup 解析。
    ctx.inject(['sessions', 'typert'], (scope) => {
      scope.typert.lookups.register('gitRepoScope', {
        parameter: 'gitRepoScope',
        wire: 'gitRepoScopeId', // wire 固定为 `${key}Id`（生成器契约，analyzer 实读）。
        hostTypeSymbol: 'dsh-gitkit/types#GitRepoScope',   // S1 build:host 产物实读钉死。
        wireTypeSymbol: 'dsh-gitkit/types#GitRepoScopeId', // S1 同上；wire 类型必须是命名公共类型。
        resolve: (sessionId) => this.scopes.resolveForWire(sessionId),
      })
    })
    this.statusEngine = new StatusEngine(this.runners.readonly, {
      cacheTtlMs: STATUS_CACHE_TTL_MS,
    })
    this.diffEngine = new DiffEngine(this.runners.readonly, {
      filePatchMaxBytes: resolved.diffFilePatchMaxBytes,
      totalPatchMaxBytes: resolved.diffTotalPatchMaxBytes,
    })
    // 写操作引擎（spec §1.3/§1.4）：discard/unstage 的守卫走 fresh status 扫描，
    // commit 的守卫走只读实例，执行走 write/commit 实例（git-runner.ts 四实例语义）。
    // （commitEngine 的构造在 this.logger 赋值之后——护栏守卫需要 logger。）
    this.mutations = new MutationEngine(this.runners.write, this.statusEngine)
    // 远端同步引擎（spec §1.5/§1.6 + M6 任务口径）：守卫/预检走只读实例与 fresh
    // 扫描，push/pull/fetch 执行走 network 实例（networkTimeoutMs 熔断）。
    this.remoteOps = new RemoteOpsEngine(this.runners.network, this.runners.readonly, this.statusEngine)
    // refs 管理引擎（v2 批次一 [清单 23/30/57/62/68]）：变更类走 write 实例（hooks
    // 不相关但 WRITE_PREFIX 前缀集一致），查询/预检/回读走只读实例 + fresh 扫描（脏区
    // 守卫）+ workspace 探测（repoRoot 发现，graph.ts 同款）。
    this.refsAdmin = new RefsAdminEngine(this.runners.write, this.runners.readonly, this.statusEngine)
    // blame 引擎（v2 批次二 [清单 34]）：只读实例 + workspace 探测 + outputMaxBytes
    // 互相校验（单次 50_000 行硬顶 = min(50_000, floor(outputMaxBytes/128))）。
    this.blameEngine = new BlameEngine(this.runners.readonly, {
      outputMaxBytes: resolved.outputMaxBytes,
    })
    // 时间旅行引擎（v2 批次二 [清单 37]）：执行走 write 实例（fastTimeoutMs——§4.5
    // 定死「写 runner 档」，commitTimeoutMs 只属 commit runner），预检/回读走只读
    // 实例，守卫走 fresh 扫描（acknowledged/baseRevision/中间态/no-branch）。
    this.timeTravel = new TimeTravelEngine(this.runners.write, this.runners.readonly, this.statusEngine)
    this.logger = (ctx as unknown as { logger: GitLoggerFace }).logger
    // 0.4.1 Phase 0（计划 §4 条目 3）：写守卫档位投影（logger 赋值之后——'off' 启动
    // warn 一次；0.5.0 删除该键，过渡配置的降档要有痕迹可查）。
    this.writeGuard = resolved.writeGuard ?? 'ambiguity'
    if (this.writeGuard === 'off') {
      this.logger.warn('git writeGuard=off: multi-workspace write guard disabled (temporary key, removed in 0.5.0)')
    }
    // 冲突解决引擎（v3 批次一 [清单 13]）：resolve/mark/continue 执行走 write 实例、
    // fresh porcelain v2 扫描与中间态探测（共享 detectOperation）走只读实例；repo 发现
    // 走 workspace 探测（stash.ts 同款）。fresh 扫描不经 StatusEngine TTL 缓存（§3.2）。
    this.conflicts = new ConflictsEngine(this.runners.write, this.runners.readonly, {
      logger: this.logger,
    })
    // merge/rebase 引擎（v3 批次二 [清单 28/29]）：执行走 write 实例（fastTimeoutMs——
    // §4.5 定死「写 runner 档」；rebase 多提交慢场景实测超时再开独立档，§4.9），预检/
    // 回读走只读实例，守卫走 fresh 扫描 + 批次一共享 detectOperation + 从严档脏区拒绝。
    this.mergeRebase = new MergeRebaseEngine(this.runners.write, this.runners.readonly, this.statusEngine, {
      logger: this.logger,
    })
    // commit 引擎（spec §1.4 + v2 批次三 [清单 18/22/63]）：trailers 组装、process
    // 捕获与 secret 硬阻断守卫（guard = Config 护栏三键——scanStaged 预检面共用）。
    // 兜底归一：真宿主由 schemastery 默认值填充；直接构造（测试）不带 schema 面时
    // 以常量默认兜底（schemastery .default 只在键缺席时生效，显式 undefined 不触发）。
    const guardOptions = {
      largeFileBytes: resolved.guardLargeFileBytes ?? DEFAULT_GUARD_LARGE_FILE_BYTES,
      buildPatterns: resolved.guardBuildPatterns ?? [...DEFAULT_BUILD_PATTERNS],
      secretPatterns: resolved.guardSecretPatterns ?? [],
    }
    this.commitEngine = new CommitEngine(this.runners.commit, this.runners.readonly, {
      logger: this.logger,
      guard: guardOptions,
    })
    // hunk/行级暂存引擎（v2 批次三 [清单 10]，D7=B 两态）：执行走 write 实例、
    // repoRoot probe 走只读实例（staging-patch.ts）。
    this.stagingPatch = new StagingPatchEngine(this.runners.write, this.runners.readonly, {
      logger: this.logger,
    })
    // stash 引擎（v2 批次三 [清单 14]，D4=B）：push/pop/drop 走 write 实例、list 与
    // 序号预检走只读实例、守卫走 fresh 扫描（stash.ts）。
    this.stash = new StashEngine(this.runners.write, this.runners.readonly, this.statusEngine, {
      logger: this.logger,
    })
    // 提交护栏扫描引擎（v2 批次三 [清单 21/22]）：只读实例（cat-file 面）+ Config
    // 护栏三键（guard-scan.ts；模式表自研零新依赖，redactedMatch 脱敏）——同一
    // guardOptions（与 commit 守卫共用一份归一后的参数源）。
    this.guardScan = new GuardScanEngine(this.runners.readonly, {
      ...guardOptions,
      logger: this.logger,
    })
    // 仓库诊断引擎（v2 批次三 [清单 56]）：只读实例 + node fs 顶层 CRLF 抽样
    // （diagnostics.ts）。
    this.diagnostics = new DiagnosticsEngine(this.runners.readonly, {
      logger: this.logger,
    })
    // 写操作审计环缓冲引擎（v2 批次四 [清单 66]，§6.5 双出口挂钩）：不依赖 git 实例
    // ——服务面在写方法的成功/失败两出口调 record（auditOk/auditFail）。
    // 兜底归一：真宿主由 schemastery 默认值填充；直接构造（测试）不带 schema 面时
    // 以常量默认兜底（commitEngine guardOptions 同款注记）。
    this.audit = new AuditEngine({ maxEntries: resolved.auditMaxEntries ?? DEFAULT_AUDIT_MAX_ENTRIES })
    // 仓库初始化引擎（v2 批次四 [清单 8]）：init 走 write 实例、非仓库态预检/回读
    // 走只读实例（admin-repo.ts）。
    this.adminRepo = new AdminRepoEngine(this.runners.write, this.runners.readonly, {
      logger: this.logger,
    })
    // submodule 状态引擎（v2 批次四 [清单 61]，只列不递归）：只读实例双读归并
    // （submodule.ts）。
    this.submodule = new SubmoduleEngine(this.runners.readonly, {
      logger: this.logger,
    })
    // PR 引擎（v2 批次四 [清单 46/69]，D1=A gh CLI 载体）：transport 结构切片缺省
    // 包真 SubprocessFace（单测可注入假实现——pr.ts；真宿主无 face 注入通道），
    // ghCommand 经 resolveExecutable 解析（gitCommand 先例），超时档 = network。
    this.pr = new PrEngine(subprocessGhTransport(subprocess), this.runners.readonly, {
      ghCommand: resolved.ghCommand ?? 'gh',
      networkTimeoutMs: resolved.networkTimeoutMs,
      logger: this.logger,
    })
    // AI 提交信息引擎（spec §1.7 + M7 任务口径）：只读实例 + DiffEngine staged 路 +
    // 宿主 ctx.llm 结构切片（缺席不阻断激活——调用时落 git/llm-failed call）；
    // session/event 路由捕获与 workspace 的 turn/start 监听同机制自挂。
    this.messageGen = new MessageGenEngine(
      this.runners.readonly,
      this.diffEngine,
      GitService.readLlmFace(ctx),
      ctx as unknown as GitRouteEventHost,
      {
        llmProvider: resolved.llmProvider,
        llmModel: resolved.llmModel,
        llmTimeoutMs: resolved.llmTimeoutMs,
        llmMaxInputBytes: resolved.llmMaxInputBytes,
        logger: this.logger,
      },
    )
    // 0.5.0 提交序列 4（计划 §3.5 分片化）+ 序列 5（ScopeResolver 接线）：引擎按
    // sessionId 分片——重解析通道按分片键传参。wire 流挂载真会话分片（followStatus
    // 首参 gitRepoScope 的 sessionId）；每帧经 resolveForWire 重解析（UI 路径不上溯），
    // workspaceRoot 迁移即关/重建 watch + scope 帧；解析失败出错误帧不动解析锚。
    this.statusWatcher = new StatusWatcher(this.statusEngine, GitService.readFsFace(ctx), (sessionId) => this.scopes.resolveForWire(sessionId), {
      debounceMs: resolved.debounceMs,
      pollIntervalMs: resolved.pollIntervalMs,
      watchEnabled: resolved.watchEnabled,
      logger: this.logger,
    })
    // 即时跟随监听（0.5.0 提交序列 4，计划 §3.5）：workingDirectory.set append 的
    // workspace-root/change 事件（data = { cwd }）经 session/event 发布——与 turn/start
    // 监听同一机制（workspace.ts 先例，监听随宿主 fiber 清理，不进 static inject）。
    // 触发该会话分片 requestSync(session.id, 'scope')：分片不钉死 scope，下一次重算
    // 经 resolveForWire 重解析出新 workspaceRoot → 关/重建 watch、清 R2 基线、scope 帧
    // （R2 旁路）即时通告客户端；R4 轮询兜底不受影响。分片无订阅者（会话无打开的面板）
    // 时 requestSync 为 no-op——R1 initial 已携带订阅时刻的最新世界。
    ;(ctx as unknown as GitSessionEventHost).on('session/event', (session: GitSessionFace, event: GitSessionEventFace) => {
      if (event.type !== 'workspace-root/change') return
      if (typeof session?.id !== 'string' || session.id === '') return
      this.statusWatcher.requestSync(session.id, 'scope')
    })
    // 提交图数据层引擎（spec §1.8 + F7 任务口径）：只读实例 + DiffEngine（commitDiff
    // 的 merge 第一父/根提交 --root/预算环复用）+ log 两钳制常量。
    this.graph = new GraphEngine(this.runners.readonly, this.diffEngine, {
      logDefaultLimit: resolved.logDefaultLimit,
      logMaxLimit: resolved.logMaxLimit,
    })
    // Agent 工具面（v3 批次三 [清单 45]，plan §5.5）：可选切片注册 effect——全档位
    // 观测（toolsFaceAvailable 与 mode 解耦），注册面在 'off' 时零工具、guard 关时
    // 零 guard（工具面默认不改变既有部署行为，D-γ=A；宽限期 warn 仅在功能启用时
    // 发声——agent-tools.ts）。state 先建（agentToolsStatus 投影宿主），
    // registerAgentTools 即时尝试 + 'internal/service' 事件跟随 + 宽限期降级 warn
    // （agent-tools.ts 文件头时序注；ctx.tools 结构读取**绝不进 static inject**——
    // 未挂 tools 的部署整个 git 服务拒载是禁区）。写工具的 audit 双出口在工具体内
    // （引擎层无 audit——agent-tools.ts 文件头审计注）；onWrite = 服务面 afterWrite
    // （写工具成功后 status 失效 + R3 帧——automation.ts onWrite 同口径，与 RPC 写
    // 同刷新纪律）。Config 热更 = 非 volatile 改动 ⇒ fiber 重载 ⇒ 构造期重挂
    // （plan §5.5 天然满足）。
    this.agentToolsState = {
      mode: resolved.agentTools ?? 'off',
      toolsFaceAvailable: false,
      registered: [],
    }
    {
      const engines: AgentToolEngines = {
        status: this.statusEngine,
        diff: this.diffEngine,
        graph: this.graph,
        blame: this.blameEngine,
        mutations: this.mutations,
        commit: this.commitEngine,
        guardScan: this.guardScan,
        diagnostics: this.diagnostics,
      }
      const mode = this.agentToolsState.mode
      const blockShellGit = resolved.agentToolBlockShellGit === true
      ctx.effect(() => {
        const registration = registerAgentTools({
          mode,
          blockShellGit,
          engines,
          // 0.5.0 提交序列 6（计划 §3.6）：工具作用域面 = ScopeResolver——全部工具的
          // 作用域来源 exec.agent?.id，存在 ⇒ resolve({allowParent:true})、缺失 ⇒
          // 零命令 git/scope-required（0.4.1 的临时比对面随 WorkspaceResolver 退役）。
          scopes: this.scopes,
          audit: this.audit,
          host: ctx as unknown as GitAgentToolsEventHost,
          readFace: () => GitService.readAgentToolsFace(ctx),
          logger: this.logger,
          state: this.agentToolsState,
          // 0.5.0 提交序列 3（计划 §3.4 写后按键失效）：工具面写后携带其解析出的
          // scope 回流 afterWrite——本仓写只失效本仓 status 缓存条目。
          onWrite: (scope) => { this.afterWrite(scope) },
        })
        return () => { registration.dispose() }
      })
    }
    // 会话事件观察（v3 批次四 [清单 39/40/41]，plan §6.4）：构造期挂 session/event +
    // session/disposed（workspace.ts WorkspaceResolver 先例——监听随宿主 fiber 清理，
    // 绝不进 static inject）；per-session 环容量 Config.checkpointMaxTurns。消费面 =
    // workspace/changes 事件（事件自身携带 seq，data.turn）建索引 + turn/end 补
    // endedAt/reason；workspaceChanges 服务经可选切片逐次现读（未挂载部署索引照建、
    // summary null / 操作侧 checkpoint-unavailable 降级——plan §0.2-②③）。
    this.sessionWatch = new SessionWatch(ctx as unknown as SessionWatchHost, {
      maxTurns: resolved.checkpointMaxTurns ?? DEFAULT_CHECKPOINT_MAX_TURNS,
      logger: this.logger,
    })
    // 检查点/归因引擎（v3 批次四）：restore 的 apply 走 write 实例、repoRoot/HEAD 探测
    // 走只读实例（staging-patch 同款 probe 面）、attribution 走 StatusEngine 快照，
    // 环索引走 SessionWatch；readFace 闭包逐次现读（服务 fiber 时序跟随——ctx.tools 同款）。
    this.checkpoints = new CheckpointsEngine(this.runners.write, this.runners.readonly, this.statusEngine, this.sessionWatch, {
      readFace: () => GitService.readWorkspaceChangesFace(ctx),
      logger: this.logger,
    })
    // 自动化引擎（v3 批次五 [清单 42/43]，plan §7.3）：构造期挂 session/event +
    // session/disposed（批次四 session-watch.ts 同款接线——绝不进 static inject），
    // 消费 turn/end(completed) 走 auto-commit、turn/start（per-session 判重）走
    // auto-branch；add -A/reset 走 write 实例、中间态探测走只读实例、fresh status
    // 双检走 StatusEngine、落提交复用 CommitEngine、建切复用 RefsAdminEngine、AI 消息
    // 路由复用 MessageGenEngine（'ai' 档且未解析/失败回落模板）、审计双出口复用
    // AuditEngine（§1-SOP(b)）；guardOptions 与 commit 引擎共用同一份归一参数源；
    // onWrite = 服务面 afterWrite（status 失效 + R3 帧——自动化写后与 RPC 写同刷新）。
    // 并发纪律 + 永不报错（§7.4 零新码）在引擎内收敛——automation.ts 文件头。
    this.automation = new AutomationEngine({
      gitWrite: this.runners.write,
      gitRead: this.runners.readonly,
      status: this.statusEngine,
      // 0.5.0 提交序列 6（计划 §3.6）：自动化作用域 = ScopeResolver——触发事件
      // sessionId 直接 resolveForWire（解析失败 ⇒ 跳过 + audit scope-unavailable；
      // 0.4.1 的「与全局解析比对」临时核对删除）。
      scopes: this.scopes,
      commit: this.commitEngine,
      refsAdmin: this.refsAdmin,
      messageGen: this.messageGen,
      audit: this.audit,
      guard: guardOptions,
      // 0.5.0 提交序列 3（计划 §3.4 写后按键失效）：自动化写后携带本会话 scope
      // 回流 afterWrite——本仓写只失效本仓 status 缓存条目。
      onWrite: (scope) => { this.afterWrite(scope) },
    }, ctx as unknown as SessionWatchHost, {
      autoCommitMode: resolved.autoCommitMode ?? 'off',
      autoCommitMessage: resolved.autoCommitMessage ?? 'template',
      autoCommitTemplate: resolved.autoCommitTemplate ?? DEFAULT_AUTO_COMMIT_TEMPLATE,
      autoBranchMode: resolved.autoBranchMode ?? 'off',
      autoBranchPrefix: resolved.autoBranchPrefix ?? 'dsh/task-',
      autoBranchProtected: resolved.autoBranchProtected ?? ['main', 'master'],
      logger: this.logger,
    })
    // 装载标记（runbook §5.4：ctx.logger.info 不出现在控制台，调试标记用 stdout）。
    process.stdout.write('[dsh-plugin-git] GitService active (serviceKey=git)\n')
    // 定时 fetch（v2 批次一 [清单 58]，D6=B）：Cordis effect 内挂 interval——句柄在
    // effect 体注册、cleanup 返回给宿主（fiber 卸载时清理，无模块级句柄纪律）；
    // 0 = 关闭。到点后台 fetch（{@link autoFetchOnce}），失败仅 warn 不投 UI。
    if (resolved.autoFetchIntervalMs > 0) {
      ctx.effect(() => {
        const timer = setInterval(() => { void this.autoFetchOnce() }, resolved.autoFetchIntervalMs)
        timer.unref()
        this.autoFetchTimer = timer
        return () => {
          clearInterval(timer)
          if (this.autoFetchTimer === timer) this.autoFetchTimer = null
        }
      })
    }
  }

  /**
   * 存活探测：跑一次 `git --version` 返回本机 git 自述。
   * @returns `{ ok: true, gitVersion }`（序列化边界：plain object + string）。
   * @throws git 不可执行 / 超时 / 被中止时抛错 → gateway 折叠为
   *   `{ ok: false, error }`（map §2.4：普通 Error 折叠为 gateway/internal，message 保留）。
   */
  @Remote
  async ping(): Promise<GitPingResult> {
    // git --version 不依赖工作树；cwd 取临时目录根，避开宿主进程 cwd 的偶然性。
    const result = await this.runners.readonly.run(['--version'], {
      cwd: process.env.TEMP ?? process.cwd(),
      op: 'ping(--version)',
      signal: signalOf(),
    })
    if (result.exitCode !== 0 || result.truncated) {
      // message 经 gateway 原样回传（gateway/internal 折叠保留 message）——stderr 必须先
      // 脱敏再内嵌，绕过 sanitizeStderr 调用点的明文通道不留（评审 ④-L low 项修复）。
      throw new Error(`git --version failed: exit=${String(result.exitCode)} stderr=${sanitizeStderr(result.stderr).trim().slice(0, 200)}`)
    }
    const gitVersion = result.stdout.trim().split(/\r?\n/, 1)[0] ?? ''
    logRead(this.logger, 'ping', { gitVersion })
    return { ok: true, gitVersion }
  }

  /**
   * git 身份查询（spec §1.4 commit 前置校验第 1 步的独立查询面 [清单 55]）：
   * 对请求会话的仓库跑 `git config --get [--local|--global|--system] user.name|user.email`。
   * 退出码语义（任务口径 + 本机 git 2.55.0.windows.2 实测）：0 = 有值（空串值按缺失）；
   * **1 = 键未设置（缺失）**；≥2 = 命令失败（`git/git-error`，stderr 脱敏后进 details）。
   * 0.5.0 提交序列 5（计划 v3 §3.2/§3.3）：首参 `gitRepoScope`（lookup 参数名 = key，
   * gateway 经 provider 解析）；原首参 `scope`（GitIdentityScope）改名 `identityScope`
   * ——避免 identity(scope, scope,…) 双 scope 词汇碰撞（wire + client + verify:load 同步）。
   * @param gitRepoScope 请求会话的仓库作用域（wire 侧只传 gitRepoScopeId）。
   * @param identityScope 配置作用域；缺省 = 合并视图（与 commit 前置校验同语义）。
   * @returns 两个键的生效值与缺失清单；不抛 identity-missing（查询面返回状态，
   *   抛该码的职责在 commit 前置校验）。workspaceSource = scope.source 的收窄投影
   *   （GitScopeSource 四态 → wire 两态：'workspace-override' 同名直传，其余三态皆
   *   「会话解析」语义 ⇒ 'session'——wire 结果词汇不扩面，client 显示面零改动）。
   */
  @Remote
  async identity(gitRepoScope: GitRepoScope, identityScope?: GitIdentityScope, signal?: AbortSignal): Promise<GitIdentityResult> {
    const name = await this.configGet(gitRepoScope.workspaceRoot, identityScope, 'user.name', signal)
    const email = await this.configGet(gitRepoScope.workspaceRoot, identityScope, 'user.email', signal)
    const missing = [
      ...(name === null ? ['user.name'] : []),
      ...(email === null ? ['user.email'] : []),
    ]
    logRead(this.logger, 'identity', {
      identityScope: identityScope ?? 'merged',
      workspaceSource: gitRepoScope.source,
      complete: missing.length === 0,
    })
    return {
      name,
      email,
      missing,
      complete: missing.length === 0,
      workspace: gitRepoScope.workspaceRoot,
      workspaceSource: gitRepoScope.source === 'workspace-override' ? 'workspace-override' : 'session',
    }
  }

  /**
   * 单键 `git config --get`（exit 1 = 缺失 → null，其余非零 → git/git-error）——共享
   * 实现在 op-guards.ts configGetScalar（四份同语义实现收口）；identityScope 旗标组装
   * 留在调用侧（IDENTITY_SCOPE_FLAGS 查表），失败出口的 logFailure 经 onFailure 保序。
   */
  private async configGet(
    workspaceRoot: string,
    identityScope: GitIdentityScope | undefined,
    key: 'user.name' | 'user.email',
    signal?: AbortSignal,
  ): Promise<string | null> {
    const scopeFlag = identityScope === undefined ? [] : IDENTITY_SCOPE_FLAGS[identityScope]
    return configGetScalar(
      this.runners.readonly,
      workspaceRoot,
      ['config', ...scopeFlag, '--get', key],
      `identity(config --get ${key})`,
      signal,
      () => { logFailure(this.logger, 'identity', 'git/git-error', { key }) },
    )
  }

  /**
   * 工作区快照（spec §1.1 [清单 1/5/6/24/64/65]）：porcelain v2 `-z` + 并发 numstat 双路。
   * 权限 A；幂等；<2s 快照缓存 + 进行中扫描去重（StatusEngine）。
   * @throws git/no-repository（工作区不是仓库，details.probed = 工作区路径——[清单 54]）、
   *   git/git-error op='resolve-git'（git 不可用）、git/session-workspace-unresolved、
   *   git/timeout、git/git-error（git 失败兜底）。
   */
  @Remote
  async status(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<GitStatusSnapshot> {
    const startedAt = Date.now()
    const state = await this.statusEngine.current(gitRepoScope, signal)
    if (state.error !== null) {
      logFailure(this.logger, 'status', state.error.code)
      throw state.error
    }
    const snapshot = state.snapshot
    logRead(this.logger, 'status', {
      durationMs: Date.now() - startedAt,
      pathCount: snapshot.staged.length + snapshot.unstaged.length + snapshot.untracked.length,
    })
    return snapshot
  }

  /**
   * 文件级 diff（spec §1.2 [清单 2/3/59]）：工作区/暂存双路 + untracked no-index 特例。
   * 权限 A；幂等；无缓存（每次实跑）。单文件 patch 失败不炸整体（patch:null，
   * 调用仍成功）；listing 失败/非仓库抛域错误。
   * @param diffScope 'worktree' = 工作区对 index；'staged' = index 对 HEAD（[清单 3]）。
   * @param path null = 该 diffScope 全部变更文件（预算内）；给定 = 单文件（不在变更
   *   集合内 ⇒ files: []）。
   * @throws git/no-repository（details.probed）、git/session-workspace-unresolved、
   *   git/timeout、git/git-error（listing 失败兜底）。
   */
  @Remote
  async diff(gitRepoScope: GitRepoScope, diffScope: DiffScope, path: string | null, signal?: AbortSignal): Promise<DiffResult> {
    const startedAt = Date.now()
    const result = await this.diffEngine.diff(gitRepoScope, diffScope, path, signal)
    logRead(this.logger, 'diff', {
      scope: diffScope,
      pathCount: result.files.length,
      totalTruncated: result.totalTruncated,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  /**
   * 暂存路径（spec §1.3 [清单 9]；权限 B）：`git --literal-pathspecs add -- <paths>`，
   * untracked 路径也走 add。空数组 ⇒ git/no-paths（任务口径，不做 `git add -A` 静默
   * 扩权）。写后失效：status 缓存作废 + R3 mutation 帧（§2.3 失效矩阵）。
   * @throws git/no-paths、git/session-workspace-unresolved、git/no-repository、
   *   git/git-error、git/timeout。
   */
  @Remote
  async stage(gitRepoScope: GitRepoScope, paths: string[], signal?: AbortSignal): Promise<StageResult> {
    return this.withWrite(gitRepoScope, 'stage', (scope) => this.mutations.stage(scope, paths, signal), (result, durationMs) => ({
      log: { pathCount: result.staged, durationMs },
      audit: { pathCount: result.staged },
    }))
  }

  /**
   * 取消暂存（spec §1.3 [清单 12]；权限 B）：`git restore --staged -- <paths>`；
   * unborn 分支回落 `git rm --cached`（[清单 64]）、极老 git 回落 `git reset HEAD`。
   * 不在暂存视图内的路径按 no-op 跳过（幂等重击不报错）。
   * @throws git/no-paths、git/session-workspace-unresolved、git/no-repository、
   *   git/git-error、git/timeout。
   */
  @Remote
  async unstage(gitRepoScope: GitRepoScope, paths: string[], signal?: AbortSignal): Promise<UnstageResult> {
    return this.withWrite(gitRepoScope, 'unstage', (scope) => this.mutations.unstage(scope, paths, signal), (result, durationMs) => ({
      log: { pathCount: result.unstaged, durationMs },
      audit: { pathCount: result.unstaged },
    }))
  }

  /**
   * 丢弃变更（spec §1.3 [清单 12]；权限 C，UI 二次确认）：三重守卫——acknowledged
   * 旗标、baseRevision 乐观并发、最新 status 逐路径路由（untracked → clean -fd /
   * worktree 变更 → restore / 仅暂存条目与冲突文件 → 整请求拒绝 git/bad-request）。
   * 任一守卫失败零命令执行。
   * @throws git/no-paths、git/bad-request、git/session-workspace-unresolved、
   *   git/no-repository、git/git-error、git/timeout。
   */
  @Remote
  async discard(gitRepoScope: GitRepoScope, options: DiscardOptions, signal?: AbortSignal): Promise<DiscardResult> {
    return this.withWrite(gitRepoScope, 'discard', (scope) => this.mutations.discard(scope, options, signal), (result, durationMs) => ({
      log: { pathCount: result.discarded, durationMs },
      audit: { pathCount: result.discarded },
    }))
  }

  /**
   * 提交（spec §1.4 [清单 11/15/17/19/20/55/64]；权限 C）：全守卫链（仓库发现 →
   * 身份 → 空提交保护 → 消息校验，非阻断 Conventional 警示）→ `git commit -F -`
   * （message 经 stdin；amend 空消息 = --no-edit 两路；skipHooks = --no-verify，
   * 否则保留用户 hook）→ hook 失败分类 git/hook-failed（stderr 脱敏进 details）→
   * 回读最终 message 回带（commit-msg hook 改写后的权威值）。超时 commitTimeoutMs
   * 熔断 ⇒ git/timeout { op:'commit' }。
   * @throws git/no-repository、git/identity-missing、git/nothing-staged、
   *   git/empty-message、git/hook-failed、git/session-workspace-unresolved、
   *   git/timeout、git/git-error。
   */
  @Remote
  async commit(gitRepoScope: GitRepoScope, options: CommitOptions, signal?: AbortSignal): Promise<CommitResult> {
    return this.withWrite(gitRepoScope, 'commit', (scope) => this.commitEngine.commit(scope, options, signal), (_result, durationMs) => ({
      // 日志不含 message 正文（spec §1.0.6）；durationMs 居首 = v1 四方法 logWrite 字段序。
      log: { durationMs, amend: options.amend, skipHooks: options.skipHooks },
      audit: { amend: options.amend, skipHooks: options.skipHooks, trailerCount: options.trailers?.length ?? 0 },
    }))
  }

  /**
   * 推送（spec §1.5 [清单 25/26/67]；权限 C）：force 双闸守卫（v2 批次一 [清单 27]，
   * force=true 需 acknowledged 且跳过 diverged 预检——语义即覆盖远端）→ detached/unborn
   * 拒绝 → 上游三态判定（无上游/gone → set-upstream 路径，gone 态严禁 rev-list；正常
   * 且非 force → rev-list diverged 前置检测）→ 显式 remote（options.remote 直查存在性，
   * 缺省走解析链）+ 全量 refspec 执行（禁裸 push——B3）→ stderr 脱敏分类
   * （authentication/network/push-rejected/diverged）。超时 networkTimeoutMs 熔断。
   * @throws git/bad-request 'force-unacknowledged'、git/no-branch、git/no-upstream、
   *   git/no-remote、git/choose-remote、git/diverged、git/push-rejected、git/auth-failed、
   *   git/session-workspace-unresolved、git/no-repository、git/timeout、git/git-error。
   */
  @Remote
  async push(gitRepoScope: GitRepoScope, options: PushOptions, signal?: AbortSignal): Promise<PushResult> {
    return this.withWrite(gitRepoScope, 'push', (scope) => this.remoteOps.push(scope, options, signal), (result, durationMs) => ({
      log: { durationMs, setUpstream: result.setUpstreamUsed, remote: result.remote, branch: result.branch },
      audit: { remote: result.remote, branch: result.branch, setUpstream: result.setUpstreamUsed, force: options.force === true },
    }))
  }

  /**
   * 拉取 --ff-only（spec §1.6 [清单 25]；权限 C）：detached/unborn 拒绝 → 脏区拒绝
   * （git/dirty-worktree，任务口径）→ 上游三态（no-upstream/gone ⇒ git/no-upstream）→
   * diverged 预检 ⇒ git/pull-diverged → `git pull --ff-only --no-rebase`（ff 拒绝
   * 运行期重读计数落同码）。
   * @throws git/no-branch、git/dirty-worktree、git/no-upstream、git/pull-diverged、
   *   git/auth-failed、git/session-workspace-unresolved、git/no-repository、
   *   git/timeout、git/git-error。
   */
  @Remote
  async pull(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<PullResult> {
    return this.withWrite(gitRepoScope, 'pull', (scope) => this.remoteOps.pull(scope, signal), (result, durationMs) => ({
      log: { durationMs, remote: result.remote },
      audit: { remote: result.remote },
    }))
  }

  /**
   * 获取（spec §1.6 [清单 25/54]；权限 B）：remote 解析链（显式入参 → 上游 remote
   * （gone 也读）→ origin → 唯一 → git/no-remote / git/choose-remote）→
   * `git fetch --prune <remote>`；pruned = stderr/stdout 有 `[deleted]` prune 行。
   * @throws git/no-remote、git/choose-remote、git/auth-failed、
   *   git/session-workspace-unresolved、git/no-repository、git/timeout、git/git-error。
   */
  @Remote
  async fetch(gitRepoScope: GitRepoScope, options: FetchOptions, signal?: AbortSignal): Promise<FetchResult> {
    return this.withWrite(gitRepoScope, 'fetch', (scope) => this.remoteOps.fetch(scope, options, signal), (result, durationMs) => ({
      log: { durationMs, remote: result.remote, pruned: result.pruned },
      audit: { remote: result.remote, pruned: result.pruned },
    }))
  }

  /**
   * AI 生成提交信息（spec §1.7 [清单 16/17]；权限 B）：nothing-staged 前置 →
   * staged diff（DiffEngine 'staged' 路）→ prompt 裁剪四上限（20 文件/8 段/总
   * 12k 字符/单文件 2k）→ 路由解析（Config.llmProvider/llmModel → 最近
   * request/header 捕获 → git/llm-route-unresolved）→ session-title-llm 六步
   * 范式调用（llmMaxInputBytes 硬顶自检 + `using deadline(signal, llmTimeoutMs)`
   * + prepareCall + BlockAssembler，purpose 省略）→ validateCommitMessage 规则表
   * → conventional 标志（不阻断，[清单 17] client 提示）。不写仓库状态（幂等读）。
   * @throws git/nothing-staged、git/no-repository、git/session-workspace-unresolved、
   *   git/llm-route-unresolved、git/llm-failed {stage:'trim'|'call'|'parse'}、
   *   git/timeout、git/git-error。
   */
  @Remote
  async generateCommitMessage(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<GeneratedCommitMessage> {
    const startedAt = Date.now()
    try {
      const result = await this.messageGen.generate(gitRepoScope, signal)
      // 成功日志在引擎内已记（含 conventional/filesConsidered）；此处补服务面耗时。
      logRead(this.logger, 'generateCommitMessage', { durationMs: Date.now() - startedAt })
      return result
    } catch (cause) {
      logFailure(this.logger, 'generateCommitMessage', errorCodeOf(cause))
      throw cause
    }
  }

  /**
   * 提交分页（spec §1.8 log [清单 31]；权限 A）：`git log --topo-order -n <limit+1>
   * --skip <skip>`——over-fetch 判 hasMore（A 级 ZCode 语义）、limit 钳 [1, logMaxLimit]、
   * skip ≥ 0；unborn HEAD 返回空页不抛错（[清单 64]）。refs 装饰不进 log（refs()
   * 单独取，client 合并）。host 无缓存，幂等。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async log(gitRepoScope: GitRepoScope, options: LogOptions, signal?: AbortSignal): Promise<LogPage> {
    const startedAt = Date.now()
    const page = await this.graph.log(gitRepoScope, options, signal)
    logRead(this.logger, 'log', {
      count: page.commits.length,
      hasMore: page.hasMore,
      skipUsed: page.skipUsed,
      limitUsed: page.limitUsed,
      durationMs: Date.now() - startedAt,
    })
    return page
  }

  /**
   * refs 快照（spec §1.8 refs [清单 31]；权限 A）：单次 for-each-ref（三类前缀 +
   * upstream:track 一次取回）+ symbolic-ref/rev-parse 并行判 head 三态。
   * host 无缓存，幂等。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async refs(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<RefsSnapshot> {
    const startedAt = Date.now()
    const snapshot = await this.graph.refs(gitRepoScope, signal)
    logRead(this.logger, 'refs', {
      refCount: snapshot.refs.length,
      head: snapshot.head.kind,
      durationMs: Date.now() - startedAt,
    })
    return snapshot
  }

  /**
   * 提交详情（workflow 任务口径 getCommitDetail；spec §1.8 show [清单 32/33]，权限 A）：
   * 元数据（log -1）+ 文件清单/单文件 patch（DiffEngine.commitDiff——merge 按第一父、
   * 根提交 --root、预算语义同 §1.2）+ 指向该提交的 refs 过滤。host 无缓存，幂等。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（修订无效/记录契约破坏；单文件 patch 失败降级 patch:null 不炸整体）。
   */
  @Remote
  async getCommitDetail(gitRepoScope: GitRepoScope, options: ShowOptions, signal?: AbortSignal): Promise<CommitDetail> {
    const startedAt = Date.now()
    const detail = await this.graph.getCommitDetail(gitRepoScope, options, signal)
    logRead(this.logger, 'getCommitDetail', {
      oid: detail.commit.oid.slice(0, 12),
      pathCount: detail.files.length,
      refCount: detail.refs.length,
      totalTruncated: detail.totalTruncated,
      durationMs: Date.now() - startedAt,
    })
    return detail
  }

  /**
   * 写后失效统一入口：status 缓存作废 + R3 帧。host 对 log/refs/show **无缓存**
   * （spec §1.9 三行无失效列；F7 提交图数据层模块核实无 host 侧缓存需并入）——
   * client 侧的 log/refs/show 缓存失效由其状态订阅承担（branch.oid 变化 → reload，
   * 见 client git-graph-store）。
   * 0.5.0 提交序列 3（计划 §3.4「写后按键失效」）：status 缓存按 scope.workspaceRoot
   * 失效——本仓写不动别的仓库缓存条目（§3.3 最终态 afterWrite(scope) =
   * invalidate(scope) + notifyMutation(scope)）。
   * 0.5.0 提交序列 4（计划 §3.5）：mutation 分片广播——所有活跃分片各自动重算
   * （R2 去重兜住无变化分片）；scope 参数占位（0.5.x 按 repoRoot 收窄）。
   */
  private afterWrite(scope: GitRepoScope): void {
    this.statusEngine.invalidate(scope)
    this.statusWatcher.notifyMutation(scope)
  }

  // ── 写操作审计双出口挂钩（v2 批次四 [清单 66]，§6.5） ──

  /**
   * 审计**成功出口**入环（ok:true + code=null + op 参数摘要白名单字段——调用点逐 op
   * 传固定标量，不落 message 正文/文件内容/密钥，§6.10）。0.5.0 提交序列 6（计划
   * §3.8/D7）：第六参 = 写归属会话 id（条目级字段，不进 summary 串）——wire 面全部
   * 经 withWrite 传 scope.sessionId；autoFetch 后台面传 null（无调用会话可指）。
   */
  private auditOk(op: string, startedAt: number, summary: Readonly<Record<string, unknown>>, sessionId: string | null): void {
    this.audit.record(op, true, null, Date.now() - startedAt, summary, sessionId)
  }

  /**
   * 审计**catch 出口**入环（ok:false + 域错误码 + 空摘要——logFailure 处同步挂钩；
   * 只挂 afterWrite 会漏全部失败审计，§6.5）。
   */
  private auditFail(op: string, startedAt: number, code: string, sessionId: string | null): void {
    this.audit.record(op, false, code, Date.now() - startedAt, {}, sessionId)
  }

  // ── 写方法遥测样板统一包装器（Phase 2 收敛：30 个 @Remote 写方法 + autoFetchOnce 共用） ──

  /**
   * 多工作区写守卫（0.4.1 Phase 0 fail-closed，计划 v3 §4 条目 3/D5；**0.5.0 随
   * writeGuard 键一并删除**——届时写作用域逐请求显式，无歧义可守）。规则：
   *   - writeGuard='off' ⇒ 不设防（启动已 warn）；
   *   - `workspaceOverride` 非空 ⇒ 放行（部署级钉死唯一写目标，无歧义可言）；
   *   - `activeWorkspaces()`（活跃会话的不同目录集合）`size <= 1` ⇒ 放行（单会话
   *     或全部会话同目录——「最近会话」回退与真实意图一致）；
   *   - 否则抛 `git/scope-required`（reason 'ambiguous-session-workspace'）。
   * D5 取舍：按**活跃**会话判歧义（session/disposed 逐出 + live 过滤），避免
   * 「开过两个仓库后永久禁写」的 v2 distinctObservedWorkspaces 缺陷。
   */
  private assertWriteAllowed(): void {
    if (this.writeGuard !== 'ambiguity') return
    if (this.workspace.overrideConfig !== '') return
    if (this.workspace.activeWorkspaces().size <= 1) return
    throw gitError('git/scope-required', 'multiple active session workspaces observed; writes are disabled until each request carries an explicit scope (writeGuard=ambiguity)', { reason: 'ambiguous-session-workspace' })
  }

  /**
   * 31 个写 op（30 个 @Remote 写方法 + {@link autoFetchOnce}）共用的
   * startedAt/try/logWrite/auditOk/afterWrite/return/catch/errorCodeOf/logFailure/
   * auditFail/throw 样板本体——auditOk/auditFail 的全部调用点唯一化到这里，逐 op
   * 差异用 fieldsOf 回调（字段白名单）与 options 位（notify/logRead/swallow）表达。
   *
   * 0.5.0 提交序列 5（计划 v3 §3.3「withWrite(scope, op, run, fieldsOf, options)
   * 30 个调用点补首参」）：scope 由 wire 面的请求首参 `gitRepoScope`（lookup 解析
   * 产物）显式传入，run 回调签名不变（仍回传同一 scope 进引擎）。本包装器**不再**
   * 自行解析工作区——0.4.1 起 fail-closed 的「无歧义可守」最终态；autoFetchOnce 是
   * 唯一的非 wire 调用点（后台 scope 由 {@link autoFetchOnce} 自行经 ScopeResolver
   * 解析）。
   *
   * 成功出口时序（31 op 钉死，tests/audit-snapshot.spec 全 op 快照）：引擎执行 →
   * fieldsOf 组装逐 op 白名单字段（**只在引擎成功后调用**——失败出口零字段组装）→
   * logWrite（info 级）→ auditOk（0.5.0 提交序列 6：第六参 = scope.sessionId，计划
   * §3.8）→（notify ≠ false 时）afterWrite（statusEngine.invalidate →
   * statusWatcher.notifyMutation）→ 返回引擎结果。失败出口时序（31 op 钉死）：
   * errorCodeOf → logFailure（warn 级附 code）→ auditFail（sessionId 同左）→ 原样抛出。
   *
   * 保真纪律：log/audit 两张字段表由调用点逐 op 内联字面量组装（§6.10 白名单组装
   * 纪律——本包装器不做任何拼接/改序；键序即消息/summary 串序）；logWrite/logFailure
   * 消息文本、审计摘要串、reject 的 cause 对象恒等（不包装）。特例用选项位表达：
   * createPr notify:false（无 afterWrite——外部可见写动作但不改本仓 status 世界，
   * [清单 46]）；autoFetchOnce logRead:true（成功日志走 debug 级 logRead）+
   * swallow:true（吞错 resolve(undefined)——后台任务永不向 UI 报错，§7.4 fetch 版）+
   * sessionId:null（audit 归属覆盖——autoFetch 的占位会话身份不落环，计划 §3.8；
   * 缺省 undefined = audit 条目取 scope.sessionId）。
   */
  private async withWrite<T>(
    gitRepoScope: GitRepoScope,
    op: string,
    run: (scope: GitRepoScope) => Promise<T>,
    fieldsOf: (result: T, durationMs: number) => WriteTelemetry,
    options: { notify?: boolean; logRead?: boolean; swallow: true; sessionId?: string | null },
  ): Promise<T | undefined>
  private async withWrite<T>(
    gitRepoScope: GitRepoScope,
    op: string,
    run: (scope: GitRepoScope) => Promise<T>,
    fieldsOf: (result: T, durationMs: number) => WriteTelemetry,
    options?: { notify?: boolean; logRead?: boolean; swallow?: boolean; sessionId?: string | null },
  ): Promise<T>
  private async withWrite<T>(
    gitRepoScope: GitRepoScope,
    op: string,
    run: (scope: GitRepoScope) => Promise<T>,
    fieldsOf: (result: T, durationMs: number) => WriteTelemetry,
    options: { notify?: boolean; logRead?: boolean; swallow?: boolean; sessionId?: string | null } = {},
  ): Promise<T | undefined> {
    const startedAt = Date.now()
    try {
      // 0.4.1 Phase 0（计划 §4 条目 3）：写守卫在 run() 之前——拒绝是零命令的（引擎
      // 一次 git 子进程都没起）。拒绝走同一失败出口（logFailure + auditFail 入环 +
      // 原样抛出），audit 环里 op 可辨、code=git/scope-required。**过渡守卫**：scope
      // 已逐请求显式后本守卫仍保留到 0.5.x 删除（计划 Phase 3——Config writeGuard 同批）。
      this.assertWriteAllowed()
      const result = await run(gitRepoScope)
      const telemetry = fieldsOf(result, Date.now() - startedAt)
      if (options.logRead === true) logRead(this.logger, op, telemetry.log)
      else logWrite(this.logger, op, telemetry.log)
      // 0.5.0 提交序列 6（计划 §3.8/D7）：audit 条目带 sessionId = scope.sessionId
      // （写归属会话——A9 可追溯「哪次写落到哪个会话」；条目级字段不进 summary 串）。
      // options.sessionId 覆盖位：undefined（缺省）= 取 scope.sessionId；显式 null =
      // 无会话后台面（autoFetch——占位身份不落环）。
      const auditSessionId = options.sessionId !== undefined ? options.sessionId : gitRepoScope.sessionId
      this.auditOk(op, startedAt, telemetry.audit, auditSessionId)
      if (options.notify !== false) this.afterWrite(gitRepoScope)
      return result
    } catch (cause) {
      const code = errorCodeOf(cause)
      logFailure(this.logger, op, code)
      this.auditFail(op, startedAt, code, options.sessionId !== undefined ? options.sessionId : gitRepoScope.sessionId)
      if (options.swallow === true) return undefined
      throw cause
    }
  }

  // ── v2 批次一：refs 管理面（[清单 23/30/57/62/68]；引擎半 = refs-admin.ts） ──

  /**
   * 新建分支（[清单 23]；权限 C）：`git branch -- <name> [<from>]`（checkout 时追加
   * `git switch -- <name>`——`switch -c` 位置参数无 `--` 保护，拆两命令）；重名 ⇒
   * git/branch-exists（预检）。oid 为回读值（不信入参）。
   * @throws git/bad-request 'invalid-options'、git/branch-exists、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async branchCreate(gitRepoScope: GitRepoScope, options: BranchCreateOptions, signal?: AbortSignal): Promise<BranchCreateResult> {
    return this.withWrite(gitRepoScope, 'branchCreate', (scope) => this.refsAdmin.branchCreate(scope, options, signal), (result, durationMs) => ({
      log: { name: result.name, checkedOut: result.checkedOut, durationMs },
      audit: { name: result.name, checkedOut: result.checkedOut },
    }))
  }

  /**
   * 切换分支（[清单 23]；权限 C）：脏区前置拒绝（fresh 扫描 ⇒ git/dirty-worktree，
   * 文案提示 stash——批次三前为纯文案）→ `git switch -- <name>`；to 为回读值。
   * @throws git/bad-request 'invalid-options'、git/dirty-worktree、git/branch-not-found、
   *   git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async branchSwitch(gitRepoScope: GitRepoScope, name: string, signal?: AbortSignal): Promise<BranchSwitchResult> {
    return this.withWrite(gitRepoScope, 'branchSwitch', (scope) => this.refsAdmin.branchSwitch(scope, name, signal), (result, durationMs) => ({
      log: { from: result.from ?? '(detached)', to: result.to, durationMs },
      audit: { from: result.from ?? '(detached)', to: result.to },
    }))
  }

  /**
   * 删除分支（[清单 23]；权限 C）：`git branch -d -- <name>`；未合并 ⇒
   * git/branch-not-merged；force（= `-D`）需 acknowledged（双闸 host 半，零命令守卫）。
   * wasMerged 为删除前的 `merge-base --is-ancestor` 回读。
   * @throws git/bad-request 'force-unacknowledged'、git/branch-not-found、
   *   git/branch-not-merged、git/no-repository、git/session-workspace-unresolved、
   *   git/timeout、git/git-error。
   */
  @Remote
  async branchDelete(gitRepoScope: GitRepoScope, options: BranchDeleteOptions, signal?: AbortSignal): Promise<BranchDeleteResult> {
    return this.withWrite(gitRepoScope, 'branchDelete', (scope) => this.refsAdmin.branchDelete(scope, options, signal), (result, durationMs) => ({
      log: { name: result.deleted, force: options.force === true, wasMerged: result.wasMerged, durationMs },
      audit: { name: result.deleted, force: options.force === true, wasMerged: result.wasMerged },
    }))
  }

  /**
   * 新建 tag（[清单 30]；权限 C）：message 非空 = annotated（`-a -m`）；重名 ⇒
   * git/tag-exists（非 force 预检）；force（= `-f` 覆盖）需 acknowledged。oid 为
   * peeled 提交回读值。
   * @throws git/bad-request 'force-unacknowledged'、git/tag-exists、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async tagCreate(gitRepoScope: GitRepoScope, options: TagCreateOptions, signal?: AbortSignal): Promise<TagCreateResult> {
    return this.withWrite(gitRepoScope, 'tagCreate', (scope) => this.refsAdmin.tagCreate(scope, options, signal), (result, durationMs) => ({
      log: { name: result.name, annotated: result.annotated, force: options.force === true, durationMs },
      audit: { name: result.name, annotated: result.annotated, force: options.force === true },
    }))
  }

  /**
   * 删除 tag（[清单 30]；权限 C）：`git tag -d -- <name>`；不存在 ⇒ git/tag-not-found。
   * @throws git/bad-request 'invalid-options'、git/tag-not-found、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async tagDelete(gitRepoScope: GitRepoScope, name: string, signal?: AbortSignal): Promise<TagDeleteResult> {
    return this.withWrite(gitRepoScope, 'tagDelete', (scope) => this.refsAdmin.tagDelete(scope, name, signal), (result, durationMs) => ({
      log: { name: result.deleted, durationMs },
      audit: { name: result.deleted },
    }))
  }

  /**
   * remote 列表（[清单 57]；权限 A，只读）：`git remote -v` 行解析（fetch/push 双 url，
   * pushUrl=null = 未显式配置——git 语义下 push 缺省使用 fetch url）。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（行解析契约破坏 / 命令失败兜底）。
   */
  @Remote
  async remoteList(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<RemoteListResult> {
    const startedAt = Date.now()
    const result = await this.refsAdmin.remoteList(gitRepoScope, signal)
    logRead(this.logger, 'remoteList', { count: result.remotes.length, durationMs: Date.now() - startedAt })
    return result
  }

  /**
   * worktree 列表（[清单 62]；权限 A，只读）：`git worktree list --porcelain` 块解析。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（块解析契约破坏 / 命令失败兜底）。
   */
  @Remote
  async worktreeList(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<WorktreeListResult> {
    const startedAt = Date.now()
    const result = await this.refsAdmin.worktreeList(gitRepoScope, signal)
    logRead(this.logger, 'worktreeList', { count: result.worktrees.length, durationMs: Date.now() - startedAt })
    return result
  }

  /**
   * 新建 worktree（[清单 68] per-ticket 写面；权限 C）：branch（检出现有）与
   * newBranch（`-b` 新建）互斥且至少其一（违反 ⇒ git/bad-request 'invalid-options'）；
   * path 已存在非空 / 分支已被另一 worktree 检出 ⇒ git/worktree-failed。branch/head
   * 为新 worktree 内回读值（失败降级 null 不炸整体）。
   * @throws git/bad-request 'invalid-options'、git/worktree-failed、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async worktreeAdd(gitRepoScope: GitRepoScope, options: WorktreeAddOptions, signal?: AbortSignal): Promise<WorktreeAddResult> {
    return this.withWrite(gitRepoScope, 'worktreeAdd', (scope) => this.refsAdmin.worktreeAdd(scope, options, signal), (result, durationMs) => ({
      log: { path: result.path, branch: result.branch ?? '(detached)', durationMs },
      audit: { path: result.path, branch: result.branch ?? '(detached)' },
    }))
  }

  /**
   * 移除 worktree（[清单 68]；权限 C）：`git worktree remove [--force] -- <path>`；
   * 脏 worktree 无 force ⇒ git/worktree-failed（git 自身拒绝，stderr 脱敏进 details）；
   * `--force` 仅随 acknowledged 透传（双闸 host 半，零命令守卫）；path 不存在 ⇒
   * git/worktree-failed。
   * @throws git/bad-request 'force-unacknowledged'、git/worktree-failed、
   *   git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async worktreeRemove(gitRepoScope: GitRepoScope, options: WorktreeRemoveOptions, signal?: AbortSignal): Promise<WorktreeRemoveResult> {
    return this.withWrite(gitRepoScope, 'worktreeRemove', (scope) => this.refsAdmin.worktreeRemove(scope, options, signal), (result, durationMs) => ({
      log: { path: result.removed, force: options.force === true, durationMs },
      audit: { path: result.removed, force: options.force === true },
    }))
  }

  // ── v2 批次二：历史面（[清单 34/35/36/37/60]；引擎半 = blame.ts / time-travel.ts / graph.ts） ──

  /**
   * blame 逐行（[清单 34]；权限 A，只读）：`git blame --porcelain [-L <s>,<e>]
   * [<ref>] -- <path>` 解析为 ranges（同 oid 连续行合并）+ commits。D3=B 分片纪律：
   * 单次 50_000 行硬顶（与 outputMaxBytes 互相校验）——全区超限 ⇒ git/blame-oversized
   * （details.lineCount 引导 client 转 -L 区间分片）；区间超限 ⇒ 同钳（end 截短 +
   * truncated=true）。ref 缺省 = 工作区（未提交行以全零 oid 如实过线）。
   * @throws git/bad-request 'invalid-options'、git/blame-oversized、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async blame(gitRepoScope: GitRepoScope, options: BlameOptions, signal?: AbortSignal): Promise<BlameResult> {
    const startedAt = Date.now()
    const result = await this.blameEngine.blame(gitRepoScope, options, signal)
    logRead(this.logger, 'blame', {
      path: options.path,
      ref: result.ref ?? '(worktree)',
      rangeCount: result.ranges.length,
      lineCount: result.lineCount,
      truncated: result.truncated,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  /**
   * 分支对比（[清单 36]；权限 A，只读）：revListCounts（rev-count.ts 提共享）
   * 双向计数 + `git log --topo-order` 两列 + merge-base；计数与列表长度互检。
   * ahead = compare 独有、behind = base 独有。
   * @throws git/bad-request 'invalid-options'、git/unknown-revision、
   *   git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async compareBranches(gitRepoScope: GitRepoScope, options: CompareOptions, signal?: AbortSignal): Promise<BranchCompareResult> {
    const startedAt = Date.now()
    const result = await this.graph.compareBranches(gitRepoScope, options, signal)
    logRead(this.logger, 'compareBranches', {
      base: result.base,
      compare: result.compare,
      aheadCount: result.aheadCount,
      behindCount: result.behindCount,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  /**
   * cherry-pick（[清单 37]；权限 C）：discard 三重守卫同款（acknowledged +
   * baseRevision 乐观并发 + fresh 扫描）+ 中间态探测（git/operation-in-progress）+
   * 修订预检（git/unknown-revision）→ `git cherry-pick <oid>`。冲突 ⇒
   * git/merge-conflict（仓库留中间态，错误面板给「放弃操作」调 abortOperation——
   * 完整解决 UI 是 v3 [13]）。
   * @throws git/bad-request、git/operation-in-progress、git/no-branch、
   *   git/unknown-revision、git/merge-conflict、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async cherryPick(gitRepoScope: GitRepoScope, options: CherryPickOptions, signal?: AbortSignal): Promise<TimeTravelResult> {
    return this.withWrite(gitRepoScope, 'cherryPick', (scope) => this.timeTravel.cherryPick(scope, options, signal), (result, durationMs) => ({
      log: {
        oid: options.oid.slice(0, 12),
        oldOid: result.oldOid.slice(0, 12),
        newOid: result.newOid?.slice(0, 12) ?? '(null)',
        durationMs,
      },
      audit: { oid: options.oid.slice(0, 12), newOid: result.newOid?.slice(0, 12) ?? '(null)' },
    }))
  }

  /**
   * revert（[清单 37]；权限 C）：守卫链同 cherryPick → `git revert --no-edit <oid>`
   * （--no-edit 防编辑器挂起）。空 revert ⇒ git/git-error（op 'revert'）；冲突 ⇒
   * git/merge-conflict（op 'revert'）。
   * @throws 同 cherryPick。
   */
  @Remote
  async revert(gitRepoScope: GitRepoScope, options: RevertOptions, signal?: AbortSignal): Promise<TimeTravelResult> {
    return this.withWrite(gitRepoScope, 'revert', (scope) => this.timeTravel.revert(scope, options, signal), (result, durationMs) => ({
      log: {
        oid: options.oid.slice(0, 12),
        oldOid: result.oldOid.slice(0, 12),
        newOid: result.newOid?.slice(0, 12) ?? '(null)',
        durationMs,
      },
      audit: { oid: options.oid.slice(0, 12), newOid: result.newOid?.slice(0, 12) ?? '(null)' },
    }))
  }

  /**
   * reset（[清单 37]；权限 C）：soft/mixed/hard 三档；target null = HEAD（unstage
   * 场景用 mixed）。守卫链同 cherryPick；脏区不拦（hard 的语义即清理，§4.10；UI 侧
   * hard 另走 danger 勾选闸）。
   * @throws git/bad-request、git/operation-in-progress、git/no-branch、
   *   git/unknown-revision、git/no-repository、git/session-workspace-unresolved、
   *   git/timeout、git/git-error。
   */
  @Remote
  async reset(gitRepoScope: GitRepoScope, options: ResetOptions, signal?: AbortSignal): Promise<TimeTravelResult> {
    return this.withWrite(gitRepoScope, 'reset', (scope) => this.timeTravel.reset(scope, options, signal), (result, durationMs) => ({
      log: {
        kind: options.kind,
        target: options.target ?? '(HEAD)',
        oldOid: result.oldOid.slice(0, 12),
        newOid: result.newOid?.slice(0, 12) ?? '(null)',
        durationMs,
      },
      audit: { kind: options.kind, target: options.target ?? '(HEAD)' },
    }))
  }

  /**
   * 放弃中间态操作（[清单 37]；权限 B，幂等安全；v3 批次一 §3.3 探测面扩展）：探测
   * CHERRY_PICK_HEAD / REVERT_HEAD / MERGE_HEAD / rebase-merge|apply 目录（共享
   * detectOperation）→ `git cherry-pick|revert|merge|rebase --abort`；无中间态 ⇒
   * 空成功（{ aborted: null }，零命令）。aborted 联合 += 'merge'|'rebase'（§3.2）。
   * 无 acknowledged 闸——abort 是治愈路径。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error。
   */
  @Remote
  async abortOperation(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<AbortOperationResult> {
    // abort 只在清掉中间态时改仓库状态——null 短路也走 afterWrite（幂等失效无害，
    // 包装器 notify 缺省 true 同口径）。
    return this.withWrite(gitRepoScope, 'abortOperation', (scope) => this.timeTravel.abortOperation(scope, signal), (result, durationMs) => ({
      log: { aborted: result.aborted ?? '(none)', durationMs },
      audit: { aborted: result.aborted ?? '(none)' },
    }))
  }

  // ── v3 批次一：冲突解决面（[清单 13]；docs/v3-implementation-plan.md §3.3；引擎半 = conflicts.ts） ──

  /**
   * 冲突清单（[清单 13]；权限 A，只读）：fresh porcelain v2 扫描（独立于 status 的
   * 1.5s TTL 缓存——§3.2 解决动作必须基于此刻的世界）unmerged 七码路径 + 中间态探测
   * （共享 detectOperation：伪引用/rebase 目录），组 ConflictEntry[]（code/kind/
   * oursExists/theirsExists 由七码查表推导——UI 禁用不可向）。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error。
   */
  @Remote
  async conflictList(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<ConflictListResult> {
    const startedAt = Date.now()
    const result = await this.conflicts.conflictList(gitRepoScope, signal)
    logRead(this.logger, 'conflictList', {
      count: result.conflicts.length,
      operation: result.operation ?? '(none)',
      abortable: result.abortable,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  /**
   * 逐文件两向解决（[清单 13]；权限 C）：守卫（全部 path ∈ fresh unmerged 集，违反 ⇒
   * git/bad-request 'path-not-conflicted' 零写命令）→ 逐条按 §3.4 七码×两向命令矩阵
   * 执行 checkout/rm + add（查表——引擎文件内矩阵函数，禁止调用点散布分支）。部分
   * 失败不回滚已成功项（§3.10 逐文件语义，结果如实）。写后失效 + 审计双出口。
   * @throws git/no-paths、git/bad-request（'path-not-conflicted' / 'invalid-options'）、
   *   git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async conflictResolve(gitRepoScope: GitRepoScope, options: ConflictResolveOptions, signal?: AbortSignal): Promise<ConflictResolveResult> {
    return this.withWrite(gitRepoScope, 'conflictResolve', (scope) => this.conflicts.conflictResolve(scope, options, signal), (result, durationMs) => ({
      log: { resolvedCount: result.resolved.length, durationMs },
      audit: { resolvedCount: result.resolved.length },
    }))
  }

  /**
   * 手动编辑后标记已解决（[清单 13]；权限 B）：守卫同 conflictResolve → 逐路径
   * `git add -- <path>`（删除侧用户已删文件 ⇒ `git rm -- <path>`——工作区实况判定）。
   * 写后失效 + 审计双出口。
   * @throws git/no-paths、git/bad-request 'path-not-conflicted'、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async conflictMarkResolved(gitRepoScope: GitRepoScope, options: ConflictMarkOptions, signal?: AbortSignal): Promise<ConflictMarkResult> {
    return this.withWrite(gitRepoScope, 'conflictMarkResolved', (scope) => this.conflicts.conflictMarkResolved(scope, options, signal), (result, durationMs) => ({
      log: { resolvedCount: result.resolved.length, durationMs },
      audit: { resolvedCount: result.resolved.length },
    }))
  }

  /**
   * 继续中间态操作（[清单 13]；权限 C）：守卫（仍有 unmerged 路径 ⇒ git/bad-request
   * 'conflicts-remaining' 零命令；无中间态 ⇒ 'invalid-options'）→ `git cherry-pick|
   * revert|merge|rebase --continue`（执行 env 追加 GIT_EDITOR=true——防 sequencer
   * 打开编辑器挂起，GIT_TERMINAL_PROMPT=0 同纪律的编辑器版）。**冲突是返回值不是
   * 错误**：下一冲突 ⇒ {done:false, conflicted}（client 循环驱动刷新面板）；完成 ⇒
   * {done:true}。写后失效 + 审计双出口。
   * @throws git/bad-request（'conflicts-remaining' / 'invalid-options'）、
   *   git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async operationContinue(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<OperationContinueResult> {
    return this.withWrite(gitRepoScope, 'operationContinue', (scope) => this.conflicts.operationContinue(scope, signal), (result, durationMs) => ({
      log: { op: result.op, done: result.done, conflicted: result.conflicted.length, durationMs },
      audit: { op: result.op, done: result.done, conflicted: result.conflicted.length },
    }))
  }

  // ── v3 批次二：merge / rebase（[清单 28/29]；docs/v3-implementation-plan.md §4.3；引擎半 = merge-rebase.ts） ──

  /**
   * 分支合并（[清单 28]；权限 C）：守卫链（acknowledged C 级闸 + baseRevision 乐观并发
   * + rev-parse 预检 + 批次一共享 detectOperation + dirty-worktree 从严档——§4.3 ①→⑤）
   * → `git merge <branch> [--ff-only|--no-ff] [-m <msg>|--no-edit]`。ff 场景
   * newOid=目标 oid、fastForward=true；up-to-date 幂等成功（零提交，fastForward=false）；
   * 冲突 ⇒ git/merge-conflict（op 'merge'，conflicted 回读，仓库留中间态——错误面板给
   * 批次一冲突面板 + abortOperation）。写后失效 + 审计双出口。
   * @throws git/bad-request（'unacknowledged' / 'stale-base-revision' /
   *   'invalid-options'）、git/unknown-revision、git/operation-in-progress、
   *   git/dirty-worktree、git/no-branch、git/merge-conflict、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async branchMerge(gitRepoScope: GitRepoScope, options: BranchMergeOptions, signal?: AbortSignal): Promise<BranchMergeResult> {
    return this.withWrite(gitRepoScope, 'branchMerge', (scope) => this.mergeRebase.branchMerge(scope, options, signal), (result, durationMs) => ({
      log: {
        branch: options.branch,
        fastForward: options.fastForward,
        resultFastForward: result.fastForward,
        oldOid: result.oldOid.slice(0, 12),
        newOid: result.newOid?.slice(0, 12) ?? '(null)',
        durationMs,
      },
      audit: {
        branch: options.branch,
        fastForward: options.fastForward,
        merged: result.fastForward,
        newOid: result.newOid?.slice(0, 12) ?? '(null)',
      },
    }))
  }

  /**
   * 变基（[清单 29]；权限 C）：守卫链同 branchMerge → `git rebase [--onto <onto>]
   * <upstream>`（非 interactive；默认分支系 = 当前分支；执行 env GIT_EDITOR=true 防编辑器
   * 挂起）。done 恒 true——冲突 ⇒ git/merge-conflict（op 'rebase'），continue 由批次一
   * operationContinue 驱动（§4.2 注记）；up-to-date 幂等成功。写后失效 + 审计双出口。
   * @throws 同 branchMerge。
   */
  @Remote
  async rebase(gitRepoScope: GitRepoScope, options: RebaseOptions, signal?: AbortSignal): Promise<RebaseResult> {
    return this.withWrite(gitRepoScope, 'rebase', (scope) => this.mergeRebase.rebase(scope, options, signal), (result, durationMs) => ({
      log: {
        upstream: options.upstream,
        onto: options.onto ?? '(none)',
        oldOid: result.oldOid.slice(0, 12),
        newOid: result.newOid?.slice(0, 12) ?? '(null)',
        durationMs,
      },
      audit: { upstream: options.upstream, onto: options.onto ?? '(none)', newOid: result.newOid?.slice(0, 12) ?? '(null)' },
    }))
  }

  // ── v3 批次三：Agent 工具观测面（[清单 45]；docs/v3-implementation-plan.md §5.5；注册半 = agent-tools.ts） ──

  /**
   * Agent 工具状态（[清单 45]；权限 A，只读）：`{ mode, toolsFaceAvailable, registered }`
   * 观测/verify 断言锚（plan §5.5）。mode = Config.agentTools（fiber 构造期定值——
   * 非 volatile 改动经 fiber 重载生效）；toolsFaceAvailable = ctx.tools 可选切片是否
   * 已观察到（dsh-tools 未挂载的部署恒 false——降级口径 §5.10）；registered = 已注册
   * 工具名白名单子集（'off' 恒 []、readonly 8 个、readwrite 11 个——§5.4 表；逐工具
   * 注册被 tools face 校验拒绝时跳过该名）。只读不入审计环。
   */
  @Remote
  async agentToolsStatus(): Promise<AgentToolsStatusResult> {
    const state = this.agentToolsState
    logRead(this.logger, 'agentToolsStatus', {
      mode: state.mode,
      toolsFaceAvailable: state.toolsFaceAvailable,
      registeredCount: state.registered.length,
    })
    return { mode: state.mode, toolsFaceAvailable: state.toolsFaceAvailable, registered: [...state.registered] }
  }

  // ── v3 批次四：检查点 · 归因 · 聚合（[清单 39/40/41]；docs/v3-implementation-plan.md §6.3；引擎半 = session-watch.ts / checkpoints.ts） ──

  /**
   * 检查点清单（[清单 39]；权限 A，只读）：session-watch 环内索引 → 逐条
   * workspaceChanges.summary 现读补 summary（服务缺失/记录缺失 ⇒ summary null——
   * Host 重启/Session 处置后如实呈现 unavailable，不伪造，plan §6.2）。newest-first；
   * limit 缺省全量（受环容量 Config checkpointMaxTurns 钳制）。只读不入审计环。
   * @throws git/bad-request 'invalid-options'（limit 非 safe 正整数）。
   */
  @Remote
  async checkpointList(limit?: number | null): Promise<CheckpointListResult> {
    const startedAt = Date.now()
    const result = await this.checkpoints.checkpointList(limit)
    logRead(this.logger, 'checkpointList', {
      count: result.entries.length,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  /**
   * 检查点逐文件 diff（[清单 41] 点击看 diff 的数据面；权限 A，只读）：seq 校验
   * （不在环/跨会话歧义/workspaceChanges 缺/summary 缺 ⇒ git/checkpoint-unavailable
   * ——操作侧显式拒绝防误恢复，plan §6.2/§6.5）→ index 越界 ⇒ git/bad-request →
   * face.diff 投影过线（与 workspace-changes WorkspaceFileDiff 同形，纯 JSON 安全）。
   * @throws git/checkpoint-unavailable、git/bad-request 'invalid-options'、
   *   git/git-error（宿主快照读失败收编）、git/no-repository。
   */
  @Remote
  async checkpointDiff(options: CheckpointDiffOptions, signal?: AbortSignal): Promise<CheckpointFileDiff> {
    const startedAt = Date.now()
    const result = await this.checkpoints.checkpointDiff(options, signal)
    logRead(this.logger, 'checkpointDiff', {
      seq: options.seq,
      index: options.index,
      kind: result.kind,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  /**
   * 检查点恢复（[清单 39]；权限 C，danger 闸 + DB=A 拍板）：acknowledged 闸 →
   * seq 校验（同 checkpointDiff 硬失败）→ paths 校验（非该 turn 记录成员 ⇒
   * bad-request 零命令；空数组 ⇒ git/no-paths）→ baseRevision 乐观并发 → 逐文件
   * diff 现读 → hunk 序列化 → `git apply -R --whitespace=nowarn --unidiff-zero`
   * （worktree 应用非 --cached；逐文件单独调用 = 部分成功语义——apply 失败项进
   * failed 列表，已成功项不回滚，stderr 脱敏进 reason）。写后失效 + 审计双出口。
   * @throws git/bad-request（'unacknowledged' / 'stale-base-revision' / 'invalid-options'）、
   *   git/no-paths、git/checkpoint-unavailable、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async checkpointRestore(gitRepoScope: GitRepoScope, options: CheckpointRestoreOptions, signal?: AbortSignal): Promise<CheckpointRestoreResult> {
    return this.withWrite(gitRepoScope, 'checkpointRestore', (scope) => this.checkpoints.checkpointRestore(scope, options, signal), (result, durationMs) => ({
      log: { seq: options.seq, applied: result.applied.length, failed: result.failed.length, durationMs },
      audit: { seq: options.seq, applied: result.applied.length, failed: result.failed.length },
    }))
  }

  /**
   * 变更归因（[清单 40]；权限 A，只读）：当前 status 全路径 × turn→files 现读映射
   * 四态求交——agent（回合记录命中且文件仍处于回合窗口内，mtime 近似判定）/ mixed
   * （命中但回合结束后又被改动）/ user（快照有但零命中，以有记录覆盖为前提）/
   * unknown（无记录覆盖——重启前历史，DE=A 如实降级）。只读不入审计环。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（status 扫描失败兜底）。
   */
  @Remote
  async attributionGet(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<AttributionResult> {
    const startedAt = Date.now()
    const result = await this.checkpoints.attributionGet(gitRepoScope, signal)
    logRead(this.logger, 'attributionGet', {
      count: result.entries.length,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  // ── v3 批次五：自动化观测面（[清单 42/43]；docs/v3-implementation-plan.md §7.3–§7.5；引擎半 = automation.ts） ──

  /**
   * 自动化状态（[清单 42/43]；权限 A，只读）：`{ autoCommitMode, autoBranchMode,
   * lastActions }` 观测/verify 断言锚 + client 可选状态行数据面（plan §7.3/§7.5）。
   * mode = Config.autoCommitMode/autoBranchMode（fiber 构造期定值——非 volatile 改动
   * 经 fiber 重载生效）；lastActions = 自动化最近动作环（≤20 条 newest-first，
   * automation.ts record 面——detail 白名单摘要，不落 message 正文/文件内容/stderr
   * 原文）。自动化失败不抛 RemoteError（§7.4 零新码——无 UI 报错通道），本面 +
   * auditLog 是失败的两条可查路。只读不入审计环。
   */
  @Remote
  async automationStatus(): Promise<AutomationStatusResult> {
    const result = this.automation.status()
    logRead(this.logger, 'automationStatus', {
      autoCommitMode: result.autoCommitMode,
      autoBranchMode: result.autoBranchMode,
      lastActionCount: result.lastActions.length,
    })
    return result
  }

  // ── v2 批次三：提交链路与护栏（[清单 10/14/21/22/56]；引擎半 = staging-patch.ts / stash.ts / guard-scan.ts / diagnostics.ts） ──

  /**
   * hunk/行级暂存（[清单 10]；权限 B）：client 组装选中 patch（hunk 头勾选/行级勾选）
   * → `git apply --cached --recount --whitespace=nowarn`（patch 文本走 stdin）；
   * direction='unstage' 追加 `-R` 反向应用（D7=B 两态——staged diff 区同构勾选）。
   * 二进制/模式变更 hunk 前置拒绝（零命令）；patch 与 index 不符 ⇒
   * git/stage-patch-failed（details.stderr 脱敏，提示回落文件级 stage）。
   * @throws git/bad-request 'invalid-options'、git/stage-patch-failed、
   *   git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async stagePatch(gitRepoScope: GitRepoScope, options: StagePatchOptions, signal?: AbortSignal): Promise<StagePatchResult> {
    return this.withWrite(gitRepoScope, 'stagePatch', (scope) => this.stagingPatch.stagePatch(scope, options, signal), (result, durationMs) => ({
      log: { path: options.path, direction: options.direction ?? 'stage', staged: result.staged, durationMs },
      audit: { path: options.path, direction: options.direction ?? 'stage', staged: result.staged },
    }))
  }

  /**
   * stash 暂存（[清单 14]；权限 B）：无可 stash 改动 ⇒ git/no-paths（op 'stash'）；
   * `git stash push [-u] [-m msg]`（D4=B：includeUntracked wire 显式 boolean，client
   * 缺省传 true = `-u`）；baseRevision 乐观基线可选传入（非 null 且 ≠ 最新 HEAD ⇒
   * bad-request 'stale-base-revision'，零命令）。写后失效：worktree/index 被重置。
   * @throws git/bad-request 'stale-base-revision'、git/no-paths、git/no-repository、
   *   git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async stashPush(gitRepoScope: GitRepoScope, options: StashPushOptions, signal?: AbortSignal): Promise<StashOpResult> {
    return this.withWrite(gitRepoScope, 'stashPush', (scope) => this.stash.stashPush(scope, options, signal), (_result, durationMs) => ({
      log: {
        includeUntracked: options.includeUntracked === true,
        hasMessage: typeof options.message === 'string' && options.message !== '',
        durationMs,
      },
      audit: {
        includeUntracked: options.includeUntracked === true,
        hasMessage: typeof options.message === 'string' && options.message !== '',
      },
    }))
  }

  /**
   * stash 列表（[清单 14]；权限 A，只读）：`git stash list --format` 自定义解析
   * （index = stash@{N} 引用序号；空 stash ⇒ 空数组不抛错）。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（行解析契约破坏 / 命令失败兜底）。
   */
  @Remote
  async stashList(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<StashListResult> {
    const startedAt = Date.now()
    const result = await this.stash.stashList(gitRepoScope, signal)
    logRead(this.logger, 'stashList', { count: result.stashes.length, durationMs: Date.now() - startedAt })
    return result
  }

  /**
   * stash 弹出（[清单 14]；权限 B）：index 越界/空 stash ⇒ git/stash-not-found；
   * 应用冲突 ⇒ git/merge-conflict（op 'stash-pop'——git 语义冲突时 stash 不丢，UI
   * 明示「应用失败但 stash 保留」）。
   * @throws git/bad-request 'invalid-options'、git/stash-not-found、git/merge-conflict
   *   （op 'stash-pop'）、git/no-repository、git/session-workspace-unresolved、
   *   git/timeout、git/git-error。
   */
  @Remote
  async stashPop(gitRepoScope: GitRepoScope, options: StashPopOptions, signal?: AbortSignal): Promise<StashOpResult> {
    return this.withWrite(gitRepoScope, 'stashPop', (scope) => this.stash.stashPop(scope, options, signal), (result, durationMs) => ({
      log: { index: result.index, durationMs },
      audit: { index: result.index },
    }))
  }

  /**
   * stash 删除（[清单 14]；权限 C，danger 闸）：acknowledged（零命令守卫）+ index
   * 校验（越界 ⇒ git/stash-not-found）→ `git stash drop stash@{N}`（删除不可恢复）。
   * @throws git/bad-request（'unacknowledged' / 'invalid-options'）、git/stash-not-found、
   *   git/no-repository、git/session-workspace-unresolved、git/timeout、git/git-error。
   */
  @Remote
  async stashDrop(gitRepoScope: GitRepoScope, options: StashDropOptions, signal?: AbortSignal): Promise<StashOpResult> {
    return this.withWrite(gitRepoScope, 'stashDrop', (scope) => this.stash.stashDrop(scope, options, signal), (result, durationMs) => ({
      log: { index: result.index, durationMs },
      audit: { index: result.index },
    }))
  }

  /**
   * 提交护栏预检（[清单 21/22]；权限 A，只读）：扫 staged 内容——密钥模式
   * （token 格式/PEM 头/.env 键值，模式表自研零新依赖 + Config.guardSecretPatterns
   * 叠加）+ 大文件阈值（guardLargeFileBytes 默认 1 MiB）+ 构建产物目录
   * （guardBuildPatterns）+ CRLF 混用抽样；violations 分类返回（secret 命中的
   * redactedMatch 已脱敏——不落明文密钥）。blocked = violations 非空；D5=A 豁免
   * 语义 = violations 无 secret 类时可 danger 勾选豁免（client 面）。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（清单/cat-file 失败兜底）。
   */
  @Remote
  async scanStaged(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<CommitScanResult> {
    const startedAt = Date.now()
    const result = await this.guardScan.scanStaged(gitRepoScope, signal)
    logRead(this.logger, 'scanStaged', {
      blocked: result.blocked,
      violationCount: result.violations.length,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  /**
   * 仓库行尾/编码诊断（[清单 56]；权限 A，只读）：`git config --get
   * core.autocrlf/core.eol` + 顶层文本文件 CRLF 抽样（含 CRLF 文件计数 + 混用清单，
   * 清单封顶）。中文路径由 node fs 原样承载（v1 `-z` 纪律不受影响）。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（config 失败兜底）。
   */
  @Remote
  async repoDiagnostics(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<RepoDiagnostics> {
    const startedAt = Date.now()
    const result = await this.diagnostics.repoDiagnostics(gitRepoScope, signal)
    logRead(this.logger, 'repoDiagnostics', {
      autocrlf: result.autocrlf ?? '(unset)',
      crlfCount: result.worktreeCrlfCount,
      mixedCount: result.mixedEolFiles.length,
      durationMs: Date.now() - startedAt,
    })
    return result
  }

  // ── v2 批次四：体验集成与收尾（[清单 8/46/61/66/69]；引擎半 = admin-repo.ts / submodule.ts / audit.ts / pr.ts / message-gen.ts） ──

  /**
   * 非仓库目录初始化（[清单 8]；权限 C）：前置 `git rev-parse` 复核**非仓库态**
   * （已是仓库/位于仓库之内 ⇒ git/init-failed reason='already-a-repository'，零命令）
   * → `git init`（无 -b 旗标——初始分支尊重 init.defaultBranch/用户配置；非空目录
   * 合法——[8] 的真实用例即已打开的项目目录）→ 回读 repoRoot/branch。init 后触发
   * StatusEngine 缓存失效 + afterWrite 通知（not-repository 稳定态进 TTL 缓存，
   * init 后必须 invalidate 才能就地重探——R1 首帧就绪；workspace 从 unresolved →
   * resolved 的重解析由 WorkspaceResolver 逐次 realpath 语义天然承担）。
   * @throws git/init-failed、git/session-workspace-unresolved、git/no-repository
   *   （init 后 rev-parse 反常失败 = 契约破坏）、git/timeout、git/git-error。
   */
  @Remote
  async initRepository(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<InitResult> {
    return this.withWrite(gitRepoScope, 'initRepository', (scope) => this.adminRepo.initRepository(scope, signal), (result, durationMs) => ({
      log: { branch: result.branch, durationMs },
      audit: { repoRoot: result.repoRoot, branch: result.branch },
    }))
  }

  /**
   * submodule 状态列表（[清单 61]；权限 A，只读）：`git submodule status`（默认形态
   * + --cached 双读归并）前缀解析——空格=clean、`-`=未初始化（oid null）、`+`=检出
   * 与 index 记录漂移（mismatch）、`U`=冲突（映射 dirty）；**只列不递归**（不带
   * --recursive，对齐 [61] 原文与 v1 不展开口径）；无 submodule ⇒ 空数组不抛错。
   * @throws git/no-repository、git/session-workspace-unresolved、git/timeout、
   *   git/git-error（行解析契约破坏 / 命令失败兜底）。
   */
  @Remote
  async submoduleStatus(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<SubmoduleStatusResult> {
    const startedAt = Date.now()
    const result = await this.submodule.submoduleStatus(gitRepoScope, signal)
    logRead(this.logger, 'submoduleStatus', { count: result.submodules.length, durationMs: Date.now() - startedAt })
    return result
  }

  /**
   * 写操作审计查询（[清单 66]；权限 A，只读）：环缓冲查询（auditMaxEntries Config
   * 默认 500；limit 钳 [1, maxEntries] 缺省 100、since ISO 下界过滤）——newest-first。
   * 本方法自身是只读，不入环（audit.ts 只记录写方法双出口）。
   * @throws git/bad-request 'invalid-options'（since 非 ISO）。
   */
  @Remote
  async auditLog(options: AuditLogOptions): Promise<AuditLogResult> {
    const startedAt = Date.now()
    const result = this.audit.query(options ?? {})
    logRead(this.logger, 'auditLog', { count: result.entries.length, durationMs: Date.now() - startedAt })
    return result
  }

  /**
   * AI 生成 PR 描述（[清单 46]；权限 B）：输入 = staged+未提交 diff（双 scope 归并
   * 去重）+ 最近提交（10 条）+ [清单 70] 合并策略约定段（只读检测：PR 模板 /
   * CONTRIBUTING / `git config` merge·pull 相关项；缺失即省略——零方法零码）。
   * LLM 调用复用 message-gen 六步管线（共用 dispatch，purpose 省略口径不变——
   * dsh GenerateOptions.purpose 是封闭联合，插件不能发明新 purpose）。clean born
   * 仓库（提交完待建 PR 的常态）合法；unborn 且无 diff ⇒ git/nothing-staged。
   * @throws git/nothing-staged、git/no-repository、git/session-workspace-unresolved、
   *   git/llm-route-unresolved、git/llm-failed {stage:'trim'|'call'|'parse'}、
   *   git/timeout、git/git-error。
   */
  @Remote
  async generatePrDescription(gitRepoScope: GitRepoScope, signal?: AbortSignal): Promise<PrDescription> {
    const startedAt = Date.now()
    try {
      const result = await this.messageGen.generatePrDescription(gitRepoScope, signal)
      logRead(this.logger, 'generatePrDescription', { durationMs: Date.now() - startedAt })
      return result
    } catch (cause) {
      logFailure(this.logger, 'generatePrDescription', errorCodeOf(cause))
      throw cause
    }
  }

  /**
   * 创建 PR（[清单 46]；权限 C，D1=A 载体已拍板 = gh CLI）：acknowledged danger 闸
   * （零命令）→ title 非空/分支参数形状守卫（零命令——首字符 '-' 拒绝，防旗标注入）
   * → `gh auth status` 预检（gh 缺失/未登录 ⇒ git/pr-tool-missing——ghCommand Config
   * 经 resolveExecutable 解析，gitCommand 先例）→ `gh pr create --title … --body-file -
   * （stdin）[--base][--head][--draft]`；API 失败 ⇒ git/pr-create-failed（stderr 脱敏）；
   * 超时 networkTimeoutMs ⇒ git/timeout。成功解析 PR URL/编号。创建 PR 是外部可见
   * 写动作——入审计环（双出口）。
   * @throws git/bad-request（'unacknowledged' / 'invalid-options'）、git/pr-tool-missing、
   *   git/pr-create-failed、git/session-workspace-unresolved、git/timeout。
   */
  @Remote
  async createPr(gitRepoScope: GitRepoScope, options: PrCreateOptions, signal?: AbortSignal): Promise<PrResult> {
    // 特例 [清单 46]：notify:false——成功出口无 afterWrite（创建 PR 是外部可见写动作
    // 但不改本仓 status 世界——零 invalidate/notify-mutation，[清单 46] 双出口仍入环）。
    return this.withWrite(gitRepoScope, 'createPr', (scope) => this.pr.createPr(scope, options, signal), (result, durationMs) => ({
      log: { draft: options.draft === true, number: result.number, durationMs },
      audit: { base: options.base ?? '(default)', head: options.head ?? '(current)', draft: options.draft === true, titleChars: options.title.length },
    }), { notify: false })
  }

  /**
   * 查询分支关联 PR（[69]；权限 A，只读）：head 推断 = 该分支 upstream 缺省映射
   * （`rev-parse --abbrev-ref <branch>@{upstream}` 剥远端前缀，无 upstream 回落本名）
   * → `gh pr view <branch> --json url,state`；gh 缺失 ⇒ git/pr-tool-missing；查询
   * 失败/无关联 ⇒ **返回 null**（[69] UI 静默降级——不占位不报错）。只读不入审计环。
   * @throws git/bad-request 'invalid-options'（branch 形状）、git/pr-tool-missing、
   *   git/session-workspace-unresolved、git/timeout。
   */
  @Remote
  async prForBranch(gitRepoScope: GitRepoScope, branch: string, signal?: AbortSignal): Promise<PrLinkResult | null> {
    const startedAt = Date.now()
    try {
      const result = await this.pr.prForBranch(gitRepoScope, branch, signal)
      logRead(this.logger, 'prForBranch', { found: result !== null, durationMs: Date.now() - startedAt })
      return result
    } catch (cause) {
      logFailure(this.logger, 'prForBranch', errorCodeOf(cause))
      throw cause
    }
  }

  /**
   * 定时 fetch 的单次执行面（[清单 58] interval 回调复用；测试可直接 await）：
   * 后台 fetch（remote=null 走 upstream 三态缺省解析链，remote-ops 复用）；失败仅
   * logger.warn 不投 UI 错误（后台任务不得弹窗打扰——GCM 弹窗面 README §5 既有注记）；
   * 成功走 afterWrite 语义刷新 behind（R3 帧，R2 去重下净零变化不推帧）。并发防抖：
   * 上一轮未完成则跳过本轮。**本函数绝不 reject**（c4 及以前由 withWrite 的 swallow
   * 面兜底、c5 起后台 scope 解析的失败出口也走同款 logFailure + auditFail 后吞掉
   * ——定时器回调 `void this.autoFetchOnce()` 不允许产生 unhandledRejection：
   * dsh CLI 的 fail-loud 守卫（packages/boot/app-boot 的 proc.on('unhandledRejection')
   * → report + exit(1)）会把未处理拒绝升格为整个 `dsh web` 进程致命退出）。
   */
  async autoFetchOnce(): Promise<void> {
    if (this.autoFetchInFlight) return
    // 0.4.1 fail-closed（计划 v3 §4 条目 6/R7）：autoFetch 是后台写（remote-tracking
    // 引用面），`workspaceOverride` 为空时无唯一落点——多工作区下可能 fetch 到别家
    // 仓库。override 钉死时目标唯一，保留。debug 一次（后台任务不发声于 info/warn
    // ——spec §1.0.6）；0.5.0 仍走 override-only（R7），按活跃会话的重新设计归 Phase 3。
    if (this.workspace.overrideConfig === '') {
      this.logger.debug('git autoFetch skipped (no workspaceOverride; autoFetch paused for multi-workspace safety until per-session redesign lands)')
      return
    }
    // startedAt 前置到 scope 解析之前：解析失败的 auditFail 入环沿用与 withWrite
    // 失败出口同一的耗时起点（0.4.1 该耗时含解析——逐字保真）。
    const startedAt = Date.now()
    this.autoFetchInFlight = true
    try {
      // 后台 scope（非 wire 请求——无调用会话可指）：override 门已过，ScopeResolver
      // 规则 1 对任何 sessionId 都解析到 override 目录（AUTO_FETCH_SCOPE_SESSION_ID
      // 仅 wire 身份占位）。**解析失败必须就地接住**：本调用在 withWrite 之前，
      // 到不了其 swallow 面（0.4.1 的解析在 withWrite 内部——c5 提前后的回归缝隙，
      // 评审修复）；override 目录运行期失效（realpath 失败）⇒ git/session-workspace-
      // unresolved 从这里抛出。失败出口 = withWrite 的 swallow 分支同款时序
      // （errorCodeOf → logFailure warn 级附 code → auditFail 入环 → 吞掉），
      // 永不向上抛、不进错误帧/错误面板（§7.4 的 fetch 版）。
      let scope: GitRepoScope
      try {
        scope = await this.scopes.resolveForWire(AUTO_FETCH_SCOPE_SESSION_ID)
      } catch (cause) {
        const code = errorCodeOf(cause)
        logFailure(this.logger, 'autoFetch', code)
        // 0.5.0 提交序列 6（计划 §3.8）：autoFetch 条目 sessionId 恒 null——解析失败
        // 出口同样不落占位身份（AUTO_FETCH_SCOPE_SESSION_ID 仅 wire 身份）。
        this.auditFail('autoFetch', startedAt, code, null)
        return
      }
      // 后台 fetch 也是写操作（remote-tracking 引用面变更）——双出口同入审计环；op 名
      // 'autoFetch' 与显式 fetch 在环内可辨。logRead:true = 成功日志走 debug 级
      // （读操作纪律，无 logWrite info 行）；swallow:true = 后台任务失败面仅 warn
      // （code 附带），绝不向上抛、不进错误帧/错误面板（§7.4 的 fetch 版）。
      // audit sessionId（计划 §3.8）：AUTO_FETCH_SCOPE_SESSION_ID 是 wire 身份占位，
      // **不落环**——sessionId:null 覆盖位（withWrite 的 audit 出口缺省取
      // scope.sessionId，autoFetch 显式置 null——无调用会话可指，A9 追溯面不收占位串）。
      await this.withWrite(scope, 'autoFetch', (s) => this.remoteOps.fetch(s, { remote: null }), (result) => ({
        log: { remote: result.remote, pruned: result.pruned },
        audit: { remote: result.remote, pruned: result.pruned },
      }), { logRead: true, swallow: true, sessionId: null })
    } finally {
      this.autoFetchInFlight = false
    }
  }

  private autoFetchInFlight = false
  /** 定时 fetch 的 interval 句柄（真宿主由 ctx.effect 清理；{@link stopAutoFetchTimer} 测试停表用）。 */
  private autoFetchTimer: NodeJS.Timeout | null = null

  /** 供测试停表的入口（真宿主的清理由 ctx.effect 返回的 dispose 承担；不影响 wire 面）。 */
  stopAutoFetchTimer(): void {
    if (this.autoFetchTimer !== null) {
      clearInterval(this.autoFetchTimer)
      this.autoFetchTimer = null
    }
  }

  /**
   * 状态流（spec §2 host 推送契约的 v1 落地面；M9 任务口径 R1–R6）：事件转发
   * allowlist 无 `git/*`（spec §2.1），「推送」以 typert stream 流帧承载——client
   * 打开一条逻辑流，host 推 `GitStatusFrame`（R1 initial / R2 变化才推 / R3 mutation
   * （写模块经 {@link afterWrite} 接线）/ R4 poll 兜底 / R5 manual 上行）；
   * fs watch 不可用即 R6 降级纯轮询（仅 warn 一次）。错误以帧通告不断流
   * （`GitFrameError` 投影）；载波终止（client dispose/断连）即订阅清理，
   * 引用计数归零关全部 watch 与定时器。
   *
   * 上行命令（R5）：client 经流的 uplink 通道发 `{type:'refresh'}`（GitFollowCommand）→
   * 重算并**无条件**推一帧 reason='manual'；未知 type 忽略（前向兼容）。
   * strict 描述符注册后 uplink 项由生成 codec 校验；SRC 反射兜底时经 JSON 安全检查后
   * 以 unknown 到达，由 {@link isGitFollowCommand} 判别。
   *
   * 直接调用（测试/进程内）没有 `this.ctx.invocation`——只有帧流，无上行命令。
   *
   * 形状注记：stream 方法的返回类型**直接**写 `RemoteStream<Out, In>`（不可 Promise
   * 包装——生成器 analyzer 只解 Iterable/AsyncIterable/RemoteStream 三种直接返回，
   * dsh 树 workspace-files `changes` 同形；本机 build 实测 Promise 包装会报
   * 「stream Remote methods must return Iterable/AsyncIterable/RemoteStream」）。
   */
  @Remote({ mode: 'stream' })
  followStatus(gitRepoScope: GitRepoScope, signal?: AbortSignal): RemoteStream<GitStatusFrame, GitFollowCommand> {
    // 0.5.0 提交序列 5（计划 §3.3/§6 接口草案）：流挂请求会话的分片（分片键 =
    // gitRepoScope.sessionId——lookup provider 经 resolveForWire 解析出的请求 scope；
    // stream 的 lookup 只在开流时解析一次，平台 gateway openStream 实读）。分片不钉死
    // scope：每帧经 resolveForWire 重解析（c4 已落地），会话目录迁移即时跟随（§3.5）。
    const stream = this.statusWatcher.follow(gitRepoScope, signal)
    this.pumpFollowCommands(gitRepoScope)
    return stream
  }

  /** R5 上行命令泵：读本流 uplink（单消费者），`refresh` → watcher.refresh(scope)——uplink 只刷本分片（计划 §3.5）。 */
  private pumpFollowCommands(scope: GitRepoScope): void {
    const invocation = (this.ctx as unknown as { invocation?: GitInvocationFace }).invocation
    if (invocation === undefined) return
    let upstream: AsyncIterable<unknown>
    try {
      upstream = invocation.uplink()
    } catch {
      // uplink 是单消费者面；已被占用/不可用时放弃（帧流不受影响）。
      return
    }
    void (async () => {
      for await (const item of upstream) {
        if (isGitFollowCommand(item)) this.statusWatcher.refresh(scope)
      }
    })().catch(() => {
      // 载波失败/半关闭：流终止由 invocation.signal 与帧流生成器结束承担，无需处理。
    })
  }

  /**
   * 宿主 llm 能力切片的结构化读取（`ctx.get('llm')`；readFsFace 同款先例）。
   * llm 缺席或形状不符 → undefined（generateCommitMessage 调用时落
   * git/llm-failed call），不阻断服务激活。
   */
  private static readLlmFace(ctx: Context): GitLlmFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('llm')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitLlmFace>
      if (typeof face.prepareCall !== 'function') return undefined
      return candidate as GitLlmFace
    } catch {
      return undefined
    }
  }

  /** 供测试与批次五自动化复用的会话事件观察入口（直喂 observe/断言环——不影响 wire 面）。 */
  sessionWatchOf(): SessionWatch {
    return this.sessionWatch
  }

  /** 供测试复用的自动化引擎入口（直喂 observe/断言 lastActions 环与判重记忆——不影响 wire 面）。 */
  automationOf(): AutomationEngine {
    return this.automation
  }

  /** 供测试与后续模块复用的 watcher 引擎入口（观测面/接线用，不影响 wire 面）。 */
  watcherOf(): StatusWatcher {
    return this.statusWatcher
  }

  /**
   * 宿主 fs 能力切片的结构化读取（`ctx.get('fs')`；同 constructor 里 subprocess 的
   * 先例）。fs 缺席或形状不符 → undefined（watcher 走 R6 纯轮询），不阻断服务激活。
   */
  private static readFsFace(ctx: Context): GitFsWatchFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('fs')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitFsWatchFace>
      if (typeof face.resolve !== 'function' || typeof face.watch !== 'function') return undefined
      return candidate as GitFsWatchFace
    } catch {
      return undefined
    }
  }

  /**
   * 宿主 tools 能力切片的结构化读取（`ctx.get('tools')`；readFsFace/readLlmFace 同款
   * 先例——**可选切片，绝不进 static inject**，plan §0.2-① 可达性口径）。tools 缺席
   * 或形状不符 → undefined（agent-tools.ts 注册面降级），不阻断服务激活。注意 cordis
   * ctx.get 只回已激活 fiber 的实现（lib/index.js reflect get strict 默认 true）——
   * 注册面的事件跟随补齐时序（agent-tools.ts 文件头）。
   */
  private static readAgentToolsFace(ctx: Context): GitToolsFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('tools')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitToolsFace>
      if (typeof face.register !== 'function') return undefined
      return candidate as GitToolsFace
    } catch {
      return undefined
    }
  }

  /**
   * 宿主 workspaceChanges 能力切片的结构化读取（`ctx.get('workspaceChanges')`；
   * readAgentToolsFace/readLlmFace 同款先例——**可选切片，绝不进 static inject**，
   * plan §0.2-② 可达性口径）。切片缺席或形状不符 → undefined（检查点索引照建、
   * summary null / 操作侧 git/checkpoint-unavailable 降级），不阻断服务激活。
   * 逐次现读（闭包经 CheckpointsEngine 消费）——workspaceChanges 服务 fiber 可能晚于
   * 本服务激活，ctx.get 每次重取天然跟随（ctx.tools 时序同款）。
   */
  private static readWorkspaceChangesFace(ctx: Context): GitWorkspaceChangesFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('workspaceChanges')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitWorkspaceChangesFace>
      if (typeof face.summary !== 'function' || typeof face.diff !== 'function') return undefined
      return candidate as GitWorkspaceChangesFace
    } catch {
      return undefined
    }
  }

  /**
   * ScopeResolver 四切片的结构化读取（0.5.0 提交序列 5，计划 §3.1 ScopeDeps；
   * readWorkspaceChangesFace/readAgentToolsFace 同款先例——**可选切片，绝不进
   * static inject**：切片缺席 = 解析规则逐级降级，不阻断服务激活）。切片在解析
   * 调用点逐次现读（fiber 时序跟随——闭包工厂每调重取，ctx.get strict 抛错吸收）。
   */
  private static readSessionsFace(ctx: Context): GitScopeSessionsFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('sessions')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitScopeSessionsFace>
      if (typeof face.get !== 'function') return undefined
      return candidate as GitScopeSessionsFace
    } catch {
      return undefined
    }
  }

  /** workingDirectory 切片读取（live 会话的权威目录源；缺席 ⇒ header.cwd 回退）。 */
  private static readWorkingDirectoryFace(ctx: Context): GitScopeWorkingDirectoryFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('workingDirectory')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitScopeWorkingDirectoryFace>
      if (typeof face.get !== 'function') return undefined
      return candidate as GitScopeWorkingDirectoryFace
    } catch {
      return undefined
    }
  }

  /** sessionPersistence 切片读取（归档会话的 header 来源；缺席 ⇒ 归档支降级）。 */
  private static readSessionPersistenceFace(ctx: Context): GitScopePersistenceFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('sessionPersistence')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitScopePersistenceFace>
      if (typeof face.stat !== 'function') return undefined
      return candidate as GitScopePersistenceFace
    } catch {
      return undefined
    }
  }

  /** sessionProjectionCache 切片读取（归档会话的 workingDirectory 投影来源）。 */
  private static readSessionProjectionCacheFace(ctx: Context): GitScopeProjectionCacheFace | undefined {
    try {
      const candidate: unknown = (ctx as unknown as { get(key: string): unknown }).get('sessionProjectionCache')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitScopeProjectionCacheFace>
      if (typeof face.cachedSnapshot !== 'function') return undefined
      return candidate as GitScopeProjectionCacheFace
    } catch {
      return undefined
    }
  }

  /**
   * 供测试与诊断复用的 wire 解析入口（不影响 wire 面）：{@link ScopeResolver.resolveForWire}
   * 直通——与 lookup provider resolve 同一失败语义（只抛 RemoteError：override 失效 =
   * git/session-workspace-unresolved；会话/目录不可用 = git/scope-unavailable）。
   * 0.5.0 提交序列 5 起 wire 方法一律吃已解析 scope（解析发生在 gateway lookup），
   * 本入口是测试侧观察「同一个解析器」的唯一通道。
   */
  resolveScopeOf(sessionId: string): Promise<GitRepoScope> {
    return this.scopes.resolveForWire(sessionId)
  }

  /**
   * 供测试与后续模块复用的 status 引擎入口（失效用，不影响 wire 面）。
   * 0.5.0 提交序列 3（计划 §3.4）：生产写路径已改按键失效（afterWrite(scope)），
   * 本入口无 scope 上下文（测试/诊断面）→ 引擎全量失效（invalidateAll）——
   * 单仓测试语义不变；c5/c6 scope 化收口时若仍需要，再评估收窄成按键形态。
   */
  invalidateStatusCache(): void {
    this.statusEngine.invalidateAll()
  }
}

// 域错误码提取（logFailure 用；非域错误按 gateway/internal 口径落日志）已收口至
// error-codes.ts errorCodeOf（automation.ts codeOf 同形副本一并不留——本文件调用点
// 改为导入引用，行为逐字保真）。

/** 本服务感知的 Remote 调用上下文切片（gateway 经 `ctx.extend({invocation})` 注入；直接调用时 undefined）。 */
interface GitInvocationFace {
  /** 本流的上行迭代（单消费者）；strict codec 校验或 SRC JSON 安全检查后的项。 */
  uplink(): AsyncIterable<unknown>
}

/** R5 上行命令判别（strict codec 缺席时的形状闸；未知形状忽略——前向兼容）。 */
function isGitFollowCommand(item: unknown): item is GitFollowCommand {
  return typeof item === 'object' && item !== null
    && (item as { type?: unknown }).type === 'refresh'
}

export default GitService
