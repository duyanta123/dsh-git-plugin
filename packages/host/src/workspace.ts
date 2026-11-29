/*!
 * Ported from deepseek-ai/deepseek-harness@ce7073d512 (dsh 树 HEAD，0.2.2-alpha.2)
 *   path: packages/deliverables/workspace-changes/src/index.ts（session→cwd 解析服务面：
 *         :60-62 eligible(session)——`session.header.cwd` + origin/delegationDepth 资格；
 *         :84-87 ctx.on('session/event', turn/start) 时机）
 *         packages/deliverables/workspace-changes/src/recorder.ts（:136 realpath 规范化）
 * License: MIT — Copyright (c) DeepSeek (dsh 源码树许可；NOTICE.md「来源许可与版本细节」行)
 * Modifications: 2026-10-31 —— 事件监听改本插件 GitService 构造期注册；解析优先级改为
 *   Config.workspaceOverride（任务口径键名）→ 最近顶层会话 cwd → git/session-workspace-unresolved；
 *   Session 类型面用最小结构接口（本包不依赖 @deepseek-ai/dsh-session 类型包）。
 * SPDX-License-Identifier: MIT
 */

/**
 * dsh-gitkit — 工作区解析（session → cwd）。
 *
 * 解析服务面（§⑧-1 核实结论，dsh 树 workspace-changes 实读）：宿主把"当前目录"
 * 挂在会话头上——`session.header.cwd`（可 undefined），且子代理会话与被委托回合
 * 不参与（`origin === 'subagent' || (delegationDepth ?? 0) > 0` ⇒ 跳过）；
 * 事件时机为 `ctx.on('session/event', (session, event) => …)` 的 `turn/start`。
 * RemoteInvocation 本身不携带会话身份（protocol/src/types.ts:498-524 实读：
 * request/service/peer/signal/uplink），故 host 服务只能从事件流记忆 cwd。
 *
 * 解析优先级（本模块任务口径）：
 *   1. `Config.workspaceOverride`（非空 ⇒ 显式钉死；路径不存在 = 解析失败，不回落）；
 *   2. 最近一个顶层会话回合的 `session.header.cwd`（realpath 规范化）；
 *   3. 都没有 ⇒ 抛 `git/session-workspace-unresolved`（域码注册在 error-codes.ts）。
 *
 * v1 口径（spec §0.2-3）：单 session 单仓库——记忆"最近一个"顶层会话即可。
 *
 * 0.4.1 Phase 0（fail-closed，docs/dsh-gitkit-会话级改造计划-v3.md §4 条目 1；0.5.0
 * 整类删除、逻辑迁 scope.ts）：在 v1 单值记忆之上补 per-session 记忆与两个查询面——
 * `activeWorkspaces()`（活跃会话的不同目录集合，index.ts writeGuard=ambiguity 的
 * 歧义判据）与 `workspaceOfSession()`（agent 工具/自动化的会话目录比对源，只认
 * live 会话，失败抛 `git/scope-unavailable`）。旧 `resolve()` 行为逐字保真。
 */

import { realpath } from 'node:fs/promises'
import { gitError } from './error-codes.ts'
import type { RemoteError } from '@deepseek-ai/dsh-typert-protocol'

/** 工作区解析来源。 */
export type GitWorkspaceSource =
  | 'workspace-override'   // Config.workspaceOverride 显式指定
  | 'session'              // 最近顶层会话的 session.header.cwd

/** 一次解析结果：跑 git 的目录（绝对、realpath 规范化）与来源。 */
export interface GitWorkspaceResolution {
  root: string
  source: GitWorkspaceSource
}

/**
 * 本插件感知的最小会话头（dsh `Session['header']` 的 cwd/origin/delegationDepth
 * 投影；0.5.0 提交序列 6 += parentSession——agent 工具的 allowParent 上溯链消费，
 * scope.ts GitScopeSessionHeader 同源，core/session/src/types.ts:116 实读）。
 */
export interface GitSessionHeaderFace {
  cwd?: string
  origin?: string
  delegationDepth?: number
  /** 父会话 id（子会话工具路径上溯——scope.ts 规则 2.3/3 的 allowParent 链）。 */
  parentSession?: string
}

/** 本插件感知的最小会话对象（只读头 + 身份形状；v3 批次四 += id——session-watch 索引键，批次五 auto-branch 亦消费）。 */
export interface GitSessionFace {
  /** 会话身份（dsh `Session.id`——branded string 的运行时形态即 string）。 */
  readonly id: string
  readonly header: GitSessionHeaderFace
}

/**
 * 本插件感知的最小会话事件（`session/event` 回调第二参）。v3 批次四扩投影
 * `seq`/`time`/`data`——字段名已按 dsh 树 rc.2 `createAppendEvent` 冻结形状核实
 * （`{ type, seq, time: Date.now(), data, ...surface }`，core/session/src/index.ts:540）。
 * 三字段**可选**：0.2.1-rc.5 声明下限上的同形性未实证（plan §6.9 残余风险）——
 * 消费方（session-watch.ts）以运行时守卫窄化，字段缺席按降级跳过，不炸监听。
 */
export interface GitSessionEventFace {
  readonly type: string
  /** 事件的会话内序列号（`workspace/changes` 记录取回键）。 */
  readonly seq?: number
  /** 事件产生时刻（host epoch 毫秒）。 */
  readonly time?: number
  /** 事件载荷（`workspace/changes` = `{ turn }`；`turn/end` = `{ turn, reason }`）。 */
  readonly data?: unknown
}

/**
 * 宿主事件面切片：`ctx.on('session/event', listener)` 与 `ctx.on('session/disposed',
 * listener)`（后者 = workspace-changes src/index.ts:154 同款清理时机）。
 * cordis Context 的结构子集——本包不声明 `@deepseek-ai/dsh-session` 依赖，
 * 运行时对象由宿主提供（同 git-runner.ts 的 SubprocessFace 先例）。
 */
export interface GitSessionEventHost {
  on(event: 'session/event', listener: (session: GitSessionFace, event: GitSessionEventFace) => void): unknown
  on(event: 'session/disposed', listener: (session: GitSessionFace) => void): unknown
}

/**
 * 宿主 sessions 服务最小切片（core/session 的 live 会话表投影——`sessions.get(id)`
 * 只覆盖 live，计划 v3 §1.2 实读）。`activeWorkspaces()` 的活跃过滤与
 * `workspaceOfSession()` 的 live 校验消费。
 */
export interface GitSessionsFace {
  get(id: string): GitSessionFace | undefined
}

/**
 * 宿主 workingDirectory 服务最小切片（session/working-directory 的 `get(session)`
 * ——返回「投影值 ?? defaultDirectory」恒字符串，计划 v3 §1.2/§3.1 实读）。
 * `workspaceOfSession()` 的权威目录源；缺席（未挂载/形状不符）⇒ 回退 `live.header.cwd`。
 */
export interface GitWorkingDirectoryFace {
  get(session: GitSessionFace): string | undefined
}

/**
 * WorkspaceResolver 的宿主查询面：事件监听（GitSessionEventHost）+ sessions /
 * workingDirectory 两个**可选切片**的现读通道（`ctx.get(key)`——readFsFace/
 * readWorkspaceChangesFace 同款先例，绝不进 static inject）。切片在调用点逐次
 * 现读（fiber 时序跟随），缺席/形状不符 ⇒ 降级（header.cwd 回退 / 不过滤）。
 */
export interface GitWorkspaceQueryHost extends GitSessionEventHost {
  get(key: string): unknown
}

/**
 * workspace-changes/index.ts:59-62 的资格判定（照抄语义）：子代理来源或
 * 被委托回合（delegationDepth > 0）不产生工作区；无 cwd 同样跳过。
 */
export function eligibleSessionCwd(header: GitSessionHeaderFace): string | undefined {
  const { cwd, origin, delegationDepth } = header
  if (origin === 'subagent' || (delegationDepth ?? 0) > 0) return undefined
  return typeof cwd === 'string' && cwd.length > 0 ? cwd : undefined
}

/**
 * 工作区解析器：记忆最近顶层会话 cwd（构造时若给了宿主面则自挂 session/event），
 * 按优先级给出跑 git 的目录；解析不出即抛 git/session-workspace-unresolved。
 *
 * 0.4.1 Phase 0 fail-closed 扩面（计划 v3 §4 条目 1——0.5.0 随 ScopeResolver 收口，
 * 本类整体删除）：per-session 目录记忆（turn/start 写入、session/disposed 删除）+
 * `activeWorkspaces()`（写守卫的歧义判据）+ `workspaceOfSession()`（agent 工具/
 * 自动化的会话目录解析——0.4.1 只认 live 会话，无持久化回退）。
 */
export class WorkspaceResolver {
  /** 最近一个顶层会话回合的工作目录（undefined = 尚未观察到）。 */
  private sessionCwd: string | undefined
  /**
   * sessionId → cwd 记忆（turn/start 写入、session/disposed 删除——计划 §4 条目 1）。
   * activeWorkspaces() 的活跃集半：计算时再用 sessions face 过滤「已不在 live 表」
   * 的条目（disposed 事件迟到兜底）。写入资格 = eligibleSessionCwd（子代理/委托/
   * 无 cwd 跳过——记录器同口径）。
   */
  private readonly sessionCwds = new Map<string, string>()
  /** 宿主上下文面（构造项存字段——sessions/workingDirectory 切片在调用点现读，非构造期快照）。 */
  private readonly host: GitWorkspaceQueryHost | undefined

  constructor(
    /** Config.workspaceOverride；空串 = 自动（session → 未解析）。 */
    private readonly override: string,
    /** 宿主上下文面；提供时注册 session/event 记忆 + session/disposed 清理（监听随宿主 fiber 清理）。 */
    host?: GitWorkspaceQueryHost,
  ) {
    this.host = host
    host?.on('session/event', (session, event) => { this.observe(session, event) })
    host?.on('session/disposed', (session) => {
      const id = session?.id
      if (typeof id === 'string') this.sessionCwds.delete(id)
    })
  }

  /** session/event 处理：只在 turn/start 记忆顶层会话 cwd（workspace-changes :84-87 时机）。 */
  observe(session: GitSessionFace, event: GitSessionEventFace): void {
    if (event.type !== 'turn/start') return
    const cwd = eligibleSessionCwd(session.header)
    const id = session?.id
    if (cwd !== undefined) {
      this.sessionCwd = cwd
      if (typeof id === 'string' && id !== '') this.sessionCwds.set(id, cwd)
    }
  }

  /** 测试/调试视图：当前记忆的会话 cwd。 */
  get observedSessionCwd(): string | undefined {
    return this.sessionCwd
  }

  /** Config.workspaceOverride 原样（空串 = 自动）——index.ts 写守卫与 autoFetch 门消费。 */
  get overrideConfig(): string {
    return this.override
  }

  /**
   * 活跃会话的不同工作目录集合（0.4.1 写守卫歧义判据——计划 §4 条目 1/3）：
   * 遍历 turn/start 记忆，过滤 `sessions.get(id) !== undefined`（live 会话才计入；
   * sessions face 缺席时不过滤——保守，宁可误拒不误放），按目录去重后返回。
   * `size <= 1` = 单会话/同目录多会话 ⇒ 写不歧义。
   */
  activeWorkspaces(): ReadonlySet<string> {
    const sessions = this.readSessionsFace()
    const directories = new Set<string>()
    for (const [id, cwd] of this.sessionCwds) {
      if (sessions !== undefined && sessions.get(id) === undefined) continue
      directories.add(cwd)
    }
    return directories
  }

  /**
   * 解析一个会话的当前工作目录（0.4.1 fail-closed 口径——计划 §4 条目 1）：
   * live 会话（sessions face 命中）⇒ `workingDirectory.get(live)`（服务在场的权威源）
   * ?? `live.header.cwd`（服务缺席回退）；live 缺席/无目录/目录已消失 ⇒
   * `git/scope-unavailable`（details.sessionId——**不做持久化回退**，归档会话 0.5.0 再解）。
   * 返回 realpath 规范化目录（与 {@link resolve} 的 root 同形——agent 工具/自动化
   * 的比对消费方要求两侧可比）。
   */
  async workspaceOfSession(sessionId: string): Promise<string> {
    const sessions = this.readSessionsFace()
    const live = sessions?.get(sessionId)
    if (live === undefined) {
      throw workspaceScopeUnavailable(
        `session is not live (0.4.1 resolves live sessions only; no persistence fallback): ${sessionId}`,
        sessionId,
      )
    }
    let cwd: string | undefined
    const workingDirectory = this.readWorkingDirectoryFace()
    if (workingDirectory !== undefined) {
      try {
        const projected = workingDirectory.get(live)
        if (typeof projected === 'string' && projected !== '') cwd = projected
      } catch {
        // 服务读失败按缺席处理——回退 header.cwd（不炸工具调用链）。
      }
    }
    if (cwd === undefined) {
      const headerCwd = live.header.cwd
      if (typeof headerCwd === 'string' && headerCwd !== '') cwd = headerCwd
    }
    if (cwd === undefined) {
      throw workspaceScopeUnavailable(
        `session has no working directory (workingDirectory face absent and header.cwd empty): ${sessionId}`,
        sessionId,
      )
    }
    try {
      return await realpath(cwd)
    } catch (cause) {
      throw workspaceScopeUnavailable(
        `session workspace no longer exists: ${cwd} (${cause instanceof Error ? cause.message : String(cause)})`,
        sessionId,
      )
    }
  }

  /**
   * 宿主 sessions 切片的逐次现读（可选切片纪律——readWorkspaceChangesFace 先例）：
   * 缺席/形状不符 ⇒ undefined（activeWorkspaces 不过滤、workspaceOfSession 按 live
   * 缺席拒绝）。cordis ctx.get 的 strict 语义（未激活即抛）由 try/catch 吸收。
   */
  private readSessionsFace(): GitSessionsFace | undefined {
    try {
      const candidate = this.host?.get('sessions')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitSessionsFace>
      return typeof face.get === 'function' ? (candidate as GitSessionsFace) : undefined
    } catch {
      return undefined
    }
  }

  /** 宿主 workingDirectory 切片的逐次现读（readSessionsFace 同款纪律）。 */
  private readWorkingDirectoryFace(): GitWorkingDirectoryFace | undefined {
    try {
      const candidate = this.host?.get('workingDirectory')
      if (typeof candidate !== 'object' || candidate === null) return undefined
      const face = candidate as Partial<GitWorkingDirectoryFace>
      return typeof face.get === 'function' ? (candidate as GitWorkingDirectoryFace) : undefined
    } catch {
      return undefined
    }
  }

  /** 解析跑 git 的目录；失败抛 git/session-workspace-unresolved（消息区分来源）。 */
  async resolve(): Promise<GitWorkspaceResolution> {
    if (this.override !== '') {
      try {
        return { root: await realpath(this.override), source: 'workspace-override' }
      } catch (cause) {
        throw workspaceUnresolved(
          `workspaceOverride does not resolve to a directory: ${this.override}`
          + ` (${cause instanceof Error ? cause.message : String(cause)})`,
        )
      }
    }
    if (this.sessionCwd !== undefined) {
      try {
        return { root: await realpath(this.sessionCwd), source: 'session' }
      } catch {
        // 会话目录已消失：按未解析处理（回落路径是重新观察下一个回合）。
        throw workspaceUnresolved(`session workspace no longer exists: ${this.sessionCwd}`)
      }
    }
    throw workspaceUnresolved(
      'no session workspace observed (no top-level session turn/start yet) and no workspaceOverride configured',
    )
  }
}

function workspaceUnresolved(message: string): RemoteError {
  return gitError('git/session-workspace-unresolved', message, {})
}

/** git/scope-unavailable 工厂（0.4.1 Phase 0——details.sessionId = 请求解析的会话 id）。 */
function workspaceScopeUnavailable(message: string, sessionId: string): RemoteError {
  return gitError('git/scope-unavailable', message, { sessionId })
}
