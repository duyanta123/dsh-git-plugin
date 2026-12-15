/**
 * UI 批次 D · WS-E：C5/C6 补 spec（D5 补测——C5 adminBusy 在途指示、C6 播报与脏态关闭守卫）。
 *
 * 覆盖内容（rail WS-E 节）：
 *   ① header 按钮空闲态静态渲染：播报区 `<p data-git-header-announce>` 四属性在位
 *      （dsh-git-visually-hidden / role=status / aria-live=polite）且无子节点；按钮
 *      `aria-busy="false"` 且无 `data-git-header-busy`；
 *   ② 变更面板静态渲染：播报区 `<p data-git-changes-announce>` 四属性在位且空闲无子节点；
 *   ③ 提交 / 推送 / PR 三个终态播报面 + C6 关闭守卫接线：源码锚断言（这些播报/终态由
 *      useState / useDialogAction 运行期值驱动，react-dom/server 静态渲染驱动不了——
 *      沿用 loader-composition.spec.ts 的源码锚写法）；
 *   ④ GitCommitDialog 既有源码锚保真（Control+Enter Meta+Enter / aria-keyshortcuts='Escape'
 *      / data-git-commit-dialog= / data-modal-autofocus）+ 纯函数接线（commitDialogDirty /
 *      commitCloseDecision 是本文件唯一实现来源，旧 isDirty 闭包不再存在）。
 *
 * 静态渲染沿用 a11y-controls.spec.ts:16-31 的写法（FakePoolRpc + 业务面 + zhT +
 * uiPrimitivesStub + renderToStaticMarkup），不引入 jsdom。
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { gitChangesAddress } from '../../src/client/addresses.ts'
import { GitChangesTab } from '../../src/client/components/GitChangesTab.tsx'
import type { GitChangesTabProps } from '../../src/client/components/GitChangesTab.tsx'
import { GitHeaderButton } from '../../src/client/components/GitHeaderButton.tsx'
import { gitEn, gitZh } from '../../src/client/locales.ts'
import type { GitRpcFace } from '../../src/client/remote/mount.ts'
import { changesFace, headerFace } from '../../src/client/session-faces.ts'
import type { SessionFaceDeps } from '../../src/client/session-faces.ts'
import { createSessionPool } from '../../src/client/session-pool.ts'
import type { SessionPool } from '../../src/client/session-pool.ts'
import { createChangesTabStore } from '../../src/client/store/changes-tab-store.ts'
import { createGraphIntentStore } from '../../src/client/store/graph-intent-store.ts'
import { FakePoolRpc, mkSnapshot, settle, statusFrame, zhT } from './support.ts'

// 组件体静态渲染只断言本插件自己的标记：ui-primitives 换成 support.uiPrimitivesStub
// （Menu 只渲染 anchor——菜单分组断言在 header-menu.spec.ts 纯函数面，不靠 SSR）。
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => (await import('./support.ts')).uiPrimitivesStub())

/** 真词典 t（zh；support.zhT）。 */
const t = zhT as unknown as TranslateNS<'git'>

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function clientSrc(rel: string): string {
  return path.join(repoRoot, 'packages', 'host', 'src', 'client', rel)
}

async function readText(abs: string): Promise<string> {
  return readFile(abs, 'utf8')
}

/** 静态标记里的一个开标签（名 + 属性表）。 */
interface OpenTag {
  name: string
  attrs: Record<string, string>
}

/** 静态标记里全部开标签（与 a11y-controls.spec.ts 同款 helper）。 */
function openTags(html: string): OpenTag[] {
  const tags: OpenTag[] = []
  for (const match of html.matchAll(/<([A-Za-z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g)) {
    const attrs: Record<string, string> = {}
    for (const attr of (match[2] ?? '').matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      attrs[attr[1] ?? ''] = attr[2] ?? ''
    }
    tags.push({ name: match[1] ?? '', attrs })
  }
  return tags
}

/** 恰有一个携带该属性（value 省略 = 只看属性在场）的开标签；多于/少于一个即 fail loud。 */
function onlyTag(html: string, attr: string, value?: string): OpenTag {
  const found = openTags(html).filter((tag) => (value === undefined ? attr in tag.attrs : tag.attrs[attr] === value))
  const label = value === undefined ? attr : `${attr}="${value}"`
  expect(found, `${label} 应恰有一个开标签（实际 ${found.length} 个）`).toHaveLength(1)
  return found[0]!
}

/** 一条工作区改动行（FileChange 最小形状）。 */
function change(path: string) {
  return {
    path, origPath: null, kind: 'modified' as const, x: 'M', y: '.', conflicted: false,
    binary: false, additions: 1, deletions: 0, submodule: false,
  }
}

/** 一个就绪会话（池 + 假 rpc + 状态帧已推）：header 与变更面板都渲染就绪态。 */
async function setupReady(): Promise<{ pool: SessionPool; deps: SessionFaceDeps }> {
  const sessionId = 'sess-A'
  const rpc = new FakePoolRpc()
  const pool = createSessionPool(rpc as unknown as GitRpcFace, { onOpenFailed: () => {} })
  const deps: SessionFaceDeps = {
    pool,
    graphIntent: createGraphIntentStore(),
    navigator: { openResource: () => {} },
  }
  pool.acquire(sessionId)
  await settle()
  rpc.streamOf(sessionId).push(statusFrame(mkSnapshot({
    repoRoot: 'D:/repo', clean: false, unstaged: [change('a-one.ts')],
  })))
  await settle()
  return { pool, deps }
}

describe('C5/C6 header 播报区与空闲态（静态渲染）', () => {
  it('就绪空闲态：data-git-header-announce 播报区四属性在位且无子节点；按钮 aria-busy="false" 且无 data-git-header-busy', async () => {
    const { pool, deps } = await setupReady()
    const html = renderToStaticMarkup(createElement(GitHeaderButton, { ...headerFace(deps, 'sess-A'), t }))

    const announce = onlyTag(html, 'data-git-header-announce')
    expect(announce.name).toBe('p')
    expect(announce.attrs['class']).toBe('dsh-git-visually-hidden')
    expect(announce.attrs['role']).toBe('status')
    expect(announce.attrs['aria-live']).toBe('polite')
    // 空闲态无播报：keyed span 不渲染，播报区为空节点。
    expect(html).toMatch(/<p[^>]*data-git-header-announce=""[^>]*><\/p>/u)

    // 空闲态按钮（菜单 anchor）：aria-busy="false"；data-git-header-busy 属性缺席。
    const toggle = onlyTag(html, 'aria-haspopup', 'menu')
    expect(toggle.name).toBe('button')
    expect(toggle.attrs['aria-busy']).toBe('false')
    expect('data-git-header-busy' in toggle.attrs).toBe(false)
    expect(toggle.attrs['data-git-header-state']).toBe('branch')
    expect(html).toContain('data-git-header-state="branch"')
    pool.disposeAll()
  })
})

describe('C6 变更面板播报区（静态渲染）', () => {
  it('就绪态：data-git-changes-announce 播报区四属性在位且空闲无子节点', async () => {
    const { pool, deps } = await setupReady()
    const sessionId = 'sess-A'
    const face = changesFace(deps, sessionId)
    const tab = createChangesTabStore().create()
    const props = {
      t,
      sessionId,
      pool: face.pool,
      openFileHistory: face.openFileHistory,
      useTabInfo: () => ({ tab: { contentId: gitChangesAddress(sessionId) } }),
      useStore: (selector: (state: unknown) => unknown) => selector(tab.getSnapshot()),
      actions: tab.actions,
    } as unknown as GitChangesTabProps
    const html = renderToStaticMarkup(createElement(GitChangesTab, props))

    // 就绪态（改动行已渲染——不是检查态空帧）。
    expect(html).toContain('data-git-change-path="a-one.ts"')
    const announce = onlyTag(html, 'data-git-changes-announce')
    expect(announce.name).toBe('p')
    expect(announce.attrs['class']).toBe('dsh-git-visually-hidden')
    expect(announce.attrs['role']).toBe('status')
    expect(announce.attrs['aria-live']).toBe('polite')
    // 空闲态无播报：keyed span 不渲染，播报区为空节点。
    expect(html).toMatch(/<p[^>]*data-git-changes-announce=""[^>]*><\/p>/u)
    pool.disposeAll()
  })
})

describe('C5/C6 播报与终态源码锚（值由 useState/useDialogAction 驱动，SSR 驱动不了）', () => {
  it('header 播报接线：announce 五类直跑动作成功键 + keyed span 渲染（t 词典，无裸文案）', async () => {
    const header = await readText(clientSrc('components/GitHeaderButton.tsx'))
    expect(header).toContain("announce('header.done.branchSwitch', { name })")
    expect(header).toContain("announce('header.done.branchDelete', { name })")
    expect(header).toContain("announce('push.done')")
    expect(header).toContain("announce('header.done.initRepo')")
    expect(header).toContain("announce('header.done.pull')")
    expect(header).toContain("announce('header.done.fetch')")
    expect(header).toContain("role='status' aria-live='polite' data-git-header-announce=''")
    expect(header).toContain('{announcement !== null && <span key={announcement.seq}>{t(announcement.key, announcement.params)}</span>}')
    // C5 在途属性（adminBusy 真时 SSR 才出 data-git-header-busy，静态渲染覆盖不到该分支）。
    expect(header).toContain('aria-busy={adminBusy}')
    expect(header).toContain("data-git-header-busy={adminBusy ? '' : undefined}")
    // 五键 zh/en 同步在位（zh 权威键集；WS-E 不新增键）。
    for (const key of [
      'header.done.branchSwitch', 'header.done.branchDelete', 'header.done.initRepo',
      'header.done.pull', 'header.done.fetch',
    ] as const) {
      expect(gitZh[key], key).toBeTruthy()
      expect(gitEn[key], key).toBeTruthy()
    }
  })

  it('变更面板播报接线：stage/unstage/discard 成功各自 announce（仅 result.ok）', async () => {
    const changes = await readText(clientSrc('components/GitChangesTab.tsx'))
    expect(changes).toContain("announce('changes.announce.stage', paths.length)")
    expect(changes).toContain("announce('changes.announce.unstage', paths.length)")
    expect(changes).toContain("announce('changes.announce.discard', paths.length)")
    expect(changes).toContain("role='status' aria-live='polite' data-git-changes-announce=''")
    for (const key of ['changes.announce.stage', 'changes.announce.unstage', 'changes.announce.discard'] as const) {
      expect(gitZh[key], key).toBeTruthy()
      expect(gitEn[key], key).toBeTruthy()
    }
  })

  it('提交终态播报面：view.succeeded 分支内 role=status + data-git-commit-done + commit.done', async () => {
    const dialog = await readText(clientSrc('components/GitCommitDialog.tsx'))
    expect(dialog).toContain('{view.succeeded && (')
    expect(dialog).toContain("role='status' data-git-commit-done=''>{t('commit.done')}</p>")
    expect(dialog).toContain("className='dsh-git-commit-dialog__done'")
    expect(gitZh['commit.done']).toBeTruthy()
    expect(gitEn['commit.done']).toBeTruthy()
  })

  it('推送终态播报面：pushed 分支内 role=status + data-git-push-done + push.done', async () => {
    const push = await readText(clientSrc('components/GitPushDialog.tsx'))
    expect(push).toContain('if (pushed) {')
    expect(push).toContain("role='status' data-git-push-done=''>{t('push.done')}</p>")
    expect(push).toContain("className='dsh-git-push-dialog__done'")
    expect(gitZh['push.done']).toBeTruthy()
    expect(gitEn['push.done']).toBeTruthy()
  })

  it('PR 成功终态播报面：createdUrl 分支内 data-git-pr-success + role=status + pr.success', async () => {
    const pr = await readText(clientSrc('components/GitPrDialog.tsx'))
    expect(pr).toContain('createdUrl !== null ?')
    expect(pr).toContain("data-git-pr-success=''")
    expect(pr).toContain("role='status'>{t('pr.success')}</p>")
    const branchAt = pr.indexOf('createdUrl !== null ?')
    expect(pr.indexOf("data-git-pr-success=''")).toBeGreaterThan(branchAt)
    expect(gitZh['pr.success']).toBeTruthy()
    expect(gitEn['pr.success']).toBeTruthy()
  })

  it('C6 脏态关闭守卫接线：GitCommitDialog 走 commitDialogDirty / commitCloseDecision；既有源码锚保真', async () => {
    const dialog = await readText(clientSrc('components/GitCommitDialog.tsx'))
    // 纯函数接线（本文件不再自行计算 isDirty / 裁决分支）。
    expect(dialog).toContain('commitDialogDirty({')
    expect(dialog).toContain('trailerCount: trailerLines(trailers).length,')
    expect(dialog).toContain('commitCloseDecision({ pending, succeeded: view.succeeded, dirty })')
    expect(dialog).toContain("if (decision === 'blocked') return")
    expect(dialog).toContain("if (decision === 'close') {")
    expect(dialog).not.toContain('const isDirty = !view.messageEmpty')
    // 既有源码锚保真（loader-composition.spec.ts 的同一组锚点在窄门禁里也复核）。
    expect(dialog).toContain("aria-keyshortcuts={defaultAction === 'commit' ? 'Control+Enter Meta+Enter' : undefined}")
    expect(dialog).toContain("aria-keyshortcuts={defaultAction === 'commit-push' ? 'Control+Enter Meta+Enter' : undefined}")
    expect(dialog).toContain("aria-keyshortcuts='Escape'")
    expect(dialog).toContain("data-git-commit-dialog=''")
    expect(dialog).toContain("data-modal-autofocus=''")
  })
})
