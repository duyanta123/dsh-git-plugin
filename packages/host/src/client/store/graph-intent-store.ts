/**
 * dsh-gitkit — 图 tab 跨槽位意图 store（V2 批次二；plan §4.6 对比入口/单文件历史；
 * 0.5.0 意图加 sessionId——计划 v3 §3.7「graphIntent 保持全局，但意图加 sessionId
 * 字段，图 tab 忽略非本会话意图（多窗口防串）」）。
 *
 * **范式 A**：裸 `createSnapshotStore` observable，工厂函数（模块级句柄禁止——map
 * §3.4）；root 作用域（apply 顶层创建 + ctx.effect 清理）。
 *
 * 动机：header 菜单（`conversation.session.header.utilities` 槽）与变更面板
 * （changes tab）要驱动**图 tab 内的模式切换**（分支对比 / path 模式），而图 tab 的
 * UI 态 store 是槽位作用域（范式 B，按「注册项 × 会话」铸实例）——两个拉起方够不到。
 * 跨槽位通道 = 本 root 作用域意图 store：拉起方 `request()`（同时 openResource 打开
 * 图 tab），图 tab 订阅并在消费后 `consumeSession(ownSessionId)` 清除本会话的槽。
 * nonce 单调递增——同一意图重复 request（如再点一次同一分支对比）也能再次触发消费方。
 *
 * **sessionId 判别（0.5.0）**：意图携带拉起方会话 id，**按会话分槽存放**——图 tab 只
 * 消费与本 tab 会话一致的意图（`intentForSession`），其余会话的意图原样保留（留给
 * 对应 tab）且不 consume——keepMounted 多 tab 场景（A/B 两会话各开一个图 tab）下先
 * 挂载的 tab 不再抢走别人的意图，同会话后投的意图也不会被别的会话顶掉（评审修复：
 * 单槽会让「A 未消费 + B 后投」静默丢 A 的意图，`consume` 也会连带清掉别人的）。
 *
 * 请求只是**意图**：compare 的可用性闸（当前分支在场）与 path 的合法性由消费方
 * （GitGraphTab / git-compare-store / git-graph-store）各自承担。
 */

import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** 一条图 tab 模式意图（sessionId = 拉起方会话——0.5.0 起判别半）。 */
export type GraphIntent =
  | { kind: 'compare'; base: string; sessionId: string }
  | { kind: 'path'; path: string; sessionId: string }

/** store 快照（requests = 待消费意图，按拉起方会话分槽；nonce 防同形意图不触发）。 */
export interface GraphIntentState {
  requests: Record<string, GraphIntent & { nonce: number }>
}

/**
 * 意图归属判定（纯函数；0.5.0 sessionId 判别半）：`requests[sessionId]` 在场 ⇒ 返回
 * 去掉 nonce 的意图本体；本会话无待消费意图 ⇒ null（调用方不得 consume——其余会话的
 * 意图原样留给它们的图 tab）。nonce 是触发面的幂等键，留在 store 快照里供 effect 依赖
 * 比较，不随意图本体下发。
 * @param state - 意图 store 的当前快照。
 * @param sessionId - 消费方（图 tab）自己的会话 id。
 * @returns 本会话的意图本体；本会话无待消费意图 ⇒ null。
 */
export function intentForSession(state: GraphIntentState, sessionId: string): GraphIntent | null {
  const request = state.requests[sessionId]
  if (request === undefined) return null
  const { nonce: _nonce, ...intent } = request
  return intent
}

/** 图 tab 意图通道（store + 命令面）。 */
export interface GraphIntentStore {
  readonly store: SnapshotStore<GraphIntentState>
  /** 投递一条意图（覆盖**本会话**未消费的旧意图——同会话最后点击胜出；别的会话不受影响）。 */
  request(intent: GraphIntent): void
  /** 消费完成（图 tab 侧；只清本会话的槽，其余会话的意图原样保留）。 */
  consumeSession(sessionId: string): void
  /** 清空全部待消费意图（connection/reset）。 */
  consume(): void
}

/** 创建意图通道（工厂——模块级句柄禁止，map §3.4）。 */
export function createGraphIntentStore(): GraphIntentStore {
  const store = createSnapshotStore<GraphIntentState>({ requests: {} })
  let nonce = 0
  return {
    store,
    request(intent) {
      nonce += 1
      store.update((draft) => {
        draft.requests[intent.sessionId] = { ...intent, nonce }
      })
    },
    consumeSession(sessionId) {
      store.update((draft) => {
        delete draft.requests[sessionId]
      })
    },
    consume() {
      store.update((draft) => {
        draft.requests = {}
      })
    },
  }
}
