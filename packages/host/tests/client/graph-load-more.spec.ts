/**
 * UI 批次 D · WS-C：提交图 tab 键盘可达分页（D2）——列表尾部的「加载更多」按钮。
 *
 * 断言四项（rail WS-C）：
 *   ① hasMore && !inFlight → 出现 data-git-graph-load-more、是 <button、文本为
 *      zhT('graph.loadMoreAction')，且在 markup 中位于最后一个 data-git-graph-list 之后；
 *   ② loadMoreInFlight → 无按钮且保留 data-git-graph-status="more"；
 *   ③ hasMore:false → 无按钮；
 *   ④ 源码锚回归：git-graph-tab.tsx 仍含 'ArrowDown ArrowUp' 与 aria-keyshortcuts='Enter'。
 *
 * 范式同 wip-node.spec.ts：真实 GitGraphTab + FakePoolRpc + renderToStaticMarkup，
 * 直接驱动会话条目内的图 store 状态（SSR 不执行 effect——按钮渲染条件只看 store 快照）。
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { CommitInfo, LogPage } from 'dsh-gitkit/types'
import { GitGraphTab } from '../../src/client/components/git-graph-tab.tsx'
import type { GitGraphTabProps } from '../../src/client/components/git-graph-tab.tsx'
import type { GitRpcFace } from '../../src/client/remote/mount.ts'
import { graphFace } from '../../src/client/session-faces.ts'
import type { SessionFaceDeps } from '../../src/client/session-faces.ts'
import { createSessionPool } from '../../src/client/session-pool.ts'
import type { SessionStores } from '../../src/client/session-pool.ts'
import { createGraphIntentStore } from '../../src/client/store/graph-intent-store.ts'
import { FakePoolRpc, mkSnapshot, settle, statusFrame, zhT } from './support.ts'

// GitGraphTab 的传递 import 链（对话框/面板 → @deepseek-ai/dsh-client-ui-primitives）在
// 真机走注入 require 的 externals（本仓未装 peer）——support.uiPrimitivesStub 顶住模块装载。
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => (await import('./support.ts')).uiPrimitivesStub())

/** 真词典 t（zh；support.zhT）。 */
const t = zhT as unknown as TranslateNS<'git'>

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const graphTabSource = (): Promise<string> =>
  readFile(path.join(repoRoot, 'packages', 'host', 'src', 'client', 'components', 'git-graph-tab.tsx'), 'utf8')

function commitInfo(oid: string): CommitInfo {
  return {
    oid,
    parents: [],
    authorName: 'tester',
    authorEmail: 'tester@example.com',
    authoredAt: '2026-01-01T00:00:00Z',
    committedAt: '2026-01-01T00:00:00Z',
    subject: `subject ${oid}`,
    body: '',
  }
}

function page(hasMore: boolean): LogPage {
  return { commits: [commitInfo('a'.repeat(40))], hasMore, skipUsed: 0, limitUsed: 50 }
}

/** 会话池 + 根级意图通道（wip-node.spec 同款）；log 首页 hasMore 由用例给定，
 *  第二页（skip > 0）永不落地——制造 loadMoreInFlight 窗口。 */
function setup(hasMore: boolean) {
  const rpc = new FakePoolRpc()
  rpc.on('log', (_sessionId, options) => {
    const skip = (options as { skip?: number } | undefined)?.skip ?? 0
    if (skip > 0) return new Promise<never>(() => {})
    return { ok: true, value: page(hasMore) }
  })
  rpc.on('refs', () => ({ ok: true, value: { refs: [], head: { kind: 'branch', name: 'main', oid: 'a'.repeat(40) } } }))
  const pool = createSessionPool(rpc as unknown as GitRpcFace, { onOpenFailed: () => {} })
  const graphIntent = createGraphIntentStore()
  const deps: SessionFaceDeps = { pool, graphIntent, navigator: { openResource: () => {} } }
  return { rpc, pool, graphIntent, deps }
}

/** 首帧状态帧 → 图 store 首页 log 落地（settle 排空异步链）；返回会话条目继续驱动 store。 */
async function acquireLoaded(
  pool: ReturnType<typeof createSessionPool>,
  rpc: FakePoolRpc,
  sessionId: string,
): Promise<SessionStores> {
  const entry = pool.acquire(sessionId)
  await settle()
  rpc.streamOf(sessionId).push(statusFrame(mkSnapshot({ clean: true })))
  await settle()
  return entry
}

function renderTab(env: ReturnType<typeof setup>, sessionId: string): string {
  const tabState = { selectedOid: null as string | null, detailPath: null as string | null }
  const face = graphFace(env.deps, sessionId)
  const props = {
    t,
    sessionId,
    pool: env.pool,
    graphIntent: env.graphIntent,
    openChanges: face.openChanges,
    useStore: <S,>(selector: (state: typeof tabState) => S): S => selector(tabState),
    actions: { select: () => {}, openDetailPath: () => {} },
  } as unknown as GitGraphTabProps
  return renderToStaticMarkup(createElement(GitGraphTab, props))
}

describe('UI 批次 D · WS-C：提交图 tab 键盘可达分页（D2）', () => {
  it('① hasMore && !inFlight → 出现 data-git-graph-load-more 按钮，文本为 graph.loadMoreAction，位于最后一个 data-git-graph-list 之后', async () => {
    const env = setup(true)
    await acquireLoaded(env.pool, env.rpc, 'sess-A')
    const html = renderTab(env, 'sess-A')
    expect(html).toContain('data-git-graph-load-more')
    // 原生 <button>（无额外 aria-label/tabIndex/aria-keyshortcuts——可访问名 = 可见文本）。
    expect(html).toMatch(/<button[^>]*data-git-graph-load-more/)
    expect(html).toContain(`>${zhT('graph.loadMoreAction')}</button>`)
    expect(zhT('graph.loadMoreAction')).toBe('加载更多提交')
    expect(html).not.toContain('aria-label="加载更多提交"')
    // 位置：最后一个 data-git-graph-list 之后的兄弟节点。
    const listAt = html.lastIndexOf('data-git-graph-list')
    const buttonAt = html.lastIndexOf('data-git-graph-load-more')
    expect(listAt).toBeGreaterThan(-1)
    expect(buttonAt).toBeGreaterThan(listAt)
    env.pool.disposeAll()
  })

  it('② loadMoreInFlight → 无按钮且保留 data-git-graph-status="more"', async () => {
    const env = setup(true)
    const entry = await acquireLoaded(env.pool, env.rpc, 'sess-A')
    // 首页已落地（hasMore=true）；触发 loadMore 后第二页挂起——同步置位 loadMoreInFlight。
    void entry.graph.loadMore()
    expect(entry.graph.store.getSnapshot().log.loadMoreInFlight).toBe(true)
    const html = renderTab(env, 'sess-A')
    expect(html).not.toContain('data-git-graph-load-more')
    expect(html).toContain('data-git-graph-status="more"')
    env.pool.disposeAll()
  })

  it('③ hasMore:false → 无按钮（也不出现在途段落）', async () => {
    const env = setup(false)
    await acquireLoaded(env.pool, env.rpc, 'sess-A')
    const html = renderTab(env, 'sess-A')
    expect(html).not.toContain('data-git-graph-load-more')
    expect(html).not.toContain('data-git-graph-status="more"')
    env.pool.disposeAll()
  })

  it('④ 源码锚回归：git-graph-tab.tsx 仍含 ArrowDown ArrowUp 与 aria-keyshortcuts=\'Enter\'', async () => {
    const source = await graphTabSource()
    expect(source).toContain("'ArrowDown ArrowUp'")
    expect(source).toContain("aria-keyshortcuts='Enter'")
  })
})
