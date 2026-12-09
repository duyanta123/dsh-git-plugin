/**
 * 推送对话框纯视图模型测试（V2 批次一 [27][57]；plan §3.7 client 纯函数范式）：
 *   - remote picker 可见性路由纯函数（pushRoute：remotes>1 走对话框，≤1 直推——
 *     原 needsPushDialog 已删除（测试消费的死代码），本 spec 改测语义相同的
 *     admin-face.pushRoute，GitHeaderButton 运行期消费同一函数）；
 *   - force→danger 闸状态机（pushDialogView.forceGate：force 勾选 → 确认转 danger
 *     二次确认；勾选闸过 → options 组装 force+acknowledged——host 守卫的双闸 UI 半）；
 *   - setUpstream 提示行、分支可用闸、options 组装（remote 目标直传）。
 *
 * **0.5.0 会话级改造**（提交序列 7；计划 v3 §3.7 / 风险 R6）：错误条带动作位——
 * `git/scope-unavailable`（会话归档后打开中的对话框）/ `gateway/service-unavailable`
 * 的 retry 重放最近失败的步骤。文件末两层断言：组件静态渲染冒烟（react-dom/server，
 * effect 半不可驱动）+ 接线锚（源码文本——交互半无渲染基建，与 changes-ops-face.spec
 * 的诚实登记同款）；动作位本身的渲染条件在 error-map.spec（GitErrorNotice）断言。
 */

import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { RemoteInfo } from 'dsh-gitkit/types'
import { createGitAdminFace } from '../../src/client/admin-face.ts'
import { pushDialogView } from '../../src/client/admin-view-model.ts'
import type { PushDialogInput } from '../../src/client/admin-view-model.ts'
import { pushRoute } from '../../src/client/admin-face.ts'
import { GitPushDialog } from '../../src/client/components/GitPushDialog.tsx'
import type { GitRpcFace } from '../../src/client/remote/mount.ts'
import { FakePoolRpc, zhT } from './support.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => (await import('./support.ts')).uiPrimitivesStub())

function remote(name: string): RemoteInfo {
  return { name, url: `https://example.com/${name}.git`, pushUrl: null }
}

function input(overrides: Partial<PushDialogInput> = {}): PushDialogInput {
  return {
    remotes: [remote('origin')],
    selectedRemote: null,
    branch: { name: 'main', upstream: 'origin/main', detached: false, unborn: false },
    force: false,
    forceAcked: false,
    pending: false,
    ...overrides,
  }
}

describe('pushRoute — remote picker 可见性路由纯函数（原 needsPushDialog 的语义等价断言面）', () => {
  it("remotes>1 ⇒ 'dialog'（开 remote picker）；remotes≤1 ⇒ 'direct'（一步直推，v1 行为不回归）", () => {
    expect(pushRoute(2)).toBe('dialog')
    expect(pushRoute(3)).toBe('dialog')
    expect(pushRoute(1)).toBe('direct')
    expect(pushRoute(0)).toBe('direct')
  })
})

describe('pushDialogView — remote picker 渲染模型', () => {
  it('selectedRemote 缺省取首个远端；choices 标记当前选中', () => {
    const view = pushDialogView(input({ remotes: [remote('origin'), remote('upstream')] }))
    expect(view.selectedRemote).toBe('origin')
    expect(view.remoteChoices).toEqual([
      { name: 'origin', url: 'https://example.com/origin.git', current: true },
      { name: 'upstream', url: 'https://example.com/upstream.git', current: false },
    ])
  })

  it('显式 selectedRemote 生效', () => {
    const view = pushDialogView(input({ remotes: [remote('origin'), remote('upstream')], selectedRemote: 'upstream' }))
    expect(view.selectedRemote).toBe('upstream')
    expect(view.remoteChoices.map((choice) => choice.current)).toEqual([false, true])
  })

  it('无远端 ⇒ 选中 null、confirm 禁用（options null）', () => {
    const view = pushDialogView(input({ remotes: [] }))
    expect(view.selectedRemote).toBeNull()
    expect(view.canConfirm).toBe(false)
    expect(view.options).toBeNull()
  })
})

describe('pushDialogView — 分支可用闸与 setUpstream 提示', () => {
  it('upstream 缺失 ⇒ 提示行可见 + options.setUpstream=true', () => {
    const view = pushDialogView(input({ branch: { name: 'main', upstream: null, detached: false, unborn: false } }))
    expect(view.showSetUpstreamNote).toBe(true)
    expect(view.options).toMatchObject({ setUpstream: true, remote: 'origin' })
  })

  it('upstream 在场 ⇒ 无提示行 + setUpstream=false', () => {
    const view = pushDialogView(input())
    expect(view.showSetUpstreamNote).toBe(false)
    expect(view.options).toMatchObject({ setUpstream: false })
  })

  it.each([
    ['null 快照', null],
    ['detached', { name: null, upstream: null, detached: true, unborn: false }],
    ['unborn', { name: 'main', upstream: null, detached: false, unborn: true }],
    ['无名分支', { name: null, upstream: null, detached: false, unborn: false }],
  ])('分支不可用（%s）⇒ confirm 禁用 + options null', (_label, branch) => {
    const view = pushDialogView(input({ branch }))
    expect(view.canConfirm).toBe(false)
    expect(view.options).toBeNull()
  })

  it('pending ⇒ confirm 禁用', () => {
    const view = pushDialogView(input({ pending: true }))
    expect(view.canConfirm).toBe(false)
    expect(view.options).toBeNull()
  })
})

describe('pushDialogView — force→danger 闸状态机（双闸 UI 半）', () => {
  it('force 未勾选 ⇒ 确认直跑（ask=false），options 无 force/acknowledged', () => {
    const view = pushDialogView(input({ force: false }))
    expect(view.forceGate).toEqual({ ask: false, confirmed: false })
    expect(view.options).not.toBeNull()
    expect(view.options).not.toHaveProperty('force')
    expect(view.options).not.toHaveProperty('acknowledged')
  })

  it('force 勾选未过勾选闸 ⇒ ask=true、options null（确认点击转 danger 二次确认）', () => {
    const view = pushDialogView(input({ force: true, forceAcked: false }))
    expect(view.forceGate).toEqual({ ask: true, confirmed: false })
    expect(view.canConfirm).toBe(true) // 对话框确认按钮可点（点它开 danger 框）
    expect(view.options).toBeNull() // 但入参未组装——直跑被闸断
  })

  it('force 勾选 + danger 勾选闸过 ⇒ options 携带 force+acknowledged（host 守卫的 UI 对应物）', () => {
    const view = pushDialogView(input({ force: true, forceAcked: true }))
    expect(view.forceGate).toEqual({ ask: true, confirmed: true })
    expect(view.options).toEqual({ setUpstream: false, force: true, acknowledged: true, remote: 'origin' })
  })

  it('闸未过的 force 组装被禁 ⇔ 任一闸缺失都不产 options', () => {
    expect(pushDialogView(input({ force: true, forceAcked: false, selectedRemote: null })).options).toBeNull()
    expect(pushDialogView(input({ force: false, forceAcked: true })).options).not.toBeNull()
  })
})

// ── 0.5.0 错误条动作位（提交序列 7；计划 v3 §3.7 / 风险 R6）──────────────────────────

describe('0.5.0 — 推送对话框错误条 retry：组件静态渲染冒烟 + 接线锚', () => {
  it('静态渲染冒烟：开框可渲染（会话池条目的管理面 + zh 词典），不抛', () => {
    const rpc = new FakePoolRpc()
    const face = createGitAdminFace(rpc as unknown as GitRpcFace, 'sess-1')
    const html = renderToStaticMarkup(createElement(GitPushDialog, {
      open: true,
      t: zhT as unknown as TranslateNS<'git'>,
      face,
      branch: { name: 'main', upstream: 'origin/main', detached: false, unborn: false },
      onDone: () => {},
      onClose: () => {},
    }))
    expect(html).toContain('data-git-push-dialog')
    expect(html).toContain('data-git-push-confirm')
    // 静态渲染不跑 effect：开框的远端清单拉取尚未发生（FakePoolRpc 未注册 listRemotes——
    // 发生即 fail-loud，这里证明渲染期零 rpc）。
    expect(rpc.calls).toEqual([])
  })

  it('接线锚：错误条传 onAction={runErrorAction}；失败步骤标记（remotes / push）与两处重载都在位', async () => {
    const source = await readFile(new URL('../../src/client/components/GitPushDialog.tsx', import.meta.url), 'utf8')
    expect(source).toContain('<GitErrorNotice error={error} t={t} onAction={runErrorAction} />')
    expect(source).toContain("failedStepRef.current = 'remotes'")
    expect(source).toContain("failedStepRef.current = 'push'")
    // retry 的两个去处（重拉远端 / 重放推送）与无死按钮的其余动作分支。
    const handler = source.slice(source.indexOf('const runErrorAction = (action: ErrorAction): void => {'))
    const body = handler.slice(0, handler.indexOf('\n  }'))
    expect(body).toContain("failedStepRef.current === 'remotes') reloadRemotes()")
    expect(body).toContain("failedStepRef.current === 'push') void run()")
    for (const action of ["'set-upstream'", "'fetch'", "'pull'", "'abort'"]) {
      expect(body, `动作 ${action} 必须有去处`).toContain(action)
    }
  })
})
