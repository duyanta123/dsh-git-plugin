/**
 * dsh-gitkit — 域错误码 → 文案/动作表（本模块 ask §④；spec §3.4）。
 *
 * **Record 穷尽约束**：`ERROR_MAP` 的键域 = `GitErrorCode`（host 包
 * `dsh-gitkit/errors`（types-only 导出，lib/error-codes.d.ts）里 declare module
 * 合并进 `RemoteErrorDetailsMap` 的 `git/*` 子集）——host 侧新增/删减域码时本文件
 * 编译期即报错，词典与映射不漏项。client 只 `import type`（编译期擦除，bundle 零
 * runtime 依赖 host 包——map §1.2 的 feature 插件值依赖红线）。
 *
 * 键 → 词典 `error.*` 键（spec §4：`error.<code 去 'git/' 前缀>`）；动作按 spec §3.4
 * 的清单：service-unavailable → retry；no-upstream → set-upstream；diverged →
 * fetch/pull；pull-diverged → 仅说明文案（重试必然重现）。UI 批次 B 扩动作（spec §3.4
 * 同步）：push-rejected → fetch/pull（先同步再推）；auth-failed / timeout / git-error
 * → retry（消费方重放失败步骤）。gateway 保留码单列（gateway/service-unavailable → retry；
 * 两个通用码 → 通用条目；**0.5.0 lookup 面四码 → `refresh.hint` + reload 动作**
 * （先刷新页面；仍无效则重启 DSH——装配错配的两种方向都覆盖，计划 v3 §3.7 错误映射行）；
 * 其中「运行中的宿主仍缓存旧描述符」这一确定性情形由 RPC 适配层经 ping 协议版本判定，
 * 映射为客户端码 `client/host-outdated` → `refresh.hostOutdated`（明确要求重启 DSH）；
 * 陌生 code 由 lookup 返回 null，GitErrorNotice 回落透传 `error.message`（client 容忍
 * 陌生码，map §2.4）。`git/session-workspace-unresolved` 在 0.5.0 只剩 override 失效
 * 一种来源（host scope.ts 规则 1 的 realpath 失败）——归入 override 失效提示（词典文案）。
 */

import type {} from 'dsh-gitkit/errors'
import type { RemoteErrorCode } from '@deepseek-ai/dsh-typert-protocol'
import { HOST_PROTOCOL_MISMATCH_CODE } from 'dsh-gitkit/types'
import type { GitLocaleKey } from './locales.js'
import { redact } from './redaction/redact.js'

/** host 包声明过的域错误码（RemoteErrorDetailsMap 的 git/* 子集——穷尽约束的键域）。 */
export type GitCode = Extract<RemoteErrorCode, `git/${string}`>

/**
 * GitErrorNotice 按码提供的动作（spec §3.4 动作清单；V2 批次二 + 'abort'——
 * git/merge-conflict 错误面板的「放弃操作」按钮 = abortOperation RPC（plan §4.10
 * 「必须把放弃操作按钮放进 merge-conflict 错误面板」）。V3 批次一 + 'resolve'——
 * git/merge-conflict 错误面板追加「解决冲突…」入口 = 打开变更 tab 冲突面板
 * （v3-implementation-plan §3.7；执行半在消费方：变更 tab 就地开面板 / 图 tab
 * 跨槽 openChanges 路由）。UI 批次 B + 'reload'——lookup 面四码的「刷新页面」：该动作
 * 自带执行面（GitErrorNotice 内 `window.location.reload()`），不依赖消费方 onAction。
 */
export type ErrorAction = 'retry' | 'set-upstream' | 'fetch' | 'pull' | 'abort' | 'resolve' | 'reload'

/** 一个码的展示条目：词典键 + details→插值参数 + 动作。 */
export interface ErrorMapEntry {
  /** 词典键（`error.*` 组；GitLocaleKey 类型面校验键存在）。 */
  key: GitLocaleKey
  /** `details` → `t(key, params)` 的插值参数；缺省无参数。 */
  params?(details: unknown): Record<string, unknown>
  /** 按 spec §3.4 提供的动作按钮；缺省无动作。 */
  actions?: readonly ErrorAction[]
  /**
   * 主文案的插值落空时的替代键（UI 批次 B）：host 对同一码有两种 details 形状（如
   * `git/no-remote` 带真清单 vs `remotes: []`）——`when` 命中 ⇒ 主文案改用此键，params
   * 仍走同一 params 函数。
   */
  altKey?: { key: GitLocaleKey; when(details: unknown): boolean }
}

/** gateway 保留码（spec §1.0.1/§3.4 三个 + 0.5.0 lookup 面四个）。 */
export type GatewayCode =
  | 'gateway/service-unavailable' | 'gateway/cancelled' | 'gateway/input-invalid'
  | 'gateway/arguments-invalid' | 'gateway/lookup-unavailable' | 'gateway/lookup-not-found' | 'gateway/provider-mismatch'

/**
 * 0.5.0「刷新页面，仍无效则重启 DSH」统一提示的码域（计划 v3 §3.2/§3.7/§3.9：
 * 装配错配的两个方向——旧浏览器缓存的 client 半对新 host，或新 client 对旧描述符宿主）。
 * 四个都是网关 lookup 面的**装配错配**——重试 RPC 修不好；先硬刷新换新 bundle，
 * 宿主仍缓存旧 Typert manifest（进程级缓存）时只能重启 DSH：
 *  - `gateway/arguments-invalid`：旧 bundle 的描述符缺 lookup 参数（`gitRepoScopeId`）；
 *  - `gateway/lookup-unavailable`：lookup provider 未注册；
 *  - `gateway/lookup-not-found`：provider 解析返回 undefined；
 *  - `gateway/provider-mismatch`：provider 的 wireTypeSymbol 与描述符 codec 不一致。
 * 码字符串以 DSH gateway 源码为准（packages/api/gateway/src/remote-error-codes.ts 实读）。
 */
export const REFRESH_HINT_CODES = [
  'gateway/arguments-invalid',
  'gateway/lookup-unavailable',
  'gateway/lookup-not-found',
  'gateway/provider-mismatch',
] as const satisfies readonly GatewayCode[]

/** gateway 保留码条目（service-unavailable → 重试；两个通用码 → 原码插值；lookup 面四码 → 刷新提示 + reload）。 */
export const GATEWAY_MAP: Record<GatewayCode, ErrorMapEntry> = {
  'gateway/service-unavailable': { key: 'error.gateway-service-unavailable', actions: ['retry'] },
  'gateway/cancelled': { key: 'error.gateway', params: (details) => ({ code: codeOf(details) }) },
  'gateway/input-invalid': { key: 'error.gateway', params: (details) => ({ code: codeOf(details) }) },
  // 0.5.0 lookup 面四码（REFRESH_HINT_CODES）——统一提示「先刷新页面，仍无效则重启 DSH」
  // + reload 动作（重试 RPC 修不好装配错配；reload 自带执行面）。
  'gateway/arguments-invalid': { key: 'refresh.hint', actions: ['reload'] },
  'gateway/lookup-unavailable': { key: 'refresh.hint', actions: ['reload'] },
  'gateway/lookup-not-found': { key: 'refresh.hint', actions: ['reload'] },
  'gateway/provider-mismatch': { key: 'refresh.hint', actions: ['reload'] },
}

/**
 * 客户端本地码（非 host 域码 / 非 gateway 保留码）：由 RPC 适配层在 `gateway/*` 失败后
 * 经 ping 协议版本判定得出。宿主仍服务旧描述符时重试或刷新页面都不能修，文案直接要求
 * 完全重启 DSH；不给 reload 动作，避免制造「点了还是坏」的循环。
 */
export const CLIENT_MAP: Record<string, ErrorMapEntry> = {
  [HOST_PROTOCOL_MISMATCH_CODE]: { key: 'refresh.hostOutdated' },
}

/**
 * 域错误码全表（Record 穷尽 = GitCode；host 增删码即编译错）。
 * params 的 details 形状 = host RemoteErrorDetailsMap 各码的声明（编译期校验经
 * `satisfies`：本表与 GitCode 双向锁死）。
 */
export const ERROR_MAP: Record<GitCode, ErrorMapEntry> = {
  'git/no-repository': { key: 'error.no-repository' },
  // 0.5.0：语义收窄为「override 失效」（计划 v3 §3.7——host scope.ts 规则 1 的 realpath
  // 失败保留旧码）；词典文案随之改为配置目录不可用的提示。
  'git/session-workspace-unresolved': { key: 'error.session-workspace-unresolved' },
  'git/identity-missing': {
    key: 'error.identity-missing',
    params: (details) => ({ missing: list((details as { missing?: unknown }).missing) }),
  },
  'git/nothing-staged': { key: 'error.nothing-staged' },
  'git/empty-message': { key: 'error.empty-message' },
  'git/no-upstream': {
    key: 'error.no-upstream',
    params: (details) => ({ branch: text((details as { branch?: unknown }).branch) }),
    actions: ['set-upstream'],
  },
  'git/no-remote': {
    key: 'error.no-remote',
    params: (details) => ({ remotes: list((details as { remotes?: unknown }).remotes) }),
    // host 有两种 details：指定远端不存在（remote-ops.ts:497，带真清单）与「一个远端都没配」
    // （remote-ops.ts:519，remotes: []）——后者插值落空，改用无插值的替代文案。
    altKey: { key: 'error.no-remote.none', when: (details) => list((details as { remotes?: unknown }).remotes) === '' },
  },
  'git/diverged': {
    key: 'error.diverged',
    params: (details) => ({
      ahead: num((details as { ahead?: unknown }).ahead),
      behind: num((details as { behind?: unknown }).behind),
    }),
    actions: ['fetch', 'pull'],
  },
  // UI 批次 B：远端拒绝的常规解法是先同步——与 diverged 同款 fetch/pull（消费方同步后由
  // 用户再推；push/commit 对话框有执行面，header 错误卡无 onAction ⇒ 不渲染按钮）。
  'git/push-rejected': { key: 'error.push-rejected', actions: ['fetch', 'pull'] },
  // UI 批次 B：文案本就写「完成登录后重试」——补 retry（消费方重放失败步骤）。
  'git/auth-failed': { key: 'error.auth-failed', actions: ['retry'] },
  // UI 批次 B：host 已给 ahead/behind（error-codes.ts:40）——插进主文案；仍无动作
  // （重试必然重现，插件内无快进合并路径）。
  'git/pull-diverged': {
    key: 'error.pull-diverged',
    params: (details) => ({
      ahead: num((details as { ahead?: unknown }).ahead),
      behind: num((details as { behind?: unknown }).behind),
    }),
  },
  // UI 批次 B：超时/通用 git 失败都是可重放的瞬时面——补 retry。
  'git/timeout': {
    key: 'error.timeout',
    params: (details) => ({ op: text((details as { op?: unknown }).op) }),
    actions: ['retry'],
  },
  'git/git-error': {
    key: 'error.git-error',
    params: (details) => ({ op: text((details as { op?: unknown }).op) }),
    actions: ['retry'],
  },
  'git/llm-route-unresolved': { key: 'error.llm-route-unresolved' },
  'git/llm-failed': {
    key: 'error.llm-failed',
    params: (details) => ({ reason: text((details as { reason?: unknown }).reason) }),
  },
  // host ⑤ mutations/commit 模块（2026-10-31）新增三码（workflow 任务口径）。
  'git/no-paths': { key: 'error.no-paths' },
  'git/bad-request': {
    // reason 联合扩值不换键（V2 批次一 'force-unacknowledged' / 批次二
    // 'follow-without-path' / 批次三 'malformed-trailer' 同纪律）；V3 批次一
    // 'path-not-conflicted' / 'conflicts-remaining'（conflictResolve/conflictMarkResolved/
    // operationContinue 守卫——host error-codes.ts:108-112）同走 {reason} 原样插值，
    // 不加 ERROR_MAP 行（无新码）。
    key: 'error.bad-request',
    params: (details) => ({ reason: text((details as { reason?: unknown }).reason) }),
  },
  'git/hook-failed': { key: 'error.hook-failed' },
  // host M6 remote-ops 模块（2026-10-31）新增三码（workflow 任务口径）。
  'git/no-branch': { key: 'error.no-branch' },
  'git/dirty-worktree': {
    key: 'error.dirty-worktree',
    params: (details) => ({
      branch: text((details as { branch?: unknown }).branch),
      pathCount: num((details as { pathCount?: unknown }).pathCount),
    }),
    // UI 批次 B：host 已给 pathCount（error-codes.ts:73）；branch 可为 null（detached 态
    // merge/rebase）⇒ 插值落空时改用不带 branch 的替代文案。
    altKey: { key: 'error.dirty-worktree.none', when: (details) => text((details as { branch?: unknown }).branch) === '' },
  },
  'git/choose-remote': {
    key: 'error.choose-remote',
    params: (details) => ({ remotes: list((details as { remotes?: unknown }).remotes) }),
  },
  // V2 批次一管理面新码（host refs-admin 模块；plan §3.4）。Record 穷尽约束随
  // GitCode 键域扩张——host 侧声明这批码后本表即编译期闭合。
  'git/branch-not-found': {
    key: 'error.branch-not-found',
    params: (details) => ({ name: text((details as { name?: unknown }).name) }),
  },
  'git/branch-not-merged': {
    key: 'error.branch-not-merged',
    params: (details) => ({ name: text((details as { name?: unknown }).name) }),
  },
  'git/branch-exists': {
    key: 'error.branch-exists',
    params: (details) => ({ name: text((details as { name?: unknown }).name) }),
  },
  'git/tag-exists': {
    key: 'error.tag-exists',
    params: (details) => ({ name: text((details as { name?: unknown }).name) }),
  },
  'git/tag-not-found': {
    key: 'error.tag-not-found',
    params: (details) => ({ name: text((details as { name?: unknown }).name) }),
  },
  'git/worktree-failed': {
    // stderr 不进主文案——errorNoticeView 的 details.stderr 折叠区路径已承担
    // （过 redact 后展示），这里只插值 path。
    key: 'error.worktree-failed',
    params: (details) => ({ path: text((details as { path?: unknown }).path) }),
  },
  // V2 批次二历史面新码（host blame/time-travel/graph 扩展；plan §4.4）。Record 穷尽
  // 约束随 GitCode 键域扩张——host 侧声明这批码后本表即编译期闭合。bad-request 的
  // reason 联合扩值（'follow-without-path'）复用既有 'error.bad-request' 插值，不新增键。
  'git/blame-oversized': {
    // D3=B：占位终点变分片引导——主文案引导按区间分片；blame 视图对 'blame-oversized'
    // 有专属处理（git-blame-store 转 -L 区间模式），错误条形态只在无法分片的兜底出现。
    key: 'error.blame-oversized',
    params: (details) => ({
      path: text((details as { path?: unknown }).path),
      lineCount: num((details as { lineCount?: unknown }).lineCount),
      maxLines: num((details as { maxLines?: unknown }).maxLines),
    }),
  },
  'git/merge-conflict': {
    // op 是 string（批次三 stash-pop 复用此码不再改类型，plan §4.4）；conflicted
    // 数组只插值计数，文件清单在 details 折叠区过 redact 展示。abort 动作 =
    // abortOperation（幂等安全；无中间态时空成功）；resolve 动作（V3 批次一）=
    // 打开变更 tab 冲突面板（v3-implementation-plan §3.7，执行半在消费方）。
    key: 'error.merge-conflict',
    params: (details) => ({
      op: text((details as { op?: unknown }).op),
      count: listCount((details as { conflicted?: unknown }).conflicted),
    }),
    actions: ['abort', 'resolve'],
  },
  'git/unknown-revision': {
    key: 'error.unknown-revision',
    params: (details) => ({
      op: text((details as { op?: unknown }).op),
      revision: text((details as { revision?: unknown }).revision),
    }),
  },
  'git/operation-in-progress': {
    key: 'error.operation-in-progress',
    params: (details) => ({ op: text((details as { op?: unknown }).op) }),
    actions: ['abort'],
  },
  // V2 批次三提交链路与护栏新码（host staging-patch/stash/guard-scan；plan §5.4）。
  // Record 穷尽约束随 GitCode 键域扩张——host 侧声明这批码后本表即编译期闭合。
  // bad-request 的 reason 联合扩值（'malformed-trailer'）复用既有 'error.bad-request'
  // 插值，不新增键。
  'git/stage-patch-failed': {
    // stderr 不进主文案——errorNoticeView 的 details.stderr 折叠区路径已承担
    // （过 redact 后展示），这里只插值 path；主文案带「回落文件级 stage」指引
    // （plan §5.10：patch 与 index 行尾漂移 ⇒ 提示回落文件级 stage）。
    key: 'error.stage-patch-failed',
    params: (details) => ({ path: text((details as { path?: unknown }).path) }),
  },
  'git/stash-not-found': {
    key: 'error.stash-not-found',
    params: (details) => ({ index: num((details as { index?: unknown }).index) }),
  },
  'git/commit-blocked': {
    // violations 清单本身由提交对话框的护栏结果面板渲染（kind/path/detail 逐行），
    // 错误条形态只插值计数；overridable 由面板消费（danger 勾选豁免入口）。
    key: 'error.commit-blocked',
    params: (details) => ({
      count: listCount((details as { violations?: unknown }).violations),
    }),
  },
  // V2 批次四体验集成新码（host admin-repo/pr；plan §6.4）。Record 穷尽约束随
  // GitCode 键域扩张——host 侧声明这批码后本表即编译期闭合。
  'git/init-failed': {
    // path 为主文案插值；reason 是 host 判定的失败原因（已仓库/非空目录等），一并
    // 插值（无 stderr 字段——details 只有 path/reason，plan §6.4）。
    key: 'error.init-failed',
    params: (details) => ({
      path: text((details as { path?: unknown }).path),
      reason: text((details as { reason?: unknown }).reason),
    }),
  },
  'git/pr-tool-missing': {
    key: 'error.pr-tool-missing',
    params: (details) => ({ tool: text((details as { tool?: unknown }).tool) }),
  },
  'git/pr-create-failed': {
    // stderr 不进主文案——errorNoticeView 的 details.stderr 折叠区路径已承担
    // （过 redact 后展示），主文案只给通用失败说明（plan §6.4）。
    key: 'error.pr-create-failed',
  },
  // V3 批次四检查点（host session-watch/checkpoints；plan §6.5）：操作侧对无记录
  // seq 的显式拒绝（Host 重启/会话处置后的诚实降级——文案如实说明，无动作可给）。
  'git/checkpoint-unavailable': {
    key: 'error.checkpoint-unavailable',
    params: (details) => ({ seq: num((details as { seq?: unknown }).seq) }),
  },
  // 0.4.1 Phase 0 fail-closed 两码（host error-codes.ts；docs/dsh-gitkit-会话级改造
  // 计划-v3.md §4 条目 2）。scope-required = 写作用域无法确定（歧义 'ambiguous-session-
  // workspace' / 无会话上下文 'no-session-context'）的主文案「多工作区，写入已停用」+
  // reason token 原样插值（agentTools {mode} 同款配置 token 词条纪律）；
  // scope-unavailable = 会话/目录不可解析（details.sessionId 如实说明）。
  // 0.5.0（计划 v3 §3.7/§3.9）：scope-unavailable 是**可重试**错误——会话归档/恢复后
  // 仍打开的动作收到它时给重试入口（重试 = 重解析 scope；会话恢复后即成功）。
  'git/scope-required': {
    key: 'error.scope-required',
    params: (details) => ({ reason: text((details as { reason?: unknown }).reason) }),
  },
  'git/scope-unavailable': {
    key: 'error.scope-unavailable',
    params: (details) => ({ sessionId: text((details as { sessionId?: unknown }).sessionId) }),
    actions: ['retry'],
    // details 缺席/形状漂移（无 sessionId）⇒ 插值落空，改用无插值的替代文案。
    altKey: { key: 'error.scope-unavailable.none', when: (details) => text((details as { sessionId?: unknown }).sessionId) === '' },
  },
}

/** 查一个错误码的展示条目；陌生 code → null（透传 error.message 的回落路径）。 */
export function errorMapEntry(code: string): ErrorMapEntry | null {
  if (code.startsWith('git/')) {
    return (ERROR_MAP as Record<string, ErrorMapEntry>)[code] ?? null
  }
  if (code.startsWith('client/')) {
    return CLIENT_MAP[code] ?? null
  }
  return (GATEWAY_MAP as Record<string, ErrorMapEntry>)[code] ?? null
}

/**
 * 不可用类域码（「仓库不可用」投影的唯一权威——状态源 git-status-source 的错误帧 /
 * 流终止两路与 header 视图模型 ui-model 同口径消费）。三码同列（0.5.0 计划 v3 §3.7
 * 错误映射行）：目标目录不是仓库 / override 失效 / 会话·目录不可解析。
 */
export const UNAVAILABLE_CODES = [
  'git/no-repository',
  'git/session-workspace-unresolved',
  'git/scope-unavailable',
] as const satisfies readonly GitCode[]

/**
 * 域错误码是否投影为「仓库不可用」（{@link UNAVAILABLE_CODES} 的判别面）。
 * @param code - 域错误码（任意字符串——陌生码安全判 false）。
 * @returns 属不可用类 ⇒ true。
 */
export function isUnavailableCode(code: string): boolean {
  return (UNAVAILABLE_CODES as readonly string[]).includes(code)
}

/** GitErrorNotice 的纯视图模型（组件只做 t/渲染；tests/error-map.spec 断言）。 */
export interface ErrorNoticeView {
  /** 主文案键；null = 陌生码（回落 message）。 */
  key: GitLocaleKey | null
  /** 主文案插值参数。 */
  params: Record<string, unknown>
  /** 陌生码的回落文案（redact 后的 error.message）。 */
  fallbackText: string | null
  /** 折叠区正文（details.stderr 优先，均过 redact）。 */
  detailsText: string
  /** 动作按钮。 */
  actions: readonly ErrorAction[]
}

/** 组装视图模型。`error.details` 为宿主过线的 details（形状按码；未知形状安全降级）。 */
export function errorNoticeView(error: { code: string; message: string; details?: unknown }): ErrorNoticeView {
  const entry = errorMapEntry(error.code)
  const details = error.details
  const stderr = (details as { stderr?: unknown } | null)?.stderr
  const detailsText = typeof stderr === 'string' && stderr.trim() !== ''
    ? redact(stderr)
    : redact(error.message)
  if (entry === null) {
    return { key: null, params: {}, fallbackText: redact(error.message), detailsText, actions: [] }
  }
  const shape = details ?? {}
  const alt = entry.altKey
  return {
    // 主文案插值落空（altKey.when 命中）⇒ 换替代键；params 仍走同一 params 函数。
    key: alt !== undefined && alt.when(shape) ? alt.key : entry.key,
    // details 缺席/形状漂移 ⇒ 空对象（params 函数对字段缺失已安全降级）。
    params: entry.params?.(shape) ?? {},
    fallbackText: null,
    detailsText,
    actions: entry.actions ?? [],
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function list(value: unknown): string {
  return Array.isArray(value) ? value.map((item) => text(item)).filter((item) => item !== '').join(', ') : ''
}

/** 数组字段的长度插值（merge-conflict 的 conflicted 计数；非数组/缺失安全降级 0）。 */
function listCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function codeOf(details: unknown): string {
  // gateway 错误的 details 可能携带字段码（gateway/input-invalid 的 field）——透传码本身即可。
  const field = (details as { field?: unknown } | null)?.field
  return typeof field === 'string' ? field : ''
}
