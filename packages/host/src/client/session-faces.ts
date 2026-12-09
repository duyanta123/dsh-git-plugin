/**
 * dsh-gitkit — 三挂载点的 inject 面装配（0.5.0 提交序列 7；计划 v3 §3.7）。
 *
 * **为什么独立成模块**：会话池化后 inject 面不再承载 store 实例（inject 结果按
 * (entry × 会话绑定) 缓存——session-pool.ts 文件头框架事实），只剩三类**稳定对象**：
 * 会话池访问器、根级意图通道、导航闭包。本模块是这些闭包的唯一铸造点——「地址铸造
 * 在纯函数（addresses.ts）、会话坐标来自 inject 首参或 contentId、openResource 由
 * apply 半注入」的纪律落在这里，接线（会话域地址、意图携带 sessionId）由
 * tests/session-pool.spec 以记录桩直接断言，不依赖 DOM 渲染。
 *
 * **三挂载点**（计划 v3 §3.7）：
 *  - header：inject 首参 = 框架解析的 sessionId（`conversation.session.header.utilities`
 *    是 session 槽——首参恒在）；
 *  - 提交图 tab：inject 首参 = sessionId。旧静态地址（`GIT_GRAPH_ADDRESS`，0.4.x 只读
 *    兼容）打开的 tab 同样走这里——tab body 的会话坐标来自 inject 首参而非 contentId，
 *    故旧地址打开后渲染的是本会话的图（R5：功能不缺失）；
 *  - 变更审查 tab：inject 首参 = sessionId（评审修复：body 的会话坐标**恒取 inject
 *    首参**，不再从 tab.contentId 解析——`openResource` 把地址放进**当前在屏会话**的
 *    面板（service.ts:397-400），地址尾段可指向别的会话，若以它为池键，别的会话的
 *    状态会渲染进本面板、写动作会落到别的仓库；地址尾段只作 tab 身份）。跨槽位的
 *    「文件历史」动作由本闭包绑定本会话 id。
 *
 * **意图判别**：`graphIntent` 保持全局（root 作用域单例，计划 v3 §3.7），意图体携带
 * 拉起方会话 id 并按会话分槽；图 tab 只消费与本 tab 会话一致的意图（多窗口防串——
 * 别人的意图既不被抢走，也不被本 tab 的消费清掉）。
 */

import { gitChangesAddress, gitGraphAddress } from './addresses.js'
import type { SessionPool } from './session-pool.js'
import type { GraphIntentStore } from './store/graph-intent-store.js'

/** 右栏导航（apply 半以 `ctx.sidebarRight.openResource` 注入；测试以记录桩替代）。 */
export interface GitNavigator {
  openResource(address: string): void
}

/** 面装配的稳定依赖（apply 闭包内一次铸就——inject 结果可安全缓存）。 */
export interface SessionFaceDeps {
  pool: SessionPool
  graphIntent: GraphIntentStore
  navigator: GitNavigator
}

/** header 按钮（C1）的 inject 面（首参 = 框架解析的 sessionId）。 */
export interface GitHeaderInjected {
  /** 归属会话（绑定条 tooltip 的会话短码 + 会话池取用键）。 */
  sessionId: string
  /** 会话池（组件 useEffect 内 acquire/release）。 */
  pool: SessionPool
  /** 打开本会话的变更面板（会话域地址）。 */
  openChangesPanel(): void
  /** 打开本会话的提交图 tab（会话域地址——0.5.0 起不再用静态地址）。 */
  openGraphPanel(): void
  /**
   * 打开本会话图 tab 的分支对比面板（V2 批次二 [36]；plan §4.6「分支选择器内『与当前
   * 分支比较』→ 图 tab 内对比面板」）。跨槽位通道：意图（携带本会话 id）投
   * graph-intent-store + 会话域地址打开图 tab。
   */
  openComparePanel(base: string): void
}

/** 提交图 tab body 的 inject 面（首参 = 框架解析的 sessionId）。 */
export interface GraphInjected {
  /** 归属会话（会话池取用键 + 意图判别半）。 */
  sessionId: string
  /** 会话池（组件 useEffect 内 acquire/release）。 */
  pool: SessionPool
  /** 跨槽位意图通道（V2 批次二：header 对比入口 / changes 文件历史 → 本 tab 模式）。 */
  graphIntent: GraphIntentStore
  /**
   * 打开本会话的变更面板——WIP 节点点击意图（[38]）与 merge-conflict 错误面板的
   * 「解决冲突…」跨槽路由（V3 批次一）共用；会话域地址由本闭包铸造。
   */
  openChanges(): void
}

/** 变更审查 tab body 的 inject 面（首参 = 框架解析的 sessionId）。 */
export interface ChangesInjected {
  /** 归属会话（会话池取用键 + 绑定条/时间线的会话坐标）。 */
  sessionId: string
  /** 会话池（组件 useEffect 内 acquire/release，键 = inject 首参的 sessionId）。 */
  pool: SessionPool
  /**
   * 文件历史动作（[60]；跨 tab 意图 → 图 tab path 模式 + 会话域地址打开图 tab）。
   * 会话坐标由本闭包绑定（inject 首参）——意图判别与地址铸造都以它为准。
   */
  openFileHistory(path: string): void
}

/**
 * 会话版导航闭包对（header 面、命令面板/快捷键共用）：变更面板与提交图都是会话域
 * 地址——**无会话无从打开**（调用方负责会话在场判定）。
 */
export function sessionNavigation(deps: Pick<SessionFaceDeps, 'navigator'>): {
  changes(sessionId: string): void
  graph(sessionId: string): void
} {
  return {
    changes: (sessionId) => { deps.navigator.openResource(gitChangesAddress(sessionId)) },
    graph: (sessionId) => { deps.navigator.openResource(gitGraphAddress(sessionId)) },
  }
}

/** 铸 header 按钮的 inject 面（sessionId = inject 工厂首参）。 */
export function headerFace(deps: SessionFaceDeps, sessionId: string): GitHeaderInjected {
  const nav = sessionNavigation(deps)
  return {
    sessionId,
    pool: deps.pool,
    openChangesPanel: () => { nav.changes(sessionId) },
    openGraphPanel: () => { nav.graph(sessionId) },
    openComparePanel: (base) => {
      deps.graphIntent.request({ kind: 'compare', base, sessionId })
      nav.graph(sessionId)
    },
  }
}

/** 铸提交图 tab body 的 inject 面（sessionId = inject 工厂首参）。 */
export function graphFace(deps: SessionFaceDeps, sessionId: string): GraphInjected {
  const nav = sessionNavigation(deps)
  return {
    sessionId,
    pool: deps.pool,
    graphIntent: deps.graphIntent,
    openChanges: () => { nav.changes(sessionId) },
  }
}

/** 铸变更审查 tab body 的 inject 面（sessionId = inject 工厂首参——见 {@link ChangesInjected}）。 */
export function changesFace(deps: SessionFaceDeps, sessionId: string): ChangesInjected {
  const nav = sessionNavigation(deps)
  return {
    sessionId,
    pool: deps.pool,
    openFileHistory: (path) => {
      deps.graphIntent.request({ kind: 'path', path, sessionId })
      nav.graph(sessionId)
    },
  }
}
