/*!
 * Ported from deepseek-ai/deepseek-harness@ce7073d512 (dsh 树 HEAD，0.2.2-alpha.2)
 *   path: packages/deliverables/workspace-changes/src/index.ts（:60-62 eligible(session)
 *         ——`session.header.cwd` + origin/delegationDepth 资格判定 = 本文件 eligibleSessionCwd）
 * License: MIT — Copyright (c) DeepSeek (dsh 源码树许可；NOTICE.md「来源许可与版本细节」行）
 * Modifications: 2026-10-31 —— Session 类型面用最小结构接口（本包不依赖 @deepseek-ai/dsh-session
 *   类型包）；2026-12-10（0.5.0 收口）——WorkspaceResolver 整类与其 realpath 解析链删除（解析
 *   逻辑全在 scope.ts），本文件只剩会话事件面类型 + 资格判定。
 * SPDX-License-Identifier: MIT
 */

/**
 * dsh-gitkit — 会话事件面最小类型投影（session → header → cwd 的形状面）。
 *
 * 本文件**不做任何解析**：会话 → 仓库目录的解析由 `scope.ts` 的 ScopeResolver 承担
 * （0.5.0 收口，计划 v3 §3.3「删除 WorkspaceResolver」/ §5.1）。这里只剩三样：
 *   1. 本插件感知的最小会话/事件结构接口（宿主 `Session` 与 `session/event` 的投影，
 *      消费方 = automation.ts / session-watch.ts / index.ts）；
 *   2. 宿主事件面切片 `GitSessionEventHost`（`ctx.on('session/event'|'session/disposed')`）；
 *   3. `eligibleSessionCwd`——dsh workspace-changes index.ts:60-62 的资格判定（子代理来源
 *      与被委托回合不产生工作区；无 cwd 同样跳过）。
 *
 * 零运行期依赖纪律：本包不声明 `@deepseek-ai/dsh-session` 依赖，运行时对象由宿主提供
 * （git-runner.ts 的 SubprocessFace 先例）。
 */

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
 * workspace-changes/index.ts:59-62 的资格判定（照抄语义）：子代理来源或
 * 被委托回合（delegationDepth > 0）不产生工作区；无 cwd 同样跳过。
 */
export function eligibleSessionCwd(header: GitSessionHeaderFace): string | undefined {
  const { cwd, origin, delegationDepth } = header
  if (origin === 'subagent' || (delegationDepth ?? 0) > 0) return undefined
  return typeof cwd === 'string' && cwd.length > 0 ? cwd : undefined
}
