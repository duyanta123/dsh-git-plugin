/**
 * 会话池单测（0.5.0 提交序列 7；计划 v3 §3.7 + §7.2 + §9 R4「refcount + dispose 断言」）：
 *   - 引用计数：acquire 首次创建并开流、再 acquire 同条目 refs++、release 归零 dispose
 *     （关流 + 出池）；归还按**条目身份**判别（重复归还 / disposeAll 后的旧条目 no-op，
 *     绝不递减同会话的新条目）；
 *   - 每会话独立数据面：两会话各有自己的 followStatus(sessionId) 流 / store / 动作面闭包
 *     （scope 首参随会话）；同 HEAD oid 的两仓互不串（A7）；
 *   - resetAll（connection/reset）：逐条目 reset、对象身份保稳、流重订打回各会话；
 *   - disposeAll（插件清理）；projectAll（mount 失败投影 + 记忆 + resetAll 重投影）与
 *     clearProjection（mount 重试成功后投影不粘滞）；
 *   - onOpenFailed 钩子透传；
 *   - inject 面铸造（session-faces.ts）：header / 图 tab / 变更 tab 的会话域地址与
 *     「意图携带 sessionId」；
 *   - 意图判别 intentForSession（图 tab 只消费本会话意图）；
 *   - useSessionStores 渲染期（peek）路径——react-dom/server 静态渲染（本仓无
 *     jsdom/testing-library，effect 半不可驱动；acquire/release 语义由池的单测承载）；
 *   - 三挂载点中 header 按钮 / 变更 tab 的组件体静态渲染（图 tab 见 wip-node.spec）：
 *     读数取自本会话条目、无条目落检查态空壳、渲染期零副作用。
 * 假 rpc = support.ts 的 FakePoolRpc（未覆盖方法 fail-loud——意外调用即红）。
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { GIT_GRAPH_ADDRESS, gitChangesAddress, gitGraphAddress } from '../../src/client/addresses.ts'
import { GitChangesTab } from '../../src/client/components/GitChangesTab.tsx'
import type { GitChangesTabProps } from '../../src/client/components/GitChangesTab.tsx'
import { GitHeaderButton } from '../../src/client/components/GitHeaderButton.tsx'
import { GATEWAY_UNAVAILABLE } from '../../src/client/remote/mount.ts'
import type { GitRpcFace } from '../../src/client/remote/mount.ts'
import { changesFace, graphFace, headerFace, sessionNavigation } from '../../src/client/session-faces.ts'
import type { SessionFaceDeps } from '../../src/client/session-faces.ts'
import { createSessionPool, useSessionStores, useSessionStoresState } from '../../src/client/session-pool.ts'
import type { SessionPool } from '../../src/client/session-pool.ts'
import { createChangesTabStore } from '../../src/client/store/changes-tab-store.ts'
import { intentForSession } from '../../src/client/store/graph-intent-store.ts'
import { createGraphIntentStore } from '../../src/client/store/graph-intent-store.ts'
import { FakePoolRpc, mkSnapshot, settle, statusFrame, zhT } from './support.ts'

// 组件体静态渲染只断言本插件自己的标记：ui-primitives 换成 support.uiPrimitivesStub
// （Modal/Menu/Button 透传内容、其余空渲染——真机走注入 require 的 externals，本仓未装
// peer）。header 按钮的分支名/角标/tooltip 都在 Menu 的 anchor 上。
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => (await import('./support.ts')).uiPrimitivesStub())

/** 真词典 t（zh；support.zhT）。 */
const t = zhT as unknown as TranslateNS<'git'>

const A = 'sess-A'
const B = 'sess-B'

/** 装配：真池 + 假 rpc（钩子为 spy）。 */
function setup(): { rpc: FakePoolRpc; pool: SessionPool; onOpenFailed: ReturnType<typeof vi.fn> } {
  const rpc = new FakePoolRpc()
  const onOpenFailed = vi.fn()
  const pool = createSessionPool(rpc as unknown as GitRpcFace, { onOpenFailed })
  return { rpc, pool, onOpenFailed }
}

/** 一个提交的最小 CommitInfo（图 store 的 log 页夹具）。 */
function commit(oid: string) {
  return {
    oid, parents: [], authorName: 't', authorEmail: 't@example.com',
    authoredAt: '2026-01-01T00:00:00Z', committedAt: '2026-01-01T00:00:00Z', subject: `subject ${oid}`, body: '',
  }
}

describe('createSessionPool — 引用计数生命周期（计划 v3 §9 R4：refcount + dispose 断言）', () => {
  it('acquire 首次创建会话条目并开本会话分片流（followStatus(sessionId)）；refs=1', async () => {
    const { rpc, pool } = setup()
    const entry = pool.acquire(A)
    expect(entry.sessionId).toBe(A)
    expect(entry.refs).toBe(1)
    expect(pool.peek(A)).toBe(entry)
    await settle()
    expect(rpc.callsOf('followStatus')).toEqual([[A]])
    // 条目内数据面齐备（计划 v3 §3.7 SessionStores：source + 5 store + 4 动作面）。
    expect(entry.source.store.getSnapshot().repo.checking).toBe(true)
    expect(entry.changes.store.getSnapshot()).toEqual({ diffs: {}, mutationError: null })
    expect(entry.graph.store.getSnapshot().log.commits).toEqual([])
    expect(entry.blame.store.getSnapshot()).toEqual({ byPath: {} })
    pool.disposeAll()
  })

  it('再 acquire 同会话 ⇒ 同一条目（refs++）；release 一次只减计数（条目与流保活）', async () => {
    const { rpc, pool } = setup()
    const first = pool.acquire(A)
    const second = pool.acquire(A)
    expect(second).toBe(first)
    expect(first.refs).toBe(2)
    await settle()
    // 一条会话只有一条流（三个挂载点共享同一数据面——无重复流）。
    expect(rpc.callsOf('followStatus')).toEqual([[A]])
    pool.release(first)
    expect(first.refs).toBe(1)
    expect(pool.peek(A)).toBe(first)
    expect(rpc.streamOf(A).disposed).toBe(0)
    pool.release(first)
  })

  it('release 归零 ⇒ dispose：关流 + 条目出池；迟到帧不进状态', async () => {
    const { rpc, pool } = setup()
    const entry = pool.acquire(A)
    await settle()
    const stream = rpc.streamOf(A)
    pool.release(entry)
    expect(pool.peek(A)).toBeUndefined()
    expect(stream.disposed).toBe(1)
    // dispose 后迟到的帧被代际丢弃（状态不复活）。
    stream.push(statusFrame(mkSnapshot()))
    await settle()
    expect(entry.source.store.getSnapshot().revision).toBe(0)
    expect(entry.source.store.getSnapshot().streaming).toBe(false)
  })

  it('评审修复（R4 僵尸流）：release 归零后，对旧条目的迟到 refresh / reset / start 不重开流——池外不留任何流', async () => {
    const { rpc, pool } = setup()
    const entry = pool.acquire(A)
    await settle()
    expect(rpc.callsOf('followStatus')).toEqual([[A]])
    const stream = rpc.streamOf(A)
    pool.release(entry)
    expect(stream.disposed).toBe(1)
    // 条目出池后才落地的写回调收尾（git-changes-store 的 status.refresh()）与组件闭包的
    // 迟到调用：对已终结的实例一律 no-op。旧实现里会重开一条池够不到的流
    // （resetAll / disposeAll 都不 dispose 它——泄漏到 connection/reset 或刷新页面）。
    entry.source.refresh()
    entry.source.reset()
    entry.source.start()
    await settle()
    expect(rpc.callsOf('followStatus')).toEqual([[A]]) // 无第二次开流
    expect(rpc.streams.get(A)).toHaveLength(1) // 无第二条流
    // 同一会话重新 acquire 铸的是新实例、新流；旧实例仍终结（互不影响）。
    const again = pool.acquire(A)
    await settle()
    expect(again).not.toBe(entry)
    expect(rpc.callsOf('followStatus')).toEqual([[A], [A]])
    entry.source.refresh()
    await settle()
    expect(rpc.callsOf('followStatus')).toEqual([[A], [A]])
    expect(entry.source.store.getSnapshot().streaming).toBe(false)
    // disposeAll 收得干干净净：池内的那条流被 dispose，没有池外残留。
    pool.disposeAll()
    expect(rpc.streams.get(A)?.map((item) => item.disposed)).toEqual([1, 1])
  })

  it('release 幂等：归零后再归还同一条目 / 已出池的旧条目均 no-op（不抛、不重复 dispose）', async () => {
    const { rpc, pool } = setup()
    const entry = pool.acquire(A)
    await settle()
    const stream = rpc.streamOf(A)
    pool.release(entry)
    pool.release(entry)
    pool.release(entry)
    expect(stream.disposed).toBe(1)
    expect(pool.peek(A)).toBeUndefined()
  })

  it('评审修复（身份归还）：disposeAll 清池后重 acquire 的新条目，不被旧组件的迟到 release 递减到归零', async () => {
    const { rpc, pool } = setup()
    const stale = pool.acquire(A)
    await settle()
    pool.disposeAll()
    const fresh = pool.acquire(A)
    await settle()
    // 旧组件的 cleanup 仍握着 stale 条目：按 sessionId 归还会误把 fresh 减到 0 并关掉新流。
    pool.release(stale)
    expect(pool.peek(A)).toBe(fresh)
    expect(fresh.refs).toBe(1)
    expect(rpc.streamOf(A).disposed).toBe(0)
    pool.disposeAll()
  })

  it('归零后重新 acquire ⇒ 新条目、新流（tab 关闭再打开 = 新一代数据面）', async () => {
    const { rpc, pool } = setup()
    const first = pool.acquire(A)
    await settle()
    pool.release(first)
    const second = pool.acquire(A)
    await settle()
    expect(second).not.toBe(first)
    expect(second.refs).toBe(1)
    expect(rpc.callsOf('followStatus')).toEqual([[A], [A]])
    pool.disposeAll()
  })

  it('disposeAll（插件清理）：全部条目关流出池；之后的 release no-op', async () => {
    const { rpc, pool } = setup()
    const a = pool.acquire(A)
    const b = pool.acquire(B)
    await settle()
    const streamA = rpc.streamOf(A)
    const streamB = rpc.streamOf(B)
    pool.disposeAll()
    expect(pool.peek(A)).toBeUndefined()
    expect(pool.peek(B)).toBeUndefined()
    expect([streamA.disposed, streamB.disposed]).toEqual([1, 1])
    // 出池条目的迟到归还（组件 cleanup）：按身份 no-op，不抛、不复活。
    expect(() => { pool.release(a); pool.release(b) }).not.toThrow()
    expect(pool.peek(A)).toBeUndefined()
    // disposeAll 幂等。
    pool.disposeAll()
    expect([streamA.disposed, streamB.disposed]).toEqual([1, 1])
  })

  it('UI 批次 C1：disposeAll 置终结位并通知订阅者（isDisposed / subscribe 最小面）', async () => {
    const { pool } = setup()
    const seen: string[] = []
    expect(pool.isDisposed()).toBe(false)
    const unsubscribeFirst = pool.subscribe(() => { seen.push('first') })
    const unsubscribeSecond = pool.subscribe(() => { seen.push('second') })
    pool.acquire(A)
    await settle()
    pool.disposeAll()
    expect(pool.isDisposed()).toBe(true)
    expect(seen).toEqual(['first', 'second'])
    // 退订后不再通知；disposeAll 幂等（再次调用不抛、不复活条目）。
    unsubscribeFirst()
    unsubscribeSecond()
    pool.disposeAll()
    expect(seen).toEqual(['first', 'second'])
    expect(pool.isDisposed()).toBe(true)
  })

  it('onOpenFailed：条目开流失败（载波/命名空间缺席）时钩子透传原因——apply 半的 mount 重试入口', async () => {
    const { rpc, pool, onOpenFailed } = setup()
    const carrier = new Error('carrier down')
    rpc.followFailure = carrier
    pool.acquire(A)
    await vi.waitFor(() => expect(onOpenFailed).toHaveBeenCalledTimes(1))
    expect(onOpenFailed).toHaveBeenCalledWith(carrier)
    expect(pool.peek(A)?.source.store.getSnapshot().statusError?.code).toBe(GATEWAY_UNAVAILABLE)
    pool.disposeAll()
  })
})

describe('createSessionPool — 每会话独立数据面（A7：同 HEAD oid 两仓互不串）', () => {
  it('两会话各自开流：A 的帧不进 B 的状态源；图缓存按会话独立（同 oid 不同历史）', async () => {
    const { rpc, pool } = setup()
    // 两仓 HEAD oid 相同（'a'）但历史不同——图 store 不得共用窗口。
    rpc.on('log', (sessionId: string) => ({
      ok: true,
      value: { commits: [commit(sessionId === A ? 'a1' : 'b1')], hasMore: false, skipUsed: 0, limitUsed: 500 },
    }))
    rpc.on('refs', () => ({ ok: true, value: { refs: [], head: { kind: 'branch', name: 'main', oid: 'a' } } }))
    const a = pool.acquire(A)
    const b = pool.acquire(B)
    await settle()
    expect(rpc.callsOf('followStatus')).toEqual([[A], [B]])
    const frame = (repoRoot: string) => statusFrame(mkSnapshot({
      repoRoot,
      branch: { name: 'main', oid: 'a', abbrevOid: 'aaaaaaa', upstream: null, ahead: 0, behind: 0, detached: false, unborn: false },
    }))
    rpc.streamOf(A).push(frame('D:/repo-A'))
    await vi.waitFor(() => expect(a.source.store.getSnapshot().revision).toBe(1))
    expect(b.source.store.getSnapshot().revision).toBe(0)
    rpc.streamOf(B).push(frame('D:/repo-B'))
    await vi.waitFor(() => expect(b.source.store.getSnapshot().revision).toBe(1))
    expect(a.source.store.getSnapshot().status?.repoRoot).toBe('D:/repo-A')
    expect(b.source.store.getSnapshot().status?.repoRoot).toBe('D:/repo-B')
    // 图：同 HEAD oid，各自 log 窗口（log 以各自 sessionId 调用）。
    await vi.waitFor(() => {
      expect(a.graph.store.getSnapshot().log.commits.map((item) => item.oid)).toEqual(['a1'])
      expect(b.graph.store.getSnapshot().log.commits.map((item) => item.oid)).toEqual(['b1'])
    })
    expect(rpc.callsOf('log').map((args) => args[0]).sort()).toEqual([A, B])
    pool.disposeAll()
  })

  it('A 的 revision 抖动只清 A 的 diff 缓存；R5 上行只打 A 的流', async () => {
    const { rpc, pool } = setup()
    rpc.on('diff', () => ({ ok: true, value: { scope: 'worktree', path: 'a.ts', files: [], totalTruncated: false, generatedAt: '' } }))
    const a = pool.acquire(A)
    const b = pool.acquire(B)
    await settle()
    const dirty = (root: string) => statusFrame(mkSnapshot({
      repoRoot: root, clean: false,
      unstaged: [{ path: 'a.ts', origPath: null, kind: 'modified', x: '.', y: 'M', conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false }],
    }))
    rpc.streamOf(A).push(dirty('D:/repo-A'))
    rpc.streamOf(B).push(dirty('D:/repo-B'))
    await vi.waitFor(() => {
      expect(a.source.store.getSnapshot().revision).toBe(1)
      expect(b.source.store.getSnapshot().revision).toBe(1)
    })
    await Promise.all([a.changes.loadDiff('worktree', 'a.ts'), b.changes.loadDiff('worktree', 'a.ts')])
    expect(Object.keys(a.changes.store.getSnapshot().diffs)).toHaveLength(1)
    expect(Object.keys(b.changes.store.getSnapshot().diffs)).toHaveLength(1)
    // A 的新帧（内容变化）⇒ A 的 revision 递增清空 A 的 diff 缓存；B 的缓存不受惊动。
    rpc.streamOf(A).push(statusFrame(mkSnapshot({ repoRoot: 'D:/repo-A', clean: true })))
    await settle()
    expect(a.source.store.getSnapshot().revision).toBe(2)
    expect(a.changes.store.getSnapshot().diffs).toEqual({})
    expect(Object.keys(b.changes.store.getSnapshot().diffs)).toHaveLength(1)
    expect(b.source.store.getSnapshot().revision).toBe(1)
    a.source.refresh()
    expect(rpc.streamOf(A).sent).toEqual([{ type: 'refresh' }])
    expect(rpc.streamOf(B).sent).toEqual([])
    pool.disposeAll()
  })

  it('refreshAll：对池内全部会话发 R5 manual 刷新（focus/visibility 恢复用）', async () => {
    const { rpc, pool } = setup()
    pool.acquire(A)
    pool.acquire(B)
    await settle()
    pool.refreshAll()
    expect(rpc.streamOf(A).sent).toEqual([{ type: 'refresh' }])
    expect(rpc.streamOf(B).sent).toEqual([{ type: 'refresh' }])
    // 不新开流、不改变池内条目数。
    expect(rpc.callsOf('followStatus')).toEqual([[A], [B]])
    expect(pool.peek(A)).toBeDefined()
    pool.disposeAll()
  })

  it('动作面闭包持 sessionId：读写都落本会话（scope 首参 = 会话 id）；豁免面不吃 scope', async () => {
    const { rpc, pool } = setup()
    const ok = { ok: true, value: {} }
    for (const name of ['commit', 'branchSwitch', 'repoDiagnostics', 'prForBranch', 'agentToolsStatus', 'checkpointList', 'checkpointDiff', 'compareBranches', 'attributionGet']) {
      rpc.on(name, () => ok)
    }
    rpc.on('refs', () => ({ ok: true, value: { refs: [], head: { kind: 'unborn', name: null, oid: null } } }))
    rpc.on('blame', () => ({ ok: true, value: { path: 'f.txt', ref: null, truncated: false, ranges: [], commits: [], lineCount: 0 } }))
    const a = pool.acquire(A)
    const b = pool.acquire(B)
    await settle()
    // compare 的当前分支读自本会话状态源——先给两仓各一帧。
    for (const [sessionId, root] of [[A, 'D:/repo-A'], [B, 'D:/repo-B']] as const) {
      rpc.streamOf(sessionId).push(statusFrame(mkSnapshot({ repoRoot: root })))
    }
    await settle()
    await a.commitDialog.commit({ message: 'feat: x', amend: false, skipHooks: false })
    await b.admin.branchSwitch('dev')
    await a.changesOps.repoDiagnostics()
    await b.pr.prLink('main')
    expect(rpc.callsOf('commit')).toEqual([[A, { message: 'feat: x', amend: false, skipHooks: false }]])
    expect(rpc.callsOf('branchSwitch')).toEqual([[B, 'dev']])
    expect(rpc.callsOf('repoDiagnostics')).toEqual([[A]])
    expect(rpc.callsOf('prForBranch')).toEqual([[B, 'main']])
    // store 内 rpc 切片同样按会话绑定（blame / compare / refs / attributionGet）。
    await a.blame.ensure('f.txt')
    await b.compare.open('dev')
    await a.admin.listLocalBranches()
    await a.checkpoint.ensureAttribution()
    expect(rpc.callsOf('blame')[0]?.[0]).toBe(A)
    expect(rpc.callsOf('compareBranches')[0]?.[0]).toBe(B)
    expect(rpc.callsOf('refs').at(-1)?.[0]).toBe(A)
    expect(rpc.callsOf('attributionGet')).toEqual([[A]])
    // 豁免面（计划 v3 §3.3 六方法中的三个）：观测方法零参直通；checkpointDiff 走 options.sessionId。
    await a.admin.agentToolsStatus()
    await a.checkpoint.ensureTimeline()
    await a.checkpoint.loadDiff(1, 0, A)
    expect(rpc.callsOf('agentToolsStatus')).toEqual([[]])
    expect(rpc.callsOf('checkpointList')).toEqual([[null]])
    expect(rpc.callsOf('checkpointDiff')).toEqual([[{ seq: 1, index: 0, sessionId: A }]])
    pool.disposeAll()
  })
})

describe('createSessionPool — resetAll（connection/reset 清池 = 逐条目 reset）', () => {
  it('逐条目清缓存 + 重订各自会话的流；条目对象身份保稳（keepMounted 的 tab 仍持句柄）', async () => {
    const { rpc, pool } = setup()
    rpc.on('diff', () => ({ ok: true, value: { scope: 'worktree', path: 'a.ts', files: [], totalTruncated: false, generatedAt: '' } }))
    rpc.on('blame', () => ({ ok: true, value: { path: 'f.txt', ref: null, truncated: false, ranges: [], commits: [], lineCount: 0 } }))
    const a = pool.acquire(A)
    const b = pool.acquire(B)
    await settle()
    const streamA = rpc.streamOf(A)
    const streamB = rpc.streamOf(B)
    rpc.streamOf(A).push(statusFrame(mkSnapshot({ repoRoot: 'D:/repo-A', clean: false })))
    await vi.waitFor(() => expect(a.source.store.getSnapshot().revision).toBe(1))
    await a.changes.loadDiff('worktree', 'a.ts')
    expect(Object.keys(a.changes.store.getSnapshot().diffs)).toHaveLength(1)
    a.blame.ensure('f.txt')
    await settle()
    pool.resetAll()
    // 身份保稳：组件/缓存 inject 面手里的条目不变。
    expect(pool.peek(A)).toBe(a)
    expect(pool.peek(B)).toBe(b)
    expect([a.refs, b.refs]).toEqual([1, 1])
    // 旧代际流退场、缓存清空、回到检查态。
    expect([streamA.disposed, streamB.disposed]).toEqual([1, 1])
    expect(a.source.store.getSnapshot().status).toBeNull()
    expect(a.source.store.getSnapshot().repo.checking).toBe(true)
    expect(a.changes.store.getSnapshot().diffs).toEqual({})
    expect(a.blame.store.getSnapshot().byPath).toEqual({})
    // 新代际流仍打回各自的会话分片（不串会话）。
    expect(rpc.callsOf('followStatus')).toEqual([[A], [B], [A], [B]])
    pool.disposeAll()
  })
})

describe('createSessionPool — projectAll（mount 失败投影的池化等价，P3-8）', () => {
  it('广播到全部池条目；之后新建的条目同样落错误面；resetAll 重订后错误面不丢', async () => {
    const { rpc, pool } = setup()
    const a = pool.acquire(A)
    await settle()
    pool.projectAll(new Error('$mount rejected: boot failed'))
    expect(a.source.store.getSnapshot().statusError?.code).toBe(GATEWAY_UNAVAILABLE)
    expect(a.source.store.getSnapshot().statusError?.message).toContain('$mount rejected')
    expect(a.source.store.getSnapshot().repo).toEqual({ available: false, root: null, checking: false })
    // 晚于失败创建的条目（0.4.x 单例语义：每个消费方都看得见 mount 失败）。
    const b = pool.acquire(B)
    expect(b.source.store.getSnapshot().statusError?.code).toBe(GATEWAY_UNAVAILABLE)
    expect(b.source.store.getSnapshot().repo.checking).toBe(false)
    // connection/reset 清掉 statusError 后重投影——重开的流挂在 ready 门上，错误面必须保稳。
    pool.resetAll()
    for (const entry of [a, b]) {
      expect(entry.source.store.getSnapshot().statusError?.code).toBe(GATEWAY_UNAVAILABLE)
      expect(entry.source.store.getSnapshot().repo.checking).toBe(false)
    }
    pool.disposeAll()
    // 新池（新插件实例）不承接旧池的失败投影。
    const fresh = createSessionPool(rpc as unknown as GitRpcFace, { onOpenFailed: () => {} })
    expect(fresh.acquire('sess-C').source.store.getSnapshot().statusError).toBeNull()
    fresh.disposeAll()
  })

  it('评审修复（投影不粘滞）：mount 重试成功后 clearProjection ⇒ 此后新建条目与 resetAll 不再落陈旧错误面', async () => {
    const { pool } = setup()
    const a = pool.acquire(A)
    await settle()
    pool.projectAll(new Error('$mount rejected: transient'))
    expect(a.source.store.getSnapshot().statusError?.code).toBe(GATEWAY_UNAVAILABLE)
    pool.clearProjection()
    const b = pool.acquire(B)
    await settle()
    expect(b.source.store.getSnapshot().statusError).toBeNull()
    // connection/reset 不再把已成功的 mount 重新盖成不可用（重开的流自己挂在 ready 门上）。
    pool.resetAll()
    for (const entry of [a, b]) {
      expect(entry.source.store.getSnapshot().statusError).toBeNull()
      expect(entry.source.store.getSnapshot().repo.checking).toBe(true)
    }
    pool.disposeAll()
  })
})

describe('session-faces — 三挂载点 inject 面（会话域地址 + 意图携带 sessionId）', () => {
  /** 记录桩导航 + 真意图通道。 */
  function faceDeps(): { deps: SessionFaceDeps; opened: string[] } {
    const opened: string[] = []
    const deps: SessionFaceDeps = {
      pool: createSessionPool(new FakePoolRpc() as unknown as GitRpcFace, { onOpenFailed: () => {} }),
      graphIntent: createGraphIntentStore(),
      navigator: { openResource: (address) => { opened.push(address) } },
    }
    return { deps, opened }
  }

  it('headerFace：「打开变更面板 / 提交图」= 本会话的会话域地址（不再铸造静态地址）', () => {
    const { deps, opened } = faceDeps()
    const face = headerFace(deps, A)
    expect(face.sessionId).toBe(A)
    expect(face.pool).toBe(deps.pool)
    face.openChangesPanel()
    face.openGraphPanel()
    expect(opened).toEqual([gitChangesAddress(A), gitGraphAddress(A)])
    expect(opened).not.toContain(GIT_GRAPH_ADDRESS)
    deps.pool.disposeAll()
  })

  it('headerFace.openComparePanel：意图携带本会话 id + 打开本会话的图 tab', () => {
    const { deps, opened } = faceDeps()
    headerFace(deps, A).openComparePanel('dev')
    expect(deps.graphIntent.store.getSnapshot().requests[A]).toMatchObject({ kind: 'compare', base: 'dev', sessionId: A })
    expect(opened).toEqual([gitGraphAddress(A)])
    deps.pool.disposeAll()
  })

  it('graphFace.openChanges（WIP 节点跳转 [38] / 冲突 resolve 路由）= 本 tab 会话的变更面板地址', () => {
    const { deps, opened } = faceDeps()
    const face = graphFace(deps, B)
    expect(face.sessionId).toBe(B)
    expect(face.graphIntent).toBe(deps.graphIntent)
    face.openChanges()
    expect(opened).toEqual([gitChangesAddress(B)])
    deps.pool.disposeAll()
  })

  it('changesFace.openFileHistory：意图归属与图 tab 地址取 inject 首参的 sessionId', () => {
    const { deps, opened } = faceDeps()
    const face = changesFace(deps, A)
    expect(face.sessionId).toBe(A)
    expect(face.pool).toBe(deps.pool)
    face.openFileHistory('src/a.ts')
    expect(deps.graphIntent.store.getSnapshot().requests[A]).toMatchObject({ kind: 'path', path: 'src/a.ts', sessionId: A })
    expect(opened).toEqual([gitGraphAddress(A)])
    deps.pool.disposeAll()
  })

  it('sessionNavigation：命令面板/快捷键的会话版导航对（无会话无从打开——调用方负责会话在场判定）', () => {
    const opened: string[] = []
    const nav = sessionNavigation({ navigator: { openResource: (address) => { opened.push(address) } } })
    nav.changes(A)
    nav.graph(B)
    expect(opened).toEqual([gitChangesAddress(A), gitGraphAddress(B)])
  })
})

describe('intentForSession — 图 tab 只消费本会话意图（graphIntent 保持全局，按会话分槽）', () => {
  it('非本会话意图 ⇒ null（不消费）；本会话意图 ⇒ 去 nonce 的意图本体', () => {
    const intent = createGraphIntentStore()
    expect(intentForSession(intent.store.getSnapshot(), A)).toBeNull()
    intent.request({ kind: 'compare', base: 'dev', sessionId: A })
    const state = intent.store.getSnapshot()
    expect(intentForSession(state, B)).toBeNull() // B 的图 tab 忽略 A 的意图
    expect(intentForSession(state, A)).toEqual({ kind: 'compare', base: 'dev', sessionId: A })
    intent.request({ kind: 'path', path: 'src/a.ts', sessionId: B })
    expect(intentForSession(intent.store.getSnapshot(), A)).toEqual({ kind: 'compare', base: 'dev', sessionId: A })
    expect(intentForSession(intent.store.getSnapshot(), B)).toEqual({ kind: 'path', path: 'src/a.ts', sessionId: B })
  })

  it('评审修复（分槽）：别的会话后投的意图不顶掉本会话待消费的意图；本会话 consume 也不清别人的', () => {
    const intent = createGraphIntentStore()
    intent.request({ kind: 'compare', base: 'dev', sessionId: A })
    intent.request({ kind: 'path', path: 'src/b.ts', sessionId: B })
    // A 的图 tab 消费自己那条：B 的意图原样留在通道里等它的图 tab。
    const own = intentForSession(intent.store.getSnapshot(), A)
    expect(own).not.toBeNull()
    intent.consumeSession(A)
    expect(intentForSession(intent.store.getSnapshot(), A)).toBeNull()
    expect(intentForSession(intent.store.getSnapshot(), B)).toEqual({ kind: 'path', path: 'src/b.ts', sessionId: B })
    // 同会话后投覆盖先投（最后点击胜出）；consume() 清空全部（connection/reset）。
    intent.request({ kind: 'compare', base: 'dev', sessionId: B })
    intent.request({ kind: 'compare', base: 'main', sessionId: B })
    expect(intentForSession(intent.store.getSnapshot(), B)).toEqual({ kind: 'compare', base: 'main', sessionId: B })
    intent.consume()
    expect(intent.store.getSnapshot().requests).toEqual({})
  })
})

describe('useSessionStores — 渲染期（peek）路径（react-dom/server 静态渲染；effect 半由池单测承载）', () => {
  function probe(sessionId: string | null, pool: SessionPool): string {
    return renderToStaticMarkup(createElement(
      (props: { sessionId: string | null; pool: SessionPool }) => {
        const stores = useSessionStores(props.sessionId, props.pool)
        return createElement('span', { 'data-stores': stores === null ? 'none' : stores.sessionId })
      },
      { sessionId, pool },
    ))
  }

  it('条目已在池中 ⇒ 首帧即取到（无检查态空帧）；渲染期零副作用（不 acquire）', async () => {
    const { pool } = setup()
    pool.acquire(A)
    expect(probe(A, pool)).toContain('data-stores="sess-A"')
    // 未 acquire 过的会话：池中无条目 ⇒ null（检查态空帧），且渲染不产生 acquire。
    expect(probe(B, pool)).toContain('data-stores="none"')
    expect(pool.peek(B)).toBeUndefined()
    pool.disposeAll()
  })

  it('无会话坐标（null / 空串）⇒ null', () => {
    const { pool } = setup()
    expect(probe(null, pool)).toContain('data-stores="none"')
    expect(probe('', pool)).toContain('data-stores="none"')
    pool.disposeAll()
  })
})

describe('useSessionStoresState — 四态钩子（UI 批次 C1；薄包装的既有锚点不变）', () => {
  function stateProbe(sessionId: string | null, pool: SessionPool): string {
    return renderToStaticMarkup(createElement(
      (props: { sessionId: string | null; pool: SessionPool }) => {
        const state = useSessionStoresState(props.sessionId, props.pool)
        return createElement('span', { 'data-state': state.kind })
      },
      { sessionId, pool },
    ))
  }

  it('就绪 / pending / no-session（null 与空串同口径）/ disposed（disposeAll 之后）', async () => {
    const { pool } = setup()
    pool.acquire(A)
    await settle()
    expect(stateProbe(A, pool)).toContain('data-state="ready"')
    expect(stateProbe(B, pool)).toContain('data-state="pending"')
    expect(stateProbe(null, pool)).toContain('data-state="no-session"')
    expect(stateProbe('', pool)).toContain('data-state="no-session"')
    // 渲染期零副作用（不 acquire）。
    expect(pool.peek(B)).toBeUndefined()
    // disposeAll 之后：挂载点的 effect 依赖不变（不会重新 acquire）——必须落 disposed，
    // 绝不继续返回已 dispose 的死条目（流已关、start/refresh/reset 皆 no-op）。
    pool.disposeAll()
    expect(stateProbe(A, pool)).toContain('data-state="disposed"')
    // 无会话坐标优先于池终结（没有条目可冻结）。
    expect(stateProbe('', pool)).toContain('data-state="no-session"')
    // 薄包装（保留给既有调用方）：disposed ⇒ null，不再外泄死条目。
    const wrapped = renderToStaticMarkup(createElement(
      (props: { sessionId: string | null; pool: SessionPool }) => {
        const stores = useSessionStores(props.sessionId, props.pool)
        return createElement('span', { 'data-stores': stores === null ? 'none' : stores.sessionId })
      },
      { sessionId: A, pool },
    ))
    expect(wrapped).toContain('data-stores="none"')
  })
})

// ── 三挂载点的组件体（header 按钮 / 变更 tab；图 tab 的 WIP 行见 wip-node.spec）────────
// react-dom/server 静态渲染：effect 半不执行（acquire/release 由上面的池单测承载），这里
// 断言「组件读数取自本会话条目」——同 HEAD oid 的两仓各有自己的分支/工作区，渲染结果互不串。

describe('三挂载点组件体 — 静态渲染读数取自本会话条目', () => {
  /** 一条工作区改动行（FileChange 最小形状）。 */
  function change(path: string) {
    return { path, origPath: null, kind: 'modified' as const, x: 'M', y: '.', conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false }
  }

  /** A 在 feature/x 改 1 个文件；B 在 main 改 2 个文件（同 HEAD oid）。 */
  async function setupTwoSessions(): Promise<{ pool: SessionPool; deps: SessionFaceDeps }> {
    const { rpc, pool } = setup()
    const opened: string[] = []
    const deps: SessionFaceDeps = {
      pool,
      graphIntent: createGraphIntentStore(),
      navigator: { openResource: (address) => { opened.push(address) } },
    }
    pool.acquire(A)
    pool.acquire(B)
    await settle()
    rpc.streamOf(A).push(statusFrame(mkSnapshot({
      repoRoot: 'D:/repo-A', clean: false,
      branch: { name: 'feature/x', oid: 'a'.repeat(40), abbrevOid: 'aaaaaaa', upstream: null, ahead: null, behind: null, detached: false, unborn: false },
      unstaged: [change('a-one.ts')],
    })))
    rpc.streamOf(B).push(statusFrame(mkSnapshot({ repoRoot: 'D:/repo-B', clean: false, unstaged: [change('b-one.ts'), change('b-two.ts')] })))
    await settle()
    return { pool, deps }
  }

  it('header 按钮：分支名 / 角标 / 绑定 tooltip 取自本会话条目；无条目 ⇒ 检查态空壳；渲染期零副作用', async () => {
    const { pool, deps } = await setupTwoSessions()
    const renderHeader = (sessionId: string): string =>
      renderToStaticMarkup(createElement(GitHeaderButton, { ...headerFace(deps, sessionId), t }))
    const htmlA = renderHeader(A)
    const htmlB = renderHeader(B)
    expect(htmlA).toContain('data-git-header-state="branch"')
    expect(htmlA).toContain('feature/x')
    expect(htmlA).toContain('data-git-badge="">1<') // 角标 = 本会话工作区改动数
    // 绑定 tooltip（计划 v3 §3.8）：本会话的仓库 + 会话短码。
    expect(htmlA).toContain('title="绑定仓库：D:/repo-A（会话 sess-A）"')
    expect(htmlB).toContain('data-git-header-state="branch"')
    expect(htmlB).not.toContain('feature/x')
    expect(htmlB).toContain('data-git-badge="">2<')
    expect(htmlB).toContain('title="绑定仓库：D:/repo-B（会话 sess-B）"')
    // 无条目的会话：检查态空壳（按钮外形在，菜单面缺席——无 aria-haspopup）。
    const htmlC = renderHeader('sess-C')
    expect(htmlC).toContain('data-git-header-state="checking"')
    expect(htmlC).not.toContain('aria-haspopup')
    expect(pool.peek('sess-C')).toBeUndefined() // 渲染不 acquire
    expect(pool.peek(A)?.refs).toBe(1)
    expect(pool.peek(B)?.refs).toBe(1)
    pool.disposeAll()
  })

  it('变更 tab：会话坐标取 inject 首参（contentId 只做形状校验）——行清单与绑定条取自该会话条目', async () => {
    const { pool, deps } = await setupTwoSessions()
    const renderChanges = (sessionId: string, contentId: string): string => {
      const face = changesFace(deps, sessionId)
      const tab = createChangesTabStore().create()
      const props = {
        t,
        sessionId,
        pool: face.pool,
        openFileHistory: face.openFileHistory,
        useTabInfo: () => ({ tab: { contentId } }),
        useStore: (selector: (state: unknown) => unknown) => selector(tab.getSnapshot()),
        actions: tab.actions,
      } as unknown as GitChangesTabProps
      return renderToStaticMarkup(createElement(GitChangesTab, props))
    }
    const htmlA = renderChanges(A, gitChangesAddress(A))
    expect(htmlA).toContain('data-git-changes-session="sess-A"')
    expect(htmlA).toContain('data-git-change-path="a-one.ts"')
    expect(htmlA).not.toContain('b-one.ts')
    expect(htmlA).toContain('D:/repo-A')
    const htmlB = renderChanges(B, gitChangesAddress(B))
    expect(htmlB).toContain('data-git-changes-session="sess-B"')
    expect(htmlB).toContain('data-git-change-path="b-one.ts"')
    expect(htmlB).toContain('data-git-change-path="b-two.ts"')
    expect(htmlB).not.toContain('a-one.ts')
    expect(htmlB).toContain('D:/repo-B')
    // 非本插件铸造的地址：组件纵深防御 fail loud（tab 定义的 canOpen 已挡在前）。
    expect(() => renderChanges(A, 'dsh-resource://git-changes/session/')).toThrow(/not a git-changes address/u)
    // 池中无条目（未 acquire 过的会话）⇒ 检查态空帧。
    expect(renderChanges('sess-C', gitChangesAddress('sess-C'))).toContain('data-git-changes-empty="checking"')
    expect(pool.peek('sess-C')).toBeUndefined()
    pool.disposeAll()
  })

  it('评审修复（跨会话）：A 会话的面板里落进 B 的地址 ⇒ 仍渲染 A 的条目，绝不取 B 的状态', async () => {
    const { pool, deps } = await setupTwoSessions()
    const face = changesFace(deps, A)
    const tab = createChangesTabStore().create()
    const props = {
      t,
      sessionId: A,
      pool: face.pool,
      openFileHistory: face.openFileHistory,
      // openResource 把地址放进**当前在屏会话**的面板——地址尾段与 body 的会话可以不一致。
      useTabInfo: () => ({ tab: { contentId: gitChangesAddress(B) } }),
      useStore: (selector: (state: unknown) => unknown) => selector(tab.getSnapshot()),
      actions: tab.actions,
    } as unknown as GitChangesTabProps
    const html = renderToStaticMarkup(createElement(GitChangesTab, props))
    expect(html).toContain('data-git-changes-session="sess-A"')
    expect(html).toContain('data-git-change-path="a-one.ts"')
    expect(html).not.toContain('b-one.ts')
    expect(html).toContain('D:/repo-A')
    expect(html).not.toContain('D:/repo-B')
    pool.disposeAll()
  })

  it('UI 批次 C1：header / 变更 tab 的 no-session 帧与 disposed 错误帧（pending 帧锚点不变）', async () => {
    const { pool, deps } = await setupTwoSessions()
    const renderHeader = (sessionId: string): string =>
      renderToStaticMarkup(createElement(GitHeaderButton, { ...headerFace(deps, sessionId), t }))
    const renderChanges = (sessionId: string, contentId: string): string => {
      const face = changesFace(deps, sessionId)
      const tab = createChangesTabStore().create()
      const props = {
        t,
        sessionId,
        pool: face.pool,
        openFileHistory: face.openFileHistory,
        useTabInfo: () => ({ tab: { contentId } }),
        useStore: (selector: (state: unknown) => unknown) => selector(tab.getSnapshot()),
        actions: tab.actions,
      } as unknown as GitChangesTabProps
      return renderToStaticMarkup(createElement(GitChangesTab, props))
    }
    // 无会话坐标（'' 是运行期唯一形态；null 与 '' 同口径）：新帧、禁用、无 aria-haspopup。
    const headerNone = renderHeader('')
    expect(headerNone).toContain('data-git-header-state="no-session"')
    expect(headerNone).not.toContain('aria-haspopup')
    expect(headerNone).toContain('disabled')
    // 变更 tab：地址只做形状校验，会话坐标恒取 inject 首参。
    expect(renderChanges('', gitChangesAddress(A))).toContain('data-git-changes-empty="no-session"')
    // pending 帧与锚点完全不变（池中无该会话条目）。
    expect(renderHeader('sess-C')).toContain('data-git-header-state="checking"')
    expect(renderChanges('sess-C', gitChangesAddress('sess-C'))).toContain('data-git-changes-empty="checking"')
    // disposeAll 之后：两个挂载点落错误帧（role=alert），不再渲染已 dispose 的死条目。
    pool.disposeAll()
    const headerDisposed = renderHeader(A)
    expect(headerDisposed).toContain('data-git-header-state="disposed"')
    expect(headerDisposed).toContain('role="alert"')
    expect(headerDisposed).not.toContain('aria-haspopup')
    const changesDisposed = renderChanges(A, gitChangesAddress(A))
    expect(changesDisposed).toContain('data-git-changes-empty="disposed"')
    expect(changesDisposed).toContain('role="alert"')
    expect(changesDisposed).not.toContain('data-git-change-path')
  })
})
