/**
 * dsh-gitkit — GitGraphTab：提交图 tab body（本模块 ask §③/④；
 * spec §3.1/§3.3 [清单 31/32/33]，注册 key = 'dsh-plugin.git.graph'、定义侧
 * keepMounted: true——图重算昂贵，隐藏不卸载，map §3.3）。
 *
 * 结构：错误/加载/空态条（unborn ⇒ graph.noCommits [清单 64]；log/refs 错误 ⇒
 * GitErrorNotice + 重试，重试按来源路由——refsError ⇒ refreshRefs，否则 reload）→
 * @tanstack/react-virtual 行虚拟化列表（基线模块直接
 * import——map §3.7，不写 dsh.client.external；estimateSize = 行高 24，overscan 12
 * 照 ui-trajectory 生产参数）→ 选中提交的详情面板（commit-detail-panel，列表
 * 下半区固定高度滚动——虚拟行高恒定，不在行内展开；失败详情可重试，P2）。
 *
 * 分页（workflow ask §③）：滚动触发——可见范围末端进入 total-30 触发
 * `loadMore()`（single-writer 闸在 git-graph-store）；追加页后整表重跑布局
 * （computeGraphLayout 纯函数 useMemo），前缀行 lane 稳定（G2，lane-layout.ts）。
 *
 * **0.5.0 会话池（提交序列 7；计划 v3 §3.7）**：inject 面只带会话坐标 + 会话池访问器 +
 * 跨槽位意图通道 + 导航闭包（inject 结果按 (entry × 会话绑定) 缓存——见 session-pool.ts
 * 头注）。本组件在 useEffect 里向池 acquire/release（依赖 sessionId）；条目落地前渲染
 * 「检查中」空帧。图缓存 / 状态源 / 对比缓存 / 管理面全部取自会话条目（每会话独立
 * store——同 HEAD oid 的两仓天然隔离；图 tab 的会话坐标来自 inject 首参，故旧静态地址
 * 打开的 tab 渲染的也是本会话的图）。跨槽位意图只消费**本会话**的（`intentForSession`
 * 判别，非本会话意图原样保留不 consume——多窗口防串）。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import { timeTravelOptions } from '../admin-view-model.js'
import { computeGraphLayout } from '../graph/lane-layout.js'
import { bucketArrivals, GRAPH_ROW_HEIGHT, GraphLaneSvg } from '../graph/graph-svg.js'
import { detailViewModel, formatCommitDate, graphNoticeRetry, rowRefChips } from '../graph-view-model.js'
import { searchEmptyResult, searchFilterChips } from '../graph-search.js'
import { comparePanelView } from '../graph-compare.js'
// V2 批次四（[8]）：非 git 目录空态引导卡片的纯视图模型（plan §6.6）。
import { initEmptyStateView } from '../init-empty-state.js'
import type { NS } from '../locales.js'
import type { InitResult } from 'dsh-gitkit/types'
import type { GitErrorLike, RemoteResult } from '../remote/mount.js'
import type { GraphInjected } from '../session-faces.js'
import type { SessionStores } from '../session-pool.js'
import { useSessionState, useSessionStoresState } from '../session-pool.js'
import { GRAPH_LOAD_MORE_TAIL } from '../store/git-graph-store.js'
import { intentForSession } from '../store/graph-intent-store.js'
import type { GraphTabStoreHandle } from '../store/graph-tab-store.js'
import { wipNodeViewModel } from '../wip-node.js'
import { useAsyncAction } from '../hooks/useAsyncAction.js'
import { CommitDetailPanel } from './commit-detail-panel.js'
import { GitComparePanel } from './GitComparePanel.js'
import { GitConfirmDialog } from './GitConfirmDialog.js'
import { GitErrorNotice } from './GitErrorNotice.js'
// V2 批次四（[8]）：非 git 目录空态引导卡片（变更 tab 同款 JSX 的共享组件收口）。
import { GitInitCard } from './GitInitCard.js'
import { GitTagCreateDialog } from './GitTagCreateDialog.js'

/** tab body 组合 props（PropsRuntime ⊃ useTabInfo；PropsStore ⊃ useStore/actions）。 */
export type GitGraphTabProps = PropsRuntime<'sidebar.right.pane.tab'>
  & PropsStore<GraphTabStoreHandle>
  & InjectFace<GraphInjected>
  & PropsLocale<typeof NS>

// cherry-pick / revert 的任务形态（泛型签名拆行别名——check-locale 的行级 JSX
// 扫描会把「同一行内 `>`…`<` 相邻」误判成裸文本，AdminTask 同款规避）。
type GraphTaskResult = Promise<RemoteResult<unknown>>
type GraphTask = () => GraphTaskResult

/**
 * 提交图 tab body（注册 key = 'dsh-plugin.git.graph'）：向会话池取用本会话数据面
 * （useEffect 内 acquire/release，依赖 inject 首参的 sessionId），条目就绪后由
 * {@link GitGraphTabBody} 承载业务面；no-session / pending / disposed 三态各落自己的帧
 * （UI 批次 C1）。
 * @param props - 框架组合 props。
 */
export function GitGraphTab(props: GitGraphTabProps): ReactNode {
  const state = useSessionStoresState(props.sessionId, props.pool)
  if (state.kind === 'no-session') {
    // 无会话坐标（null / '' 同口径）：没有会话可取用数据面。
    return <p className='dsh-git-graph__status' data-git-graph-status='no-session'>{props.t('graph.noSession')}</p>
  }
  if (state.kind === 'disposed') {
    // 池终结（disposeAll）：条目已 dispose——落错误帧，不渲染死条目（错误条不走
    // GitErrorNotice：其码域是 host/gateway 过线码，池终结不是过线错误）。
    return (
      <div className='dsh-git-graph__status' data-git-graph-status='disposed'>
        <div className='dsh-git-error-notice' data-git-error-notice='' role='alert'>
          <p className='dsh-git-error-notice__message'>{props.t('graph.disposed')}</p>
        </div>
      </div>
    )
  }
  if (state.kind === 'pending') {
    // 条目落地前的检查态空帧（首帧 effect 前、且池中无同会话条目）。
    return <p className='dsh-git-graph__status' data-git-graph-status='checking'>{props.t('graph.loading')}</p>
  }
  return <GitGraphTabBody {...props} stores={state.stores} />
}

/** 业务体 props（会话条目已就绪——图缓存/状态源/对比缓存/管理面取自 stores）。 */
type GitGraphTabBodyProps = GitGraphTabProps & { stores: SessionStores }

/**
 * 提交图 tab 业务体（会话条目已就绪）。
 * @param props - 框架组合 props + 会话条目。
 */
function GitGraphTabBody(props: GitGraphTabBodyProps): ReactNode {
  const { t, useStore, actions, sessionId, openChanges, graphIntent } = props
  const { graph: graphStore, source, compare: compareStore, admin, changesOps } = props.stores
  // `graph` = 图缓存快照（体内历史命名沿用 0.4.x）；图 store 本体 = graphStore。
  const graph = useSessionState(graphStore.store)
  const status = useSessionState(source.store)
  const intent = useSessionState(graphIntent.store)
  const compareState = useSessionState(compareStore.store)
  // 条目动作闭包（useMemo [条目内 store]——跨渲染稳定，等价 0.4.x inject 面闭包的稳定性：
  // 下方多个 effect 以它们为依赖，逐渲染新建的闭包会让 effect 每帧重跑）。
  const {
    loadMore, reload, refreshRefs, showCommit, initRepository,
    setSearchFilter, setHistoryPath, compareOpen, compareClose, compareRetry, consumeIntent,
  } = useMemo(() => ({
    loadMore: (): void => { void graphStore.loadMore() },
    reload: (): void => { void graphStore.reloadLog() },
    refreshRefs: (): void => { void graphStore.refreshRefs() },
    showCommit: (oid: string, path: string | null): void => { void graphStore.showCommit(oid, path) },
    // [8] 初始化动作（变更动作面的 initRepository 窄化注入——同会话条目）。
    initRepository: (): Promise<RemoteResult<InitResult>> => changesOps.initRepository(),
    setSearchFilter: (query: string, author: string): void => { graphStore.setSearchFilter(query, author) },
    setHistoryPath: (path: string | null): void => { graphStore.setHistoryPath(path) },
    compareOpen: (base: string): void => { void compareStore.open(base) },
    compareClose: (): void => { compareStore.close() },
    compareRetry: (): void => { void compareStore.retry() },
    consumeIntent: (): void => { graphIntent.consumeSession(sessionId) },
  }), [graphStore, compareStore, changesOps, graphIntent, sessionId])
  const selectedOid = useStore((state) => state.selectedOid)
  const detailPath = useStore((state) => state.detailPath)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  // ── V2 批次一 tag chip 菜单（[30]）：删 tag 确认 / 在该提交打标签对话框 + 错误面 ──
  const [tagIntent, setTagIntent] = useState<string | null>(null)
  const [deleteTagAsk, setDeleteTagAsk] = useState<string | null>(null)
  const [adminError, setAdminError] = useState<GitErrorLike | null>(null)
  // ── V2 批次四 [8]：初始化引导卡片的动作态（空态卡片渲染决策 = initEmptyStateView）──
  const [initError, setInitError] = useState<GitErrorLike | null>(null)
  // ── V2 批次二：顶栏搜索草稿（[35]）+ 时间旅行确认意图（[37]）──
  const [queryDraft, setQueryDraft] = useState('')
  const [authorDraft, setAuthorDraft] = useState('')
  const [travelAsk, setTravelAsk] = useState<{ kind: 'cherry-pick' | 'revert'; oid: string; shortOid: string; subject: string } | null>(null)

  // ── Phase 2·client：三个直跑动作（deleteTag / runTravel / runInit）的在途闸收敛到
  // useAsyncAction 同步闸（createBusyGate——判定与置位原子同帧，先于任何 await；
  // 原布尔 busy 是 setState 写的闭包值，同帧二次点击会漏闸）。错误面保留原语义：
  // deleteTag/runTravel 失败进共享 adminError（成功动作不清除——清除面维持原状）；
  // runInit 失败进就地 initError。──
  const tagDeleteRef = useRef<string | null>(null)
  // UI 批次 B：admin 错误面的 retry 重放闭包——各失败点登记（未登记 ⇒ 无重试可点）。
  const adminRetryRef = useRef<(() => void) | null>(null)
  const tagAction = useAsyncAction<null>({
    run: async () => {
      const name = tagDeleteRef.current as string
      setDeleteTagAsk(null)
      const result = await admin.tagDelete(name)
      if (!result.ok) {
        adminRetryRef.current = () => { void tagAction.trigger() }
        setAdminError(result.error)
        return { ok: true, value: null }
      }
      refreshRefs() // refs 快照刷新 → 行 chips 重算
      return { ok: true, value: null }
    },
  })
  const tagBusy = tagAction.busy

  /** cherry-pick / revert 的任务闭包（点击时按 kind 组装——options 依赖当轮 headOid）。 */
  const travelTaskRef = useRef<GraphTask | null>(null)
  const travelAction = useAsyncAction<null>({
    run: async () => {
      const done = await (travelTaskRef.current as GraphTask)()
      if (!done.ok) {
        adminRetryRef.current = () => { void travelAction.trigger() }
        setAdminError(done.error)
      } else refreshRefs()
      return { ok: true, value: null }
    },
  })
  const travelBusy = travelAction.busy

  const deleteTag = (name: string): void => {
    if (tagBusy) return
    tagDeleteRef.current = name
    void tagAction.trigger()
  }

  // ── 跨槽位意图消费（V2 批次二 [36]/[60]）：compare → 对比面板；path → path 模式 ──
  // 0.5.0 会话判别（计划 v3 §3.7）：只消费本会话的槽（intentForSession）；其余会话的
  // 意图原样保留（留给对应会话的图 tab——keepMounted 多 tab 并存时互不抢，也不被
  // 别人的 consume 清掉）。
  useEffect(() => {
    const own = intentForSession(intent, sessionId)
    if (own === null) return
    if (own.kind === 'compare') compareOpen(own.base)
    else setHistoryPath(own.path)
    consumeIntent()
  }, [intent, sessionId, compareOpen, setHistoryPath, consumeIntent])

  /** [37] 时间旅行确认后的执行半（acknowledged + baseRevision 组装在纯半 timeTravelOptions；
      acknowledged 语义 = UI 已过确认闸——原实现同口径，task 组装在闸前完成）。 */
  const runTravel = (kind: 'cherry-pick' | 'revert', oid: string): void => {
    if (headOid === null || travelBusy) return
    if (kind === 'cherry-pick') {
      const options = timeTravelOptions('cherry-pick', { oid, baseRevision: headOid })
      if (options === null) return
      travelTaskRef.current = () => admin.cherryPick(options)
    } else {
      const options = timeTravelOptions('revert', { oid, baseRevision: headOid })
      if (options === null) return
      travelTaskRef.current = () => admin.revert(options)
    }
    void travelAction.trigger()
  }

  /** 错误面板「放弃操作」的执行半（abortOperation 幂等安全）；失败即登记 retry 重放闭包。 */
  const runAbort = (): void => {
    void admin.abortOperation().then((result) => {
      if (!result.ok) {
        adminRetryRef.current = runAbort
        setAdminError(result.error)
      } else refreshRefs()
    })
  }

  // 整表重跑布局（追加页后 commits 引用变化 → 重算；G2 前缀稳定在 layout 内保证）。
  const layout = useMemo(() => computeGraphLayout({
    commits: graph.log.commits,
    headOid: graph.refs?.head.oid ?? null,
    refs: graph.refs?.refs ?? [],
  }), [graph.log.commits, graph.refs])
  const arrivals = useMemo(() => bucketArrivals(layout.rows), [layout])
  const commitByOid = useMemo(() => new Map(graph.log.commits.map((commit) => [commit.oid, commit])), [graph.log.commits])

  const virtualizer = useVirtualizer({
    count: layout.rows.length,
    estimateSize: () => GRAPH_ROW_HEIGHT,
    getScrollElement: () => scrollRef.current,
    overscan: 12,
  })

  // 滚动分页：可见末端进入 total-30 触发（ask §③）；store 侧 single-writer 去抖。
  const total = layout.rows.length
  const endIndex = virtualizer.range?.endIndex ?? -1
  const hasMore = graph.log.hasMore
  const inFlight = graph.log.loadMoreInFlight
  useEffect(() => {
    if (!hasMore || inFlight) return
    if (endIndex >= total - GRAPH_LOAD_MORE_TAIL) loadMore()
  }, [endIndex, total, hasMore, inFlight, loadMore])

  // HEAD chip 合并标签（rowRefChips/detailViewModel 共用）：branch 名 / detached 'HEAD' / unborn null。
  const head = graph.refs?.head
  const headLabel = head?.kind === 'branch' ? head.name : head?.kind === 'detached' ? 'HEAD' : null

  // ── V2 批次二模式判定：path 模式（[60]）与对比面板（[36]）替换首页全图视图 ──
  const pathMode = graph.filter.path !== null
  const compareMode = compareState.open
  const homeMode = !pathMode && !compareMode

  const unavailable = !status.repo.available && !status.repo.checking
  // 顶部错误条装配 + 重试路由（纯决策半在 graph-view-model.graphNoticeRetry）：
  // 优先序 log.error → 仓库级 statusError → refsError 与既有 `??` 链一致。
  const noticeRoute = graphNoticeRetry({
    logError: graph.log.error,
    statusError: unavailable ? status.statusError : null,
    refsError: graph.refsError,
  })
  const notice: GitErrorLike | null = noticeRoute.notice
  const loading = graph.log.refreshing && graph.log.commits.length === 0
  const empty = !loading && graph.log.commits.length === 0 && !unavailable
  // 过滤激活且窗口为空 ⇒ 顶栏空态换「没有匹配的提交」（[35] 纯决策半 graph-search）。
  const activeSearchFilter = graph.filter.query !== null || graph.filter.author !== null
    ? { query: graph.filter.query, author: graph.filter.author }
    : null
  const searchEmpty = searchEmptyResult({
    filter: activeSearchFilter,
    commitCount: graph.log.commits.length,
    loading: graph.log.refreshing,
  })
  const filterChips = searchFilterChips(activeSearchFilter)
  // WIP 未提交节点（[38]；纯 client 合成——clean/不可用/检查中 ⇒ null 不渲染）。
  const wip = wipNodeViewModel({
    available: status.repo.available,
    checking: status.repo.checking,
    status: status.status,
  })
  // [8] 空态引导卡片（恰 git/no-repository 可见——workspace-unresolved/检查中/可用
  // 态不渲染；判定口径见 init-empty-state.ts）。
  const initView = initEmptyStateView({
    available: status.repo.available,
    checking: status.repo.checking,
    statusError: status.statusError,
  })

  /** [8] 初始化动作：成功后状态帧由 host afterWrite 通知驱动（workspace
      unresolved → resolved，流不断开——plan §6.3）；失败 → 就地错误条。
      在途闸收敛到 useAsyncAction 同步闸（Phase 2·client）。 */
  const initAction = useAsyncAction<null>({
    run: async () => {
      setInitError(null)
      const result = await initRepository()
      if (!result.ok) setInitError(result.error)
      return { ok: true, value: null }
    },
  })
  const initRunning = initAction.busy
  const runInit = (): void => { void initAction.trigger() }
  const selectedState = selectedOid !== null ? graph.details[selectedOid] : undefined
  // 时间旅行的乐观并发基线（discard 三重守卫同款）：当前 HEAD oid。
  const headOid = status.status?.branch.oid ?? null

  // 选中即拉详情（列表态）；store reset 后选择残留时同样补拉。
  // 刻意只在「槽缺席」时触发：error 槽存在时若也触发会失败循环（fetch→error→effect）；
  // error 槽的重试走详情面板的重试位（onRetry）与 reloadLog 清槽后的重选（store 半）。
  useEffect(() => {
    if (selectedOid !== null && graph.details[selectedOid] === undefined) showCommit(selectedOid, null)
  }, [selectedOid, graph.details, showCommit])

  /**
   * 图列表快捷键（④-K ask §② 图组：↑↓/Enter，aria-keyshortcuts 全组）：
   * ↑↓ = 移动选中行（虚拟滚动同步 scrollToIndex；无选中时从首行开始，边界钳制）；
   * Enter = 行按钮的原生激活（选中/收起详情——行是 button，见下方 aria-keyshortcuts）。
   */
  const onKeyDownList = (event: ReactKeyboardEvent): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const rows = layout.rows
    if (rows.length === 0) return
    const currentIndex = selectedOid !== null ? rows.findIndex((row) => row.oid === selectedOid) : -1
    const nextIndex = currentIndex < 0
      ? 0
      : Math.min(rows.length - 1, Math.max(0, currentIndex + (event.key === 'ArrowDown' ? 1 : -1)))
    const next = rows[nextIndex]
    if (next === undefined || next.oid === selectedOid) return
    actions.select(next.oid)
    virtualizer.scrollToIndex(nextIndex)
  }

  return (
    <div className='dsh-git-graph' data-git-graph-tab='' data-git-graph-rows={String(total)}>
      {notice !== null && (
        <div className='dsh-git-graph__notice'>
          <GitErrorNotice
            error={notice}
            t={t}
            onAction={() => {
              // 重试按来源路由（P2）：refsError ⇒ 只重取 refs（清窗重载修不好 refs
              // 故障，还白丢已加载窗口）；log/仓库级 ⇒ 清窗重载。
              if (noticeRoute.source === 'refs') refreshRefs()
              else reload()
            }}
          />
        </div>
      )}
      {/* [8] 空态引导卡片（plan §6.6：说明 + 初始化按钮——图 tab 的空态半；
          init 失败就地错误条，成功后状态帧驱动图 reload）。共享组件 GitInitCard
          （变更 tab 同款 JSX 收口）。 */}
      {unavailable && initView !== null && (
        <GitInitCard initView={initView} initError={initError} initRunning={initRunning} runInit={runInit} t={t} />
      )}
      {adminError !== null && (
        <div className='dsh-git-graph__notice' data-git-graph-admin-notice=''>
          <GitErrorNotice
            error={adminError}
            t={t}
            // abort 动作（V2 批次二）：git/merge-conflict / git/operation-in-progress
            // 错误面板的「放弃操作」= abortOperation（幂等安全，plan §4.10）。
            // resolve 动作（V3 批次一）：merge-conflict 面板的「解决冲突…」→ 跨槽
            // 路由到变更 tab（冲突条常驻其顶部，plan §3.7——面板就地展开半在变更 tab
            // 内部状态，跨槽意图通道只到 tab 级）。
            // retry 动作（UI 批次 B）：timeout/git-error 等可重放码——重放失败点登记的闭包。
            onAction={(action) => {
              if (action === 'abort') {
                runAbort()
              } else if (action === 'resolve') {
                openChanges()
              } else if (action === 'retry') {
                adminRetryRef.current?.()
              }
            }}
          />
          <button
            type='button'
            className='dsh-git-graph__notice-dismiss'
            data-git-graph-admin-notice-close=''
            onClick={() => { setAdminError(null) }}
          >
            {t('common.close')}
          </button>
        </div>
      )}
      {/* ── 顶栏（V2 批次二）：path chip（[60]）⇄ 搜索框 + 过滤 chip（[35]）——
          对比面板模式不渲染顶栏（全图工具条与两列视图无关）── */}
      {homeMode && pathMode && (
        <div className='dsh-git-graph__pathbar' data-git-graph-pathbar=''>
          <span className='dsh-git-graph__path-chip' data-git-graph-path-chip=''>
            {t('graph.path.chip', { path: graph.filter.path ?? '' })}
          </span>
          <button
            type='button'
            className='dsh-git-graph__path-exit'
            data-git-graph-path-exit=''
            onClick={() => { setHistoryPath(null) }}
          >
            {t('graph.path.exit')}
          </button>
        </div>
      )}
      {homeMode && !pathMode && (
        <div className='dsh-git-graph__topbar' data-git-graph-topbar=''>
          <input
            type='text'
            className='dsh-git-graph__search'
            data-git-graph-search=''
            value={queryDraft}
            placeholder={t('graph.search.placeholder')}
            aria-label={t('graph.search.placeholder')}
            onChange={(event) => { setQueryDraft(event.target.value) }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') setSearchFilter(queryDraft, authorDraft)
            }}
          />
          <input
            type='text'
            className='dsh-git-graph__search'
            data-git-graph-search-author=''
            value={authorDraft}
            placeholder={t('graph.search.authorPlaceholder')}
            aria-label={t('graph.search.authorPlaceholder')}
            title={t('graph.search.authorHint')}
            onChange={(event) => { setAuthorDraft(event.target.value) }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') setSearchFilter(queryDraft, authorDraft)
            }}
          />
          {filterChips.length > 0 && (
            <span className='dsh-git-graph__chips' data-git-graph-chips=''>
              {filterChips.map((chip) => (
                <span key={chip.key} className='dsh-git-graph__chip' data-git-graph-chip={chip.key}>
                  {t(chip.key, chip.params)}
                </span>
              ))}
              <button
                type='button'
                className='dsh-git-graph__chip-clear'
                data-git-graph-chip-clear=''
                onClick={() => {
                  setQueryDraft('')
                  setAuthorDraft('')
                  setSearchFilter('', '')
                }}
              >
                {t('graph.search.clear')}
              </button>
            </span>
          )}
        </div>
      )}
      {/* WIP 未提交节点（[38]）：图首页顶部合成行（clean/不可用 ⇒ 不渲染）；
          点击 → 变更面板（会话域地址——openChanges 由 session-faces 以本 tab 的会话铸造，
          0.5.0 会话版跳转）。 */}
      {homeMode && wip !== null && (
        <button
          type='button'
          className='dsh-git-graph__wip'
          data-git-graph-wip=''
          aria-label={t(wip.labelKey)}
          onClick={openChanges}
        >
          <span className='dsh-git-graph__wip-label' data-git-graph-wip-label=''>{t(wip.labelKey)}</span>
          <span className='dsh-git-graph__wip-counts' data-git-graph-wip-counts=''>
            {t(wip.countsKey, wip.params)}
          </span>
        </button>
      )}
      {loading && <p className='dsh-git-graph__status' data-git-graph-status='loading'>{t('graph.loading')}</p>}
      {empty && (
        <p className='dsh-git-graph__status' data-git-graph-status='empty'>
          {searchEmpty ? t('graph.search.emptyResult') : t('graph.noCommits')}
        </p>
      )}
      {graph.log.loadMoreInFlight && (
        <p className='dsh-git-graph__status' data-git-graph-status='more' aria-label={t('graph.loadMore')}>
          {t('graph.loadMore')}
        </p>
      )}
      {compareMode ? (
        <GitComparePanel
          view={compareState.result !== null ? comparePanelView(compareState.result) : null}
          pending={compareState.pending}
          error={compareState.error}
          t={t}
          onCommit={(oid) => {
            actions.select(oid)
            showCommit(oid, null)
          }}
          onRetry={compareRetry}
          onClose={() => {
            compareClose()
            actions.select(null)
          }}
        />
      ) : (
        <>
        <div
        className='dsh-git-graph__list'
        data-git-graph-list=''
        ref={scrollRef}
        onKeyDown={onKeyDownList}
        aria-keyshortcuts='ArrowDown ArrowUp'
      >
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = layout.rows[item.index]!
            const commit = commitByOid.get(row.oid)
            const selected = selectedOid === row.oid
            return (
              <button
                key={row.oid}
                type='button'
                className={selected ? 'dsh-git-graph__row dsh-git-graph__row--selected' : 'dsh-git-graph__row'}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: GRAPH_ROW_HEIGHT,
                  transform: `translateY(${item.start}px)`,
                }}
                data-git-graph-item={row.oid}
                data-git-graph-row-lane={row.lane}
                aria-keyshortcuts='Enter'
                onClick={() => {
                  if (selected) {
                    actions.select(null)
                    return
                  }
                  actions.select(row.oid)
                  // [60] path 模式行点击 = 该文件当版 patch（getCommitDetail({oid, path})
                  // 既有方法——plan §4.6）；select 先行（其 action 会清 detailPath），
                  // 再展开该 path 的 patch 位。
                  if (pathMode && graph.filter.path !== null) {
                    showCommit(row.oid, graph.filter.path)
                    actions.openDetailPath(graph.filter.path)
                  }
                }}
              >
                <GraphLaneSvg row={row} laneCount={layout.laneCount} arrivals={arrivals.get(row.row) ?? []} />
                {row.refs.length > 0 && (
                  <span className='dsh-git-graph__refs' data-git-graph-refs=''>
                    {rowRefChips(row, headLabel).map((label, index) => (
                      <span
                        key={`${label}-${index}`}
                        className={label.startsWith('HEAD') ? 'dsh-git-graph__ref dsh-git-graph__ref--head' : 'dsh-git-graph__ref'}
                        data-git-graph-ref={label}
                      >
                        {label}
                      </span>
                    ))}
                  </span>
                )}
                <span className='dsh-git-graph__subject' data-git-graph-subject=''>
                  {commit?.subject ?? ''}
                </span>
                <span className='dsh-git-graph__meta' data-git-graph-meta=''>
                  {commit !== undefined ? `${commit.authorName} · ${formatCommitDate(commit.committedAt)}` : ''}
                </span>
              </button>
            )
          })}
        </div>
      </div>
        {/* UI 批次 D · WS-C：图分页的键盘可达「加载更多」按钮——列表闭合标签后的
            兄弟节点（不在滚动容器/虚拟化层内，onKeyDownList 不覆盖它）；与滚动自动
            加载共存（仅在 hasMore && !inFlight 窗口出现，点击走同一 loadMore 闭包，
            store 侧 single-writer 闸去重）。 */}
        {hasMore && !inFlight && (
          <button
            type='button'
            className='dsh-git-graph__load-more'
            data-git-graph-load-more=''
            onClick={() => { loadMore() }}
          >
            {t('graph.loadMoreAction')}
          </button>
        )}
        </>
      )}
      {selectedOid !== null && (
        <CommitDetailPanel
          oid={selectedOid}
          state={selectedState}
          view={detailViewModel({
            oid: selectedOid,
            detail: selectedState?.detail,
            // HEAD chip 仅在本提交 = HEAD 时合并（branch 名 / detached 'HEAD'）。
            headLabel: head !== undefined && head.oid === selectedOid
              ? (head.kind === 'branch' ? head.name ?? 'HEAD' : 'HEAD')
              : null,
            detailPath,
            fallbackSubject: commitByOid.get(selectedOid)?.subject ?? '',
          })}
          t={t}
          // 失败详情重试（P2）：对 error 槽重发列表态拉取（store 清槽重拉）。
          onRetry={() => { showCommit(selectedOid, null) }}
          // tag chip 菜单（V2 批次一 [30]）：删 tag → 确认；打标签 → 对话框。
          onTagDelete={(name) => { setDeleteTagAsk(name) }}
          onTagCreate={(oid) => { setTagIntent(oid) }}
          // [37] 提交行菜单（挂详情面板头部——落点注记见 CommitDetailPanelProps）：
          // baseRevision（当前 HEAD）缺席（detached/unborn）⇒ 不给回调（条件展开表达
          // 「不传」——exactOptionalPropertyTypes 不接受显式 undefined）。
          {...(headOid !== null
            ? {
                onCherryPick: (oid: string) => {
                  setTravelAsk({
                    kind: 'cherry-pick',
                    oid,
                    shortOid: oid.slice(0, 7),
                    subject: commitByOid.get(oid)?.subject ?? '',
                  })
                },
              }
            : {})}
          {...(headOid !== null
            ? {
                onRevert: (oid: string) => {
                  setTravelAsk({
                    kind: 'revert',
                    oid,
                    shortOid: oid.slice(0, 7),
                    subject: commitByOid.get(oid)?.subject ?? '',
                  })
                },
              }
            : {})}
          onFileClick={(path) => {
            if (detailPath === path) {
              actions.openDetailPath(null)
              return
            }
            actions.openDetailPath(path)
            showCommit(selectedOid, path)
          }}
          onClose={() => { actions.select(null) }}
        />
      )}
      {/* tag chip 菜单的两个落点（V2 批次一 [30]）：删除确认 + 打标签对话框。 */}
      <GitTagCreateDialog
        open={tagIntent !== null}
        t={t}
        face={admin}
        oid={tagIntent}
        targetLabel={(() => {
          if (tagIntent === null) return null
          const subject = commitByOid.get(tagIntent)?.subject ?? ''
          return subject === '' ? tagIntent.slice(0, 7) : `${tagIntent.slice(0, 7)} ${subject}`
        })()}
        onDone={() => {
          setTagIntent(null)
          refreshRefs()
        }}
        onClose={() => { setTagIntent(null) }}
      />
      <GitConfirmDialog
        open={deleteTagAsk !== null}
        title={t('tag.delete.title')}
        message={t('tag.delete.message', { name: deleteTagAsk ?? '' })}
        severity='normal'
        confirmLabel={t('tag.delete.title')}
        cancelLabel={t('confirm.cancel')}
        onConfirm={() => { if (deleteTagAsk !== null) deleteTag(deleteTagAsk) }}
        onCancel={() => { setDeleteTagAsk(null) }}
      />
      {/* [37] cherry-pick / revert 确认（normal 档——确认即置 acknowledged；乐观并发
          基线 baseRevision 由 runTravel 组装；hard 档语义只有 reset，走 GitResetDialog）。 */}
      <GitConfirmDialog
        open={travelAsk !== null}
        title={travelAsk?.kind === 'revert' ? t('timeTravel.revert.title') : t('timeTravel.cherryPick.title')}
        message={travelAsk?.kind === 'revert'
          ? t('timeTravel.revert.message', { shortOid: travelAsk.shortOid, subject: travelAsk.subject })
          : t('timeTravel.cherryPick.message', { shortOid: travelAsk?.shortOid ?? '', subject: travelAsk?.subject ?? '' })}
        severity='normal'
        confirmLabel={t('confirm.ok')}
        cancelLabel={t('confirm.cancel')}
        onConfirm={() => {
          if (travelAsk === null) return
          const { kind, oid } = travelAsk
          setTravelAsk(null)
          runTravel(kind, oid)
        }}
        onCancel={() => { setTravelAsk(null) }}
      />
    </div>
  )
}
