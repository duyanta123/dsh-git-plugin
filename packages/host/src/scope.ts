/**
 * dsh-gitkit — 会话级仓库作用域解析（ScopeResolver）。
 *
 * 0.5.0 提交序列 1（docs/dsh-gitkit-会话级改造-workflow.yaml `0.5.0-commit-1-scope`；
 * 设计权威 = docs/dsh-gitkit-会话级改造计划-v3.md §3.1 解析规则 / §6 接口草案）。
 * 取代 WorkspaceResolver 的进程级单值记忆（§0.2 不变量 1/2：无进程级会话状态、
 * 每请求显式 scope）；0.4.1 的 workspaceOfSession（workspace.ts）只认 live 会话，
 * 本类补齐归档持久化/投影缓存与工具路径上溯，随后续提交逐步接管全部调用面。
 *
 * 解析顺序（§3.1，纯函数；失败抛域错误，**不缓存、不回落任何其他会话**——不变量 3）：
 *   1. `workspaceOverride` 非空 ⇒ `realpath(override)`，source='workspace-override'。
 *      **先于会话校验**（部署级固定作用域，任何 sessionId 都解析到它）；
 *      realpath 失败 ⇒ `git/session-workspace-unresolved`（保留旧码，语义 = override 失效）。
 *   2. live 会话（`sessions.get(id)` 命中）：`workingDirectory.get(live)` 在服务在场时
 *      权威（其内部已是「投影值 ?? defaultDirectory」，平台 working-directory/src/index.ts:
 *      148-157 实读——无需再拼 header 回退），source='working-directory'；服务缺席/读失败
 *      ⇒ `live.header.cwd`，source='header-cwd'。
 *   3. 非 live 会话：`sessionPersistence.stat(id)` 取 header（平台 session-persistence/
 *      src/index.ts stat 契约——只观察不读取日志），`sessionProjectionCache.cachedSnapshot(
 *      header, ['workingDirectory'])` 取投影（平台 :143-170——values.workingDirectory），
 *      source='projection-cache'；否则 `header.cwd` ⇒ 'header-cwd'。
 *   4. 本级无目录：工具路径（`allowParent: true`——agent 工具代表 Agent 执行，计划 §3.6）
 *      沿 `header.parentSession` 上溯到最近的、有目录的祖先（dsh SessionHeader.parentSession，
 *      core/session/src/types.ts:116 实读；子会话 header.cwd 继承父会话，child-agent.ts:144）；
 *      UI 路径（缺省）直接 `git/scope-unavailable`。
 *   5. 全部失败 ⇒ `git/scope-unavailable`（details.sessionId），不回落。
 *
 * 委托会话（D4 修正）：不做提前拒绝——子会话自己的 workingDirectory 可被自己的工具
 * 改成独立目录，「自己的目录」就是权威答案。`delegated`（origin==='subagent' ||
 * (delegationDepth ?? 0) > 0）仅诊断/审计字段，不改变解析规则。目录源**给出过答案但
 * 目录已消失**（realpath 失败）同样 `git/scope-unavailable`，不借机上溯（0.4.1
 * workspaceOfSession 先例；回落其他会话目录违反不变量 3）。
 *
 * 依赖切片形态（§6 ScopeDeps）：宿主服务以**函数式现读通道**注入（每次调用现读——
 * fiber 时序跟随；返回 undefined = 服务缺席），构造方（index.ts，提交序列 5 接线）负责
 * `ctx.get` 的 strict 抛错吸收与形状校验（readSessionsFace 先例）。切片**方法调用**的
 * 运行时失败按服务缺席降级（workingDirectory.get / persistence.stat / cachedSnapshot 的
 * try/catch——0.4.1 workspaceOfSession「服务读失败按缺席处理」纪律）。切片工厂本身的
 * 抛错不吞：那是构造方 bug，由 {@link ScopeResolver.resolveForWire} 兜底包成域错误，
 * 保证 lookup 契约「resolveForWire 只抛 RemoteError」（否则网关折叠 gateway/lookup-failed
 * 丢诊断——§3.2；RemoteError 原样透传，绝不返回 undefined）。
 *
 * 命名纪律（§3.1）：`workspaceRoot` = 会话目录；`repoRoot` = probeRepoRoot（rev-parse
 * --show-toplevel）之后的结果。任何字段/注释/测试都不把 workspaceRoot 叫 root。
 */

import { realpath } from 'node:fs/promises'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { gitError } from './error-codes.ts'
import type { GitRepoScope, GitScopeSource } from './types.ts'

/**
 * 本模块感知的最小会话头投影（dsh `Session['header']` 的 cwd/origin/delegationDepth/
 * parentSession 投影；parentSession 供工具路径上溯——core/session/src/types.ts:116）。
 */
export interface GitScopeSessionHeader {
  /** 会话当前目录（子会话继承父会话——child-agent.ts:144 实读）。 */
  cwd?: string
  /** 会话来源（'subagent' = 子代理会话）。 */
  origin?: string
  /** 委托深度（> 0 = 被委托回合）。 */
  delegationDepth?: number
  /** 父会话 id（工具路径上溯链）。 */
  parentSession?: string
}

/** 本模块感知的最小会话对象（只读头 + 身份；结构兼容 workspace.ts 的 GitSessionFace）。 */
export interface GitScopeSession {
  readonly id: string
  readonly header: GitScopeSessionHeader
}

/**
 * 宿主 sessions 服务最小切片（core/session 的 live 会话表——`sessions.get(id)` 只覆盖
 * live，计划 v3 §1.2 实读）。非 live 会话由 persistence/projectionCache 切片承接。
 */
export interface GitScopeSessionsFace {
  get(id: string): GitScopeSession | undefined
}

/**
 * 宿主 workingDirectory 服务最小切片（session/working-directory 的 `get(session)`——
 * 返回「投影值 ?? defaultDirectory」恒字符串，计划 v3 §1.2/§3.1 实读）。live 会话的
 * 权威目录源；缺席/读失败 ⇒ 回退 `live.header.cwd`。
 */
export interface GitScopeWorkingDirectoryFace {
  get(session: GitScopeSession): string | undefined
}

/**
 * 宿主 sessionPersistence 服务最小切片（session-persistence 的 `stat(id)`——返回持久化
 * 快照（含 header）或 undefined；计划 v3 §1.2 实读平台 stat 契约）。归档会话的
 * header 来源（cwd / parentSession / origin / delegationDepth 皆由此出）。
 */
export interface GitScopePersistenceFace {
  stat(id: string): Promise<{ header: GitScopeSessionHeader } | undefined>
}

/**
 * 宿主 sessionProjectionCache 服务最小切片（session-projection-cache 的
 * `cachedSnapshot(header, keys)`——零 I/O 投影读取，返回 `{ values }` 或 undefined；
 * 平台 :143-170 实读：values 为投影值映射，无可用行时 undefined）。归档会话的
 * workingDirectory 投影来源。
 */
export interface GitScopeProjectionCacheFace {
  cachedSnapshot(
    header: GitScopeSessionHeader,
    keys?: readonly string[],
  ): { values: { workingDirectory?: string | null } } | undefined
}

/**
 * ScopeResolver 的宿主查询面（§6 ScopeDeps）：override 配置 + 四个**可选**函数式现读
 * 通道。切片在解析调用点逐次现读（fiber 时序跟随，WorkspaceResolver 的 readSessionsFace
 * 纪律同源）；工厂返回 undefined = 服务缺席，由解析规则逐级降级。工厂本身抛错不吞
 * （构造方 bug）——resolveForWire 兜底包域错误（文件头说明）。
 */
export interface ScopeDeps {
  /** Config.workspaceOverride；空串 = 自动（会话解析）。 */
  readonly override: string
  readonly sessions?: () => GitScopeSessionsFace | undefined
  readonly workingDirectory?: () => GitScopeWorkingDirectoryFace | undefined
  readonly persistence?: () => GitScopePersistenceFace | undefined
  readonly projectionCache?: () => GitScopeProjectionCacheFace | undefined
}

/** resolve 的可选旗标（§6 草案 `{ allowParent?: boolean }`）。 */
export interface ScopeResolveOptions {
  /**
   * 工具路径：本级无目录时沿 `header.parentSession` 上溯到最近的、有目录的祖先
   * （agent 工具代表 Agent 执行——计划 §3.6）。缺省（false）= UI/RPC 路径：无目录
   * 直接 `git/scope-unavailable`，绝不上溯。
   */
  readonly allowParent?: boolean
}

/**
 * 会话级仓库作用域解析器（§3.1 解析规则全量；纯函数——无内部状态、无副作用，
 * 失败不缓存不回落）。构造项 = ScopeDeps（宿主切片现读通道）。
 *
 * 调用面：
 *   - `resolve(sessionId, options?)`：host 内部消费（status/diff/… 引擎、agent-tools 的
 *     `allowParent: true`、automation）——意外异常可传播；
 *   - `resolveForWire(sessionId)`：typert lookup provider 的 resolve（提交序列 5 注册）——
 *     UI 路径（不上溯）、**只抛 RemoteError**（gateway 对 RemoteError 原样透传，
 *     其余折叠 lookup-failed；§3.2）。
 */
export class ScopeResolver {
  constructor(private readonly deps: ScopeDeps) {}

  /**
   * 解析一个会话的仓库作用域（§3.1 规则 1→5）。
   * 返回的 `sessionId` 恒为请求的会话 id（wire 身份原样）：上溯只决定 workspaceRoot
   * 与 source，分片/失效/审计键仍回指请求会话（计划 §3.5 分片键 = scope.sessionId）。
   */
  async resolve(sessionId: string, options: ScopeResolveOptions = {}): Promise<GitRepoScope> {
    // ── 规则 1：workspaceOverride 部署级固定作用域——先于会话校验（任何 sessionId 都
    // 解析到它，连存在性都不查）；失败 = override 失效，保留旧码且**不回落**会话解析。
    if (this.deps.override !== '') {
      try {
        const root = await realpath(this.deps.override)
        // override 钉死不读会话（规则 1 无会话校验）⇒ delegated 恒 false（诊断字段无输入）。
        return { sessionId, workspaceRoot: root, source: 'workspace-override', delegated: false }
      } catch (cause) {
        throw gitError(
          'git/session-workspace-unresolved',
          `workspaceOverride does not resolve to a directory: ${this.deps.override}`
          + ` (${cause instanceof Error ? cause.message : String(cause)})`,
          {},
        )
      }
    }

    // ── 规则 2/3/4：逐级（本级 → 祖先链）取目录；live 与归档各有目录源次序。
    const allowParent = options.allowParent === true
    const visited = new Set<string>()
    let current = sessionId
    /** 请求会话（非祖先）的 header——delegated 诊断字段的唯一输入。 */
    let requestHeader: GitScopeSessionHeader | undefined
    for (;;) {
      if (typeof current !== 'string' || current === '' || visited.has(current)) {
        // 空参 / parentSession 环（防御——宿主保证链无环）⇒ 终止于拒绝。
        throw scopeUnavailable(sessionId, `no working directory resolvable for session "${sessionId}"`)
      }
      visited.add(current)

      const sessionsFace = this.deps.sessions?.()
      const live = sessionsFace?.get(current)
      let header: GitScopeSessionHeader | undefined = live?.header
      let cwd: string | undefined
      let source: GitScopeSource | undefined

      if (live !== undefined) {
        // 规则 2.1：workingDirectory 服务在场 ⇒ 投影值权威（内含 defaultDirectory 兜底）。
        cwd = this.readLiveProjectedCwd(live)
        if (cwd !== undefined) {
          source = 'working-directory'
        } else if (nonEmptyString(live.header.cwd)) {
          // 规则 2.2：服务缺席/读失败 ⇒ header.cwd。
          cwd = live.header.cwd
          source = 'header-cwd'
        }
      } else {
        // 规则 3：非 live ⇒ 持久化 header + 投影缓存（归档会话不进 live 表——§1.2 实读）。
        const archived = await this.readArchivedHeader(current)
        if (archived !== undefined) {
          header = archived
          cwd = this.readArchivedProjectionCwd(archived)
          if (cwd !== undefined) {
            source = 'projection-cache'
          } else if (nonEmptyString(archived.cwd)) {
            cwd = archived.cwd
            source = 'header-cwd'
          }
        }
      }

      if (current === sessionId) requestHeader = header

      if (cwd !== undefined && source !== undefined) {
        // 目录源给出过答案：realpath 校验（解析即校验——不变量 3）。目录已消失 ⇒
        // git/scope-unavailable，不借机上溯/回落（0.4.1 workspaceOfSession 先例）。
        let workspaceRoot: string
        try {
          workspaceRoot = await realpath(cwd)
        } catch (cause) {
          throw scopeUnavailable(
            sessionId,
            `session workspace no longer exists: ${cwd} (${cause instanceof Error ? cause.message : String(cause)})`,
          )
        }
        return { sessionId, workspaceRoot, source, delegated: isDelegatedHeader(requestHeader) }
      }

      // 本级无目录：工具路径上溯最近的、有目录的祖先；UI 路径拒绝（§3.1 规则 2.3/3/4）。
      if (!allowParent) {
        throw scopeUnavailable(sessionId, `session "${sessionId}" has no working directory (UI path does not walk parent sessions)`)
      }
      const parent = header?.parentSession
      if (typeof parent !== 'string' || parent === '') {
        throw scopeUnavailable(sessionId, `no resolvable ancestor workspace for session "${sessionId}"`)
      }
      current = parent
    }
  }

  /**
   * typert lookup 的 wire 解析面（提交序列 5 注册为 provider.resolve；§3.2）：
   * UI 路径（allowParent 缺省 = 不上溯），失败**只抛 RemoteError**——resolve 的域错误
   * 原样透传（gateway :1080 实读语义），意外异常兜底包 `git/scope-unavailable`
   * （details.sessionId 保住），绝不返回 undefined（那会折叠成 gateway/lookup-not-found）。
   */
  async resolveForWire(sessionId: string): Promise<GitRepoScope> {
    try {
      return await this.resolve(sessionId)
    } catch (cause) {
      if (cause instanceof RemoteError) throw cause
      throw scopeUnavailable(
        sessionId,
        `scope resolution failed unexpectedly for session "${sessionId}"`
        + ` (${cause instanceof Error ? cause.message : String(cause)})`,
      )
    }
  }

  /**
   * live 会话的 workingDirectory 投影读取：服务缺席（切片 undefined）或读失败 ⇒ undefined
   * （回退 header.cwd——规则 2.2）；空串投影视为无目录（防御，平台投影恒非空）。
   */
  private readLiveProjectedCwd(session: GitScopeSession): string | undefined {
    const face = this.deps.workingDirectory?.()
    if (face === undefined) return undefined
    try {
      const projected = face.get(session)
      return nonEmptyString(projected) ? projected : undefined
    } catch {
      // 服务读失败按缺席处理——回退 header.cwd（不炸解析链；workspace.ts workspaceOfSession 同纪律）。
      return undefined
    }
  }

  /**
   * 非 live 会话的持久化 header 读取：persistence 缺席 / 会话不在持久化 / 快照形状
   * 不符 / 读失败 ⇒ undefined（本级按「无目录」继续——上溯或拒绝）。
   */
  private async readArchivedHeader(id: string): Promise<GitScopeSessionHeader | undefined> {
    const face = this.deps.persistence?.()
    if (face === undefined) return undefined
    try {
      const record = await face.stat(id)
      if (record === undefined || record === null) return undefined
      const header = (record as { header?: unknown }).header
      return typeof header === 'object' && header !== null ? (header as GitScopeSessionHeader) : undefined
    } catch {
      // 持久化服务读失败按缺席降级——fail-closed 殊途同归（最终 scope-unavailable），
      // 不把意外异常泄漏成 gateway/internal。
      return undefined
    }
  }

  /**
   * 归档会话的 workingDirectory 投影读取：投影缓存缺席 / 无可用行（undefined）/
   * 值为 null（平台投影 init = header.cwd ?? null）⇒ undefined（回退 header.cwd——
   * 规则 3 的「否则 header.cwd」支）。
   */
  private readArchivedProjectionCwd(header: GitScopeSessionHeader): string | undefined {
    const face = this.deps.projectionCache?.()
    if (face === undefined) return undefined
    try {
      const snapshot = face.cachedSnapshot(header, ['workingDirectory'])
      const projected = snapshot?.values?.workingDirectory
      return nonEmptyString(projected) ? projected : undefined
    } catch {
      // 投影缓存读失败按缺席降级（readArchivedHeader 同纪律）。
      return undefined
    }
  }
}

/** git/scope-unavailable 工厂（details.sessionId = 请求解析的会话 id——§3.1 规则 4/§3.2）。 */
function scopeUnavailable(sessionId: string, message: string): RemoteError {
  return gitError('git/scope-unavailable', message, { sessionId })
}

/** delegated 诊断判定（workspace.ts eligibleSessionCwd 的判定式同源：origin==='subagent' || (delegationDepth ?? 0) > 0）。 */
function isDelegatedHeader(header: GitScopeSessionHeader | undefined): boolean {
  return header?.origin === 'subagent' || (header?.delegationDepth ?? 0) > 0
}

/** 非空字符串守卫（空串 cwd/投影 = 无目录）。 */
function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}
