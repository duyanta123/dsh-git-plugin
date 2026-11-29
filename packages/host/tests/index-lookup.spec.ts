/**
 * 0.5.0 提交序列 5 — typert lookup provider 注册单测（计划 v3 §3.2 落纸值的测试锚）。
 *
 * wire 面的 lookup 注册发生在真实宿主（`ctx.inject(['sessions','typert'])` 内
 * `typert.lookups.register('gitRepoScope', …)`；S1 spike 实测结论 §3.2 条目 1/2），
 * 本测试以最小 typert face 替身（`lookups.register` spy）驱动同一段构造期注册，
 * 钉死三件事：
 *   1. **provider 五字段形状**——parameter = lookup key（生成器硬性契约）、wire =
 *      `${key}Id`、hostTypeSymbol/wireTypeSymbol = S1 build:host 产物实读钉死值、
 *      **resource 缺席**（S1「resource 缺席差异」落纸：TypertResourceKindFor 依赖
 *      TypertResourceMap 声明合并，本包类型程序无 session 资源注册 ⇒ 声明即 never，
 *      resource:'session' 类型不可达——resource 只影响资源声明面、不影响解析）；
 *   2. **resolve 语义**——直通 ScopeResolver.resolveForWire：override 钉死 ⇒ 任何
 *      sessionId 解析到 override 目录（source='workspace-override'，先于会话校验）；
 *   3. **失败透传契约**——resolver 抛 RemoteError（git/scope-unavailable）原样向上，
 *      绝不吞成 undefined（gateway 对 undefined 折叠 lookup-not-found，丢域码诊断）。
 *
 * 装配：provides 预注入 sessions/typert 两 face（构造前生效——ctx.inject 的依赖
 * 立即可用，inject fiber 在微任务轮内执行回调）。
 */

import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeGitService, scratchRepo } from './support.ts'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!()
})

/** 最小 typert face 替身：register 记录 provider 并返回空 disposer（TypertDisposer 契约）。 */
function makeTypertFace() {
  const register = vi.fn((_key: string, _provider: unknown): (() => void) => () => {})
  return { face: { lookups: { register } }, register }
}

describe('typert lookup provider 注册（ctx.inject([sessions, typert])）', () => {
  it('provider 形状钉死：parameter=gitRepoScope、wire=gitRepoScopeId、S1 落纸 symbols、resource 缺席', async () => {
    const repo = await scratchRepo('dshgit-lookup-shape-', cleanups)
    const typert = makeTypertFace()
    const { ctx } = makeGitService(repo, {
      provides: [
        ['sessions', { get: () => undefined }],
        ['typert', typert.face],
      ],
    })
    await vi.waitFor(() => expect(typert.register).toHaveBeenCalledTimes(1))
    expect(typert.register).toHaveBeenCalledWith('gitRepoScope', expect.objectContaining({
      parameter: 'gitRepoScope',
      wire: 'gitRepoScopeId',
      hostTypeSymbol: 'dsh-gitkit/types#GitRepoScope',
      wireTypeSymbol: 'dsh-gitkit/types#GitRepoScopeId',
    }))
    const provider = typert.register.mock.calls[0]![1] as Record<string, unknown>
    // resource 缺席 = S1 结论（TypertResourceKindFor<string> 在本包类型程序内为 never）。
    expect('resource' in provider).toBe(false)
    // ctx 供 afterEach 之外的断言使用（形态记录）——cordis inject fiber 随 ctx 卸载。
    expect(ctx).toBeDefined()
  })

  it('resolve 直通 resolveForWire：override 钉死 ⇒ 任何 sessionId 解析到 override（source=workspace-override）', async () => {
    const repo = await scratchRepo('dshgit-lookup-resolve-', cleanups)
    const typert = makeTypertFace()
    makeGitService(repo, {
      provides: [
        ['sessions', { get: () => undefined }],
        ['typert', typert.face],
      ],
    })
    await vi.waitFor(() => expect(typert.register).toHaveBeenCalledTimes(1))
    const provider = typert.register.mock.calls[0]![1] as { resolve(id: string): Promise<unknown> }
    const scope = await provider.resolve('verify-session') as { sessionId: string; workspaceRoot: string; source: string }
    expect(scope.sessionId).toBe('verify-session')
    expect(scope.source).toBe('workspace-override')
    expect(scope.workspaceRoot).toBe(await (await import('node:fs/promises')).realpath(repo))
  })

  it('resolve 失败透传：无 override 无会话 ⇒ RemoteError git/scope-unavailable（不吞成 undefined）', async () => {
    const repo = await scratchRepo('dshgit-lookup-fail-', cleanups)
    const typert = makeTypertFace()
    // override=''：解析走会话支——sessions face 命中 undefined ⇒ 规则 5 拒绝。
    makeGitService(repo, {
      workspaceOverride: '',
      provides: [
        ['sessions', { get: () => undefined }],
        ['typert', typert.face],
      ],
    })
    await vi.waitFor(() => expect(typert.register).toHaveBeenCalledTimes(1))
    const provider = typert.register.mock.calls[0]![1] as { resolve(id: string): Promise<unknown> }
    const error = await provider.resolve('missing-session').then(
      (value) => { throw new Error(`expected rejection, got ${JSON.stringify(value)}`) },
      (cause: unknown) => cause,
    )
    const remote = remoteErrorOf(error)
    expect(remote?.code).toBe('git/scope-unavailable')
    expect(remote?.details).toEqual({ sessionId: 'missing-session' })
  })
})
