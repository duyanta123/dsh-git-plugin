/**
 * 图首页「未提交改动」合成节点纯视图模型测试（V2 批次二 [38]；plan §4.7 client
 * 纯函数范式）：clean 不渲染 / 无仓库与检查中不渲染 / 四组计数合成（数据 = status
 * 快照四组计数 + HEAD oid）/ 点击意图 = open-changes。
 *
 * **0.5.0 会话池化**（提交序列 7；计划 v3 §7.2「会话域地址与 WIP 跳转」）：WIP 行的
 * 点击跳转改会话版——`openChanges` 由 session-faces 以图 tab 的会话铸造（会话域
 * 地址，不再用静态地址）。文件末两层断言：跳转闭包按会话铸造（记录桩）；真实
 * GitGraphTab 的 react-dom/server 静态渲染——WIP 行取自本会话条目，两会话各自计数
 * 互不串（仓库无 jsdom 基建，effect 半不执行——由 tests/session-pool.spec 的池单测承载）。
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { GitStatusSnapshot } from 'dsh-gitkit/types'
import { gitChangesAddress, gitGraphAddress } from '../../src/client/addresses.ts'
import { GitGraphTab } from '../../src/client/components/git-graph-tab.tsx'
import type { GitGraphTabProps } from '../../src/client/components/git-graph-tab.tsx'
import type { GitRpcFace } from '../../src/client/remote/mount.ts'
import { graphFace, headerFace } from '../../src/client/session-faces.ts'
import type { SessionFaceDeps } from '../../src/client/session-faces.ts'
import { createSessionPool } from '../../src/client/session-pool.ts'
import { createGraphIntentStore } from '../../src/client/store/graph-intent-store.ts'
import { wipNodeViewModel } from '../../src/client/wip-node.ts'
import { FakePoolRpc, mkSnapshot, settle, statusFrame, zhT } from './support.ts'

// GitGraphTab 的传递 import 链（对话框/面板 → @deepseek-ai/dsh-client-ui-primitives）在
// 真机走注入 require 的 externals（本仓未装 peer）——support.uiPrimitivesStub 顶住模块
// 装载即可。本套用例只渲染首页 WIP 行：条件渲染的子面板（对话框/详情/对比）不出现。
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => (await import('./support.ts')).uiPrimitivesStub())

/** 真词典 t（zh；support.zhT）。 */
const t = zhT as unknown as TranslateNS<'git'>

function change(path: string) {
  return { path, origPath: null, kind: 'modified' as const, x: 'M', y: '.', conflicted: false, binary: false, additions: 1, deletions: 0, submodule: false }
}

function snapshot(overrides: Partial<GitStatusSnapshot> = {}): GitStatusSnapshot {
  return {
    repoRoot: 'D:/repo',
    generatedAt: '2026-11-08T00:00:00.000Z',
    branch: {
      name: 'main', oid: 'a'.repeat(40), abbrevOid: 'aaaaaaa', upstream: 'origin/main',
      ahead: 0, behind: 0, detached: false, unborn: false,
    },
    staged: [], unstaged: [], untracked: [], conflicted: [], clean: true, workspaceOverride: false,
    ...overrides,
  }
}

describe('wipNodeViewModel — 渲染闸（clean/不可用/检查中 ⇒ null 不渲染）', () => {
  it('clean === true ⇒ null（[38] 交付口径：干净工作区不渲染）', () => {
    expect(wipNodeViewModel({ available: true, checking: false, status: snapshot() })).toBeNull()
  })

  it('快照未就绪 / 仓库不可用 / 检查中 ⇒ null', () => {
    expect(wipNodeViewModel({ available: true, checking: false, status: null })).toBeNull()
    expect(wipNodeViewModel({ available: false, checking: false, status: snapshot({ clean: false }) })).toBeNull()
    expect(wipNodeViewModel({ available: true, checking: true, status: snapshot({ clean: false }) })).toBeNull()
  })
})

describe('wipNodeViewModel — 计数合成（纯 client，零 host 变更）', () => {
  it('四组计数 + HEAD oid + 去重总数（UU 跨组去重）+ 点击意图', () => {
    const view = wipNodeViewModel({
      available: true,
      checking: false,
      status: snapshot({
        clean: false,
        staged: [change('a.ts')],
        unstaged: [change('b.ts'), change('c.ts')],
        untracked: [change('d.ts')],
        conflicted: [change('c.ts')],
      }),
    })
    expect(view).not.toBeNull()
    expect(view!.headOid).toBe('a'.repeat(40))
    expect(view!.counts).toEqual({ staged: 1, unstaged: 2, untracked: 1, conflicted: 1 })
    // 去重路径总数：a/b/c/d 四条（c.ts 在 unstaged 与 conflicted 重复）。
    expect(view!.total).toBe(4)
    expect(view!.labelKey).toBe('graph.wip.label')
    expect(view!.countsKey).toBe('graph.wip.counts')
    expect(view!.params).toEqual({ staged: 1, unstaged: 2, untracked: 1, conflicted: 1 })
    expect(view!.intent).toBe('open-changes')
  })

  it('unborn 分支（HEAD oid null）+ 仅 untracked ⇒ 合成行仍渲染', () => {
    const view = wipNodeViewModel({
      available: true,
      checking: false,
      status: snapshot({
        clean: false,
        branch: {
          name: 'main', oid: null, abbrevOid: null, upstream: null,
          ahead: null, behind: null, detached: false, unborn: true,
        },
        untracked: [change('d.ts')],
      }),
    })
    expect(view).not.toBeNull()
    expect(view!.headOid).toBeNull()
    expect(view!.total).toBe(1)
  })
})

// ── 0.5.0 WIP 跳转会话版（提交序列 7；计划 v3 §7.2「会话域地址与 WIP 跳转」）──────────

describe('0.5.0 — WIP 跳转会话版（openChanges 由 session-faces 按图 tab 的会话铸造）', () => {
  /** 会话池 + 记录桩导航（openResource 出口）+ 根级意图通道。 */
  function setup() {
    const rpc = new FakePoolRpc()
    rpc.on('log', () => ({ ok: true, value: { commits: [], hasMore: false, skipUsed: 0, limitUsed: 50 } }))
    rpc.on('refs', () => ({ ok: true, value: { refs: [], head: { kind: 'branch', name: 'main', oid: 'a'.repeat(40) } } }))
    const pool = createSessionPool(rpc as unknown as GitRpcFace, { onOpenFailed: () => {} })
    const graphIntent = createGraphIntentStore()
    const opened: string[] = []
    const deps: SessionFaceDeps = { pool, graphIntent, navigator: { openResource: (address) => { opened.push(address) } } }
    return { rpc, pool, graphIntent, deps, opened }
  }

  it('跳转闭包按会话铸造：图 tab 的 openChanges 与 header 的「提交图」打开的都是各自会话的地址（旧静态地址不再铸造）', () => {
    const { deps, opened, pool } = setup()
    graphFace(deps, 'sess-A').openChanges()
    graphFace(deps, 'sess-B').openChanges()
    headerFace(deps, 'sess-A').openGraphPanel()
    headerFace(deps, 'sess-B').openChangesPanel()
    expect(opened).toEqual([
      gitChangesAddress('sess-A'),
      gitChangesAddress('sess-B'),
      gitGraphAddress('sess-A'),
      gitChangesAddress('sess-B'),
    ])
    expect(opened[0]).toBe('dsh-resource://git-changes/session/sess-A')
    expect(opened[2]).toBe('dsh-resource://dsh-plugin.git/graph/sess-A')
    // 0.4.x 的静态图地址（R5：只读兼容一版）不再被任何导航闭包铸造。
    expect(opened).not.toContain('dsh-resource://dsh-plugin.git/graph')
    pool.disposeAll()
  })

  it('真实 GitGraphTab 静态渲染：WIP 行取自本会话条目——两会话同 HEAD oid、各自计数互不串', async () => {
    const { rpc, pool, graphIntent, deps } = setup()
    const a = pool.acquire('sess-A')
    const b = pool.acquire('sess-B')
    await settle()
    // 两仓同 HEAD oid（'a'×40）、不同工作区：A 暂存 1；B 更改 2 + 未跟踪 1。
    rpc.streamOf('sess-A').push(statusFrame(mkSnapshot({ repoRoot: 'D:/repo-A', clean: false, staged: [change('a.ts')] })))
    rpc.streamOf('sess-B').push(statusFrame(mkSnapshot({
      repoRoot: 'D:/repo-B', clean: false,
      unstaged: [change('x.ts'), change('y.ts')], untracked: [change('z.ts')],
    })))
    await settle()
    // 槽位 UI store 的最小替身（PropsStore：选择态——静态渲染只读）。
    const renderTab = (sessionId: string): string => {
      const tabState = { selectedOid: null as string | null, detailPath: null as string | null }
      const face = graphFace(deps, sessionId)
      const props = {
        t,
        sessionId,
        pool,
        graphIntent,
        openChanges: face.openChanges,
        useStore: <S,>(selector: (state: typeof tabState) => S): S => selector(tabState),
        actions: { select: () => {}, openDetailPath: () => {} },
      } as unknown as GitGraphTabProps
      return renderToStaticMarkup(createElement(GitGraphTab, props))
    }
    const htmlA = renderTab('sess-A')
    const htmlB = renderTab('sess-B')
    for (const html of [htmlA, htmlB]) {
      expect(html).toContain('data-git-graph-tab')
      expect(html).toContain('data-git-graph-wip')
      expect(html).toContain('未提交的更改')
    }
    // 各自的计数（图首页 WIP 行 = 本会话 status 快照四组计数）。
    expect(htmlA).toContain('已暂存 1 · 更改 0 · 未跟踪 0 · 冲突 0')
    expect(htmlB).toContain('已暂存 0 · 更改 2 · 未跟踪 1 · 冲突 0')
    // 条目未 acquire 过的会话：检查态空帧（不渲染 WIP 行）。
    expect(renderTab('sess-C')).toContain('data-git-graph-status="checking"')
    expect(a.source.store.getSnapshot().status?.repoRoot).toBe('D:/repo-A')
    expect(b.source.store.getSnapshot().status?.repoRoot).toBe('D:/repo-B')
    pool.disposeAll()
  })

  it('UI 批次 C1：图 tab 的 no-session 帧与 disposed 错误帧（pending 帧锚点不变）', async () => {
    const { pool, graphIntent, deps } = setup()
    pool.acquire('sess-A')
    await settle()
    const renderTab = (sessionId: string): string => {
      const tabState = { selectedOid: null as string | null, detailPath: null as string | null }
      const face = graphFace(deps, sessionId)
      const props = {
        t,
        sessionId,
        pool,
        graphIntent,
        openChanges: face.openChanges,
        useStore: <S,>(selector: (state: typeof tabState) => S): S => selector(tabState),
        actions: { select: () => {}, openDetailPath: () => {} },
      } as unknown as GitGraphTabProps
      return renderToStaticMarkup(createElement(GitGraphTab, props))
    }
    // 无会话坐标（'' 是运行期唯一形态；null 与 '' 同口径）。
    expect(renderTab('')).toContain('data-git-graph-status="no-session"')
    // pending 帧与锚点完全不变（池中无该会话条目）。
    expect(renderTab('sess-C')).toContain('data-git-graph-status="checking"')
    // disposeAll 之后：落错误帧（role=alert），不再渲染已 dispose 的死条目。
    pool.disposeAll()
    const disposed = renderTab('sess-A')
    expect(disposed).toContain('data-git-graph-status="disposed"')
    expect(disposed).toContain('role="alert"')
    expect(disposed).not.toContain('data-git-graph-tab')
  })
})
