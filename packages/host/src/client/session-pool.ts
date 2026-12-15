/**
 * dsh-gitkit — 客户端会话池（0.5.0 提交序列 7；计划 v3 §3.7 的 SessionStores 池）。
 *
 * **动机（计划 v3 §3.7）**：0.4.x 的状态源/6 store/4 动作面是 apply 顶层 root 单例
 * ——多会话（多窗口 / 归档恢复 / fork）共用一份数据缓存，`followStatus` 也只有一条
 * 全局流。0.5.0 wire 层改为 50 个 scope 首参方法（wire 传 `gitRepoScopeId` =
 * sessionId）后，client 侧随之**每会话一份**：状态源开本会话分片流，6 store 与
 * 4 动作面闭包持 sessionId，同 HEAD oid 的两仓由独立 store 天然隔离（A7）。
 *
 * **生命周期与框架事实（本实现的挂接依据，dsh 树实读）**：
 *  - slot inject 结果按 (entry × session scope binding) 缓存——
 *    `packages/client/ui-renderer/src/client/scoped-slots.tsx:189`
 *    `sessionInjectCache = WeakMap<StoredEntry, WeakMap<StandardSourceBinding, …>>`、
 *    `:287-299` `cachedSessionInject`（「cache lifetime rides the same axes as the
 *    values it memoizes」）。因此 inject 面只承载**缓存安全的稳定对象**（池访问器、
 *    根级意图 store、导航闭包），绝不捕获会话 store 实例——否则 tab 关闭/重开或
 *    隐藏/重显（keepMounted:false 的 body 随 DockLayout 卸载——
 *    `ui-sidebar-right/src/client/shell/SidebarRight.tsx:194/371`）会用缓存的旧 inject
 *    面配对已 dispose 的新池条目。
 *  - 右栏逐会话成树：`shell/RightbarRoot.tsx:22-37` 每个 session view 一个
 *    `SessionView`（`key={view.sessionId}` + `SessionProvider` 包裹 + `hidden`）——
 *    一个 tab body 实例终生绑定一个会话，多会话面板可同时挂载（各自的条目/流互不
 *    干扰）。
 *  - 于是 acquire/release 落在**组件 useEffect（依赖 sessionId）**——计划 v3 §3.7
 *    「三者在 useEffect 里 acquire/release（依赖 sessionId）」：挂载 acquire（refs++
 *    ，首次创建状态源 + 6 store + 4 动作面并开流），卸载/换会话 release（refs 归零
 *    ⇒ dispose：关流、退订、条目出池）。三挂载点 = header inject 首参、graph tab
 *    inject 首参、changes tab 从 contentId 解析（组件侧解析，inject 面无需加参）。
 *  - **connection/reset 清池 = 逐条目 reset**（不 dispose 不出池）：keepMounted 的
 *    图 tab 与缓存 inject 面仍持有条目内 store 句柄，dispose 会把它们变成死引用；
 *    reset 保留对象身份、清数据并重订流——与 0.4.x 根级 store 的 reset 语义逐项
 *    同构。条目出池只发生在 release 归零（组件面）与插件清理（disposeAll）。
 *  - **dispose 是终结**（评审修复，计划 v3 §9 R4「会话池泄漏/重复流」）：条目归零
 *    后，在途写操作的收尾（git-changes-store 的 `status.refresh()` 在 `await call()`
 *    之后）与组件闭包的迟到调用（init / patch / switchBranch）仍可能落地——状态源
 *    dispose 置终结位，之后 start / refresh / reset 一律 no-op；否则重开的流不在池
 *    的掌握之内（resetAll / disposeAll 都够不到——僵尸流 + host 侧该会话分片的轮询
 *    与 watcher 常驻到 connection/reset）。在途的开流由代际比对兜住（迟到的句柄立即
 *    dispose）；重新 acquire 铸的是新实例，旧实例不可复活。
 *
 * **mount 失败投影（P3-8 的池化等价）**：0.4.x 的 mount reject 投影落在唯一的 root
 * 状态源上——每个消费方都看得见。池化后条目可晚于失败创建，故 `projectAll` 记住
 * 失败原因：之后新建的条目开流后立即落同一错误面；`resetAll` 重订后重投影（重开的流
 * 会挂在 rpc 的 ready 门上，错误面不得因 connection/reset 丢失）。mount 重试成功后
 * `clearProjection()` 清除这份记忆（评审修复：一次瞬时失败不得永久污染此后新建的
 * 条目与每一次 reset——投影只覆盖「mount 仍未成」的窗口）。
 *
 * **React 订阅纪律**：`useSessionStoresState` 以 useState 承载条目（store 实例切换 =
 * 对象身份变化），`useSessionState` 以 `useSyncExternalStore` 直连条目内 store
 * （subscribe/getSnapshot 闭包随 store 身份重建——uSES 换源即重订）。acquire 只发生在
 * effect 里（渲染期无副作用——StrictMode 双调用与并发渲染下不泄漏引用）；首帧在
 * effect 落地前，条目已在池中（如 header 持有的同会话条目）则经只读 `peek` 直接
 * 取用（无「检查中」闪帧；`renderToStaticMarkup` 亦可渲染组件体），否则为 pending，
 * 消费方渲染检查态空帧。池终结（disposeAll）经 `isDisposed`/`subscribe` 走同一条 uSES
 * 通道 ⇒ 挂载点落 `disposed` 错误帧，不再返回已 dispose 的死条目（UI 批次 C1）。
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { GitRpcFace } from './remote/mount.js'
import { createGitAdminFace } from './admin-face.js'
import type { GitAdminFace } from './admin-face.js'
import { createChangesOpsFace } from './changes-ops-face.js'
import type { GitChangesOpsFace } from './changes-ops-face.js'
import { createCommitDialogFace } from './commit-dialog-face.js'
import type { GitCommitDialogFace } from './commit-dialog-face.js'
import { createGitPrFace } from './pr-face.js'
import type { GitPrFace } from './pr-face.js'
import { createCheckpointStore } from './store/checkpoint-store.js'
import type { GitCheckpointStore } from './store/checkpoint-store.js'
import { createGitBlameStore } from './store/git-blame-store.js'
import type { GitBlameStore } from './store/git-blame-store.js'
import { createGitChangesStore } from './store/git-changes-store.js'
import type { GitChangesStore } from './store/git-changes-store.js'
import { createGitCompareStore } from './store/git-compare-store.js'
import type { GitCompareStore } from './store/git-compare-store.js'
import { createGitGraphStore } from './store/git-graph-store.js'
import type { GitGraphStore } from './store/git-graph-store.js'
import { createGitStatusSource } from './store/git-status-source.js'
import type { GitStatusSource } from './store/git-status-source.js'

/** 一个会话的完整客户端数据面（计划 v3 §3.7 SessionStores 草图原样落地）。 */
export interface SessionStores {
  /** 归属会话（wire 判别半——全部 scope 方法首参与流分片键）。 */
  readonly sessionId: string
  /** 工作区状态源（本会话 followStatus 分片流的消费体）。 */
  readonly source: GitStatusSource
  /** 变更面板数据缓存（diff 缓存 + 写操作错误态）。 */
  readonly changes: GitChangesStore
  /** 提交图数据缓存（log 窗口 + refs + 详情 + 过滤态）。 */
  readonly graph: GitGraphStore
  /** 分支对比面板数据缓存。 */
  readonly compare: GitCompareStore
  /** blame 分片缓存。 */
  readonly blame: GitBlameStore
  /** 检查点/归因数据缓存（timeline/attribution/diff 槽）。 */
  readonly checkpoint: GitCheckpointStore
  /** 提交对话框业务面（闭包持 sessionId）。 */
  readonly commitDialog: GitCommitDialogFace
  /** 管理面业务面（闭包持 sessionId；观测两方法豁免不吃 scope）。 */
  readonly admin: GitAdminFace
  /** 变更面板动作面（闭包持 sessionId）。 */
  readonly changesOps: GitChangesOpsFace
  /** PR 业务面（闭包持 sessionId）。 */
  readonly pr: GitPrFace
  /** 引用计数（池内部簿记；acquire 递增 / release 递减——归零 dispose）。 */
  refs: number
}

/** 会话池访问面（inject 面承载的缓存安全子集——组件 useEffect 消费）。 */
export interface SessionPool {
  /** 取用一条会话数据面（首次创建并开流；已存在则引用计数 +1）。 */
  acquire(sessionId: string): SessionStores
  /**
   * 归还一条**已 acquire 的条目**（引用计数 -1；归零 ⇒ dispose：关流、退订、条目出池）。
   * 按**条目身份**判别：条目已不在池中（重复归还、disposeAll 之后、或池里已换成同会话
   * 的新条目）⇒ no-op——迟到的组件 cleanup 绝不递减别人的条目（评审修复）。
   */
  release(entry: SessionStores): void
  /**
   * 只读窥视（不计数、不创建、无副作用）：条目在池中 ⇒ 返回之，否则 undefined。
   * 供 `useSessionStores` 渲染期首帧取用——条目已被别的挂载点持有（header 常驻）
   * 时免去一帧检查态空帧。
   */
  peek(sessionId: string): SessionStores | undefined
  /** connection/reset：逐条目 reset（对象身份保稳——见文件头框架事实）。 */
  resetAll(): void
  /**
   * 0.5.0 迭代：对池内全部条目发 R5 manual 刷新（窗口重新聚焦 / 页面恢复可见时
   * 由 apply 半调用；流未开的条目由状态源自行重开——不会创建新条目或新流）。
   */
  refreshAll(): void
  /** 插件清理（ctx.effect 清理半）：dispose 全部条目并清池。 */
  disposeAll(): void
  /**
   * 池是否已终结（`disposeAll` 之后恒真——条目全部 dispose，界面不得再渲染死条目）。
   * 挂载点的 effect 依赖 `[key, pool]` 不变 ⇒ 不会重新 acquire；没有这条读数，
   * 组件会继续返回已 dispose 的条目（流已关、start/refresh/reset 全 no-op）——
   * 界面冻结且无错误态。
   */
  isDisposed(): boolean
  /**
   * 池变更订阅（UI 批次 C1 的最小面）：`disposeAll` 终结时通知一次；返回退订函数。
   * 消费方 = `useSessionStoresState`（经 `useSyncExternalStore`）。
   */
  subscribe(listener: () => void): () => void
  /**
   * mount reject 的状态面投影（P3-8 会话化：广播到全部池条目，并记忆失败原因——
   * 之后新建的条目与 resetAll 重订后同样落此错误面）。
   */
  projectAll(cause: unknown): void
  /**
   * mount 重试成功：清除记忆的失败投影——此后新建的条目与 `resetAll` 不再落错误面
   * （投影只覆盖「mount 仍未成」的窗口；已成之后各条目的失败由自己的开流错误面承载）。
   */
  clearProjection(): void
}

/** 池装配钩子：任一状态源开流失败（载波/命名空间缺席）→ apply 半触发 mount 重试。 */
export interface SessionPoolHooks {
  onOpenFailed(cause: unknown): void
}

/** 创建会话池（工厂——模块级句柄禁止，map §3.4；apply 闭包内一实例）。 */
export function createSessionPool(rpc: GitRpcFace, hooks: SessionPoolHooks): SessionPool {
  const pool = new Map<string, SessionStores>()
  /** 最近一次 mount 失败的原因（null = 无在效投影）。 */
  let projection: { cause: unknown } | null = null
  /** 池终结标记（disposeAll 置位；见 SessionPool.isDisposed）。 */
  let disposed = false
  /** 池变更订阅者（disposeAll 终结时通知）。 */
  const listeners = new Set<() => void>()

  /** 铸一条会话数据面：状态源（本会话分片流）+ 6 store（rpc 面按 sessionId 绑定
   *  ——store 内部消费面保持会话无关形状，绑定在本闭包完成）+ 4 动作面。 */
  function createEntry(sessionId: string): SessionStores {
    const source = createGitStatusSource(rpc, sessionId, { onOpenFailed: (cause) => { hooks.onOpenFailed(cause) } })
    // 开首代流（rpc 客户端内建 ready 门——mount 完成前调用自然等待，无竞态）。
    source.start()
    // mount 已失败后新建的条目同样落错误面（0.4.x 单例语义的池化等价——见文件头）。
    if (projection !== null) source.projectUnavailable(projection.cause)
    const changes = createGitChangesStore({
      diff: (scope, path) => rpc.diff(sessionId, scope, path),
      stage: (paths) => rpc.stage(sessionId, [...paths]),
      unstage: (paths) => rpc.unstage(sessionId, [...paths]),
      discard: (options) => rpc.discard(sessionId, options),
    }, source)
    const graph = createGitGraphStore({
      log: (options) => rpc.log(sessionId, options),
      refs: () => rpc.refs(sessionId),
      getCommitDetail: (options) => rpc.getCommitDetail(sessionId, options),
    }, source)
    const compare = createGitCompareStore({
      compareBranches: (options) => rpc.compareBranches(sessionId, options),
    }, source)
    const blame = createGitBlameStore({
      blame: (options) => rpc.blame(sessionId, options),
    })
    const checkpoint = createCheckpointStore({
      checkpointList: (limit) => rpc.checkpointList(limit),
      // checkpointDiff 不吃 scope（host 豁免面）；sessionId 走 options 判别半
      // （多会话 seq 碰撞防歧义——批次四评审收口，消费方随行）。
      checkpointDiff: (options) => rpc.checkpointDiff(options),
      attributionGet: () => rpc.attributionGet(sessionId),
    }, source)
    return {
      sessionId,
      source,
      changes,
      graph,
      compare,
      blame,
      checkpoint,
      commitDialog: createCommitDialogFace(rpc, sessionId),
      admin: createGitAdminFace(rpc, sessionId),
      changesOps: createChangesOpsFace(rpc, sessionId),
      pr: createGitPrFace(rpc, sessionId),
      refs: 0,
    }
  }

  /** 归零 dispose：关流（source）+ 退订状态订阅（changes/graph/checkpoint）。
   *  blame/compare 无订阅面（范式 A 无 disposer——各自文件头纪律）。 */
  function disposeEntry(entry: SessionStores): void {
    entry.source.dispose()
    entry.changes.dispose()
    entry.graph.dispose()
    entry.checkpoint.dispose()
  }

  return {
    acquire(sessionId) {
      const existing = pool.get(sessionId)
      if (existing !== undefined) {
        existing.refs += 1
        return existing
      }
      const entry = createEntry(sessionId)
      entry.refs = 1
      pool.set(sessionId, entry)
      return entry
    },
    release(entry) {
      // 身份判别（评审修复）：只有仍是池中当前条目的归还才计数——disposeAll 清池后
      // 组件重 acquire 铸出的新条目，不得被旧组件的迟到 cleanup 递减到归零。
      if (pool.get(entry.sessionId) !== entry) return
      entry.refs -= 1
      if (entry.refs > 0) return
      pool.delete(entry.sessionId)
      disposeEntry(entry)
    },
    peek(sessionId) {
      return pool.get(sessionId)
    },
    resetAll() {
      for (const entry of pool.values()) {
        entry.source.reset()
        entry.changes.reset()
        entry.graph.reset()
        entry.compare.reset()
        entry.blame.reset()
        entry.checkpoint.reset()
      }
      // mount 未成的投影不因 connection/reset 丢失：reset 清掉了 statusError，而重开的
      // 流会挂在 rpc 的 ready 门上——错误面（含重试入口）必须保稳。
      if (projection !== null) {
        for (const entry of pool.values()) entry.source.projectUnavailable(projection.cause)
      }
    },
    refreshAll() {
      for (const entry of pool.values()) entry.source.refresh()
    },
    disposeAll() {
      for (const entry of pool.values()) disposeEntry(entry)
      pool.clear()
      disposed = true
      for (const listener of [...listeners]) listener()
    },
    isDisposed() {
      return disposed
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    projectAll(cause) {
      projection = { cause }
      for (const entry of pool.values()) entry.source.projectUnavailable(cause)
    },
    clearProjection() {
      projection = null
    },
  }
}

/**
 * 会话钩子的返回面（UI 批次 C1）：三态（无会话坐标 / 条目未落地 / 条目就绪）+ 池终结。
 */
export type SessionStoresState =
  | { readonly kind: 'no-session' }
  | { readonly kind: 'pending' }
  | { readonly kind: 'ready'; readonly stores: SessionStores }
  | { readonly kind: 'disposed' }

/** 非 ready 三态的稳定常量（消费方按 kind 分支，不依赖对象身份）。 */
const NO_SESSION: SessionStoresState = { kind: 'no-session' }
const PENDING: SessionStoresState = { kind: 'pending' }
const DISPOSED: SessionStoresState = { kind: 'disposed' }

/**
 * 组件侧会话条目订阅（三挂载点共用；计划 v3 §3.7「useEffect 里 acquire/release，
 * 依赖 sessionId」）：挂载 acquire（refs++）、卸载/换会话 release（refs--）。
 *
 * 返回四态：`no-session`（无会话坐标）、`pending`（条目尚未落地——首帧 effect 前、且池中
 * 无同会话条目可 peek）、`ready`（条目就绪且与会话坐标一致）、`disposed`（池已 disposeAll
 * ——条目全 dispose，状态源的 start/refresh/reset 皆 no-op，界面必须落错误态而非继续
 * 渲染死条目）。
 *
 * **无会话坐标的口径**：`null` 与 `''` 同视为无会话坐标——inject 面的 `sessionId`
 * 类型是 `string`（不可空），`''` 是运行期唯一的「无会话」形态，`null` 供组件侧缺省透传。
 */
export function useSessionStoresState(sessionId: string | null, pool: SessionPool): SessionStoresState {
  const key = sessionId !== null && sessionId !== '' ? sessionId : null
  // 初始态只读 peek（无副作用）：同会话条目已在池中 ⇒ 首帧即有数据。
  const [stores, setStores] = useState<SessionStores | null>(() => (key === null ? null : pool.peek(key) ?? null))
  useEffect(() => {
    if (key === null) {
      setStores(null)
      return undefined
    }
    const entry = pool.acquire(key)
    setStores((current) => (current === entry ? current : entry))
    // 归还按条目身份（不是按 key）——见 SessionPool.release：池被清过之后同会话已有
    // 新条目时，本 cleanup 不得递减新条目。
    return () => { pool.release(entry) }
  }, [key, pool])
  // 池终结读数（disposeAll 通知 → uSES 重渲染）：getServerSnapshot 同函数——静态渲染
  // 路径（react-dom/server）经此覆盖组件体。
  const subscribe = useCallback((listener: () => void) => pool.subscribe(listener), [pool])
  const isDisposed = useCallback(() => pool.isDisposed(), [pool])
  const disposed = useSyncExternalStore(subscribe, isDisposed, isDisposed)
  // 无会话坐标先判（没有条目可冻结）；池终结次之（死条目绝不外泄）；再按「会话坐标与
  // 条目一致」判就绪（换会话的过渡帧 ⇒ pending：绝不把旧会话的数据画进新会话的面板）。
  if (key === null) return NO_SESSION
  if (disposed) return DISPOSED
  return stores !== null && stores.sessionId === key ? { kind: 'ready', stores } : PENDING
}

/**
 * 会话条目的薄包装（保留给既有调用方）：仅 `ready` 态返回条目，其余三态 ⇒ null。
 * 三挂载点已改吃 {@link useSessionStoresState}（no-session / disposed 需各自的面）。
 */
export function useSessionStores(sessionId: string | null, pool: SessionPool): SessionStores | null {
  const state = useSessionStoresState(sessionId, pool)
  return state.kind === 'ready' ? state.stores : null
}

/**
 * 条目内单 store 的快照订阅（0.4.x 注入面 hooks 分隔间的组件侧替代——框架
 * `bindInjectSources` 的 uSES 桥同语义，直连裸 observable）：subscribe/getSnapshot
 * 闭包随 store 身份重建（useCallback [store]）——条目被 release 归零后再 acquire
 * 产新实例时，uSES 换源即重订，无死订阅。
 *
 * 第三参 `getServerSnapshot` 必传（React 18 纪律：缺席时服务端渲染/hydration 路径直接
 * 抛 "Missing getServerSnapshot"）：裸 observable 的快照读取同步且纯，与 getSnapshot
 * 同一函数即可——tests/wip-node.spec 的 react-dom/server 静态渲染经此覆盖组件体。
 */
export function useSessionState<T>(store: SnapshotStore<T>): T {
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store])
  const getSnapshot = useCallback(() => store.getSnapshot(), [store])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
