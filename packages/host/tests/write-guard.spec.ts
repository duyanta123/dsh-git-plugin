/**
 * 0.4.1 Phase 0 — index.ts 多工作区写守卫单测（writeGuard / assertWriteAllowed；
 * docs/dsh-gitkit-会话级改造计划-v3.md §4 条目 3、§7.1「index 写守卫单测」行）。
 *
 * 覆盖（真仓范式——stage 走真 git 子进程，spawn 记录数组断言零命令）：
 *   - 默认档（Config 缺席 = 'ambiguity'）：override 非空 ⇒ 放行（部署级钉死唯一
 *     写目标）；override='' + 零活跃会话 ⇒ 放行（无歧义——落点由引擎解析承担）；
 *   - override='' + 单活跃会话 / 同目录多活跃 ⇒ 放行（D5 判歧义口径：size<=1）；
 *   - override='' + 两个不同目录的活跃会话 ⇒ `git/scope-required`
 *     （reason 'ambiguous-session-workspace'）+ **零 git 命令**（spawn 记录空——
 *     守卫在 run() 之前）+ audit 失败出口入环（op='stage'）；
 *   - writeGuard='off' ⇒ 不设防（两活跃也放行）+ 启动 warn 一次（构造期 logger
 *     拦截——provide('logger') 覆盖 cordis 内置）。
 *
 * 事件驱动：WorkspaceResolver 的记忆经真 `ctx.emit('session/event')` 写入
 * （identity.spec.ts:53 先例——不经 service 内部直喂，事件总线形态保真）。
 */

import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { Config } from '../src/index.ts'
import type { SpawnRecord } from './support.ts'
import { makeGitService, scopeOf, scratchDir, scratchRepo } from './support.ts'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!()
})

/** guard 世界：override 可选（缺省 ''——自动解析档）；spawn 记录数组供零命令断言。 */
async function makeGuardWorld(
  workspaceOverride: string,
  config: Partial<Config> & { logger?: unknown } = {},
): Promise<{ service: InstanceType<typeof import('../src/index.ts').GitService>; ctx: Context; record: SpawnRecord[] }> {
  const record: SpawnRecord[] = []
  const { service, ctx } = makeGitService(workspaceOverride, {
    autoFetchIntervalMs: 0,
    record,
    ...config,
  })
  return { service, ctx, record }
}

/** 真 ctx.emit 写入 turn/start 记忆（identity.spec.ts:53 先例——带 id 的会话头）。 */
function startTurn(ctx: Context, id: string, cwd: string): void {
  ;(ctx as unknown as { emit(event: string, ...args: unknown[]): void }).emit(
    'session/event',
    { id, header: { cwd, origin: 'user' } },
    { type: 'turn/start' },
  )
}

describe('writeGuard=ambiguity（默认档）—— withWrite 入口守卫', () => {
  it('override 非空 ⇒ 放行（部署级钉死唯一写目标；stage 真落地 staged=1）', async () => {
    const repo = await scratchRepo('dshgit-wg-override-', cleanups, { name: 't', email: 't@example.com' })
    const { service } = await makeGuardWorld(repo)
    await writeFile(join(repo, 'a.txt'), 'a\n', 'utf8')
    await expect(service.stage(scopeOf(repo), ['a.txt'])).resolves.toMatchObject({ staged: 1 })
  })

  it('override 空 + 零活跃会话 ⇒ 放行（无歧义；引擎按传入 scope 执行——非仓库目录如实报 no-repository）', async () => {
    const { service } = await makeGuardWorld('')
    const plain = await scratchDir('dshgit-wg-empty-', cleanups)
    await writeFile(join(plain, 'a.txt'), 'a\n', 'utf8')
    const error = await service.stage(scopeOf(plain), ['a.txt']).then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    // 守卫放行（无 scope-required）；c5 起解析失败面在 gateway lookup（ScopeResolver），
    // 引擎只可能吃到已解析 scope——非仓库目录的引擎错误如实上抛。
    expect(remoteErrorOf(error)?.code).toBe('git/no-repository')
  })

  it('override 空 + 单活跃会话 ⇒ 放行（stage 真落地）', async () => {
    const repo = await scratchRepo('dshgit-wg-single-', cleanups, { name: 't', email: 't@example.com' })
    const { service, ctx } = await makeGuardWorld('')
    startTurn(ctx, 's-only', repo)
    await writeFile(join(repo, 'a.txt'), 'a\n', 'utf8')
    await expect(service.stage(scopeOf(repo), ['a.txt'])).resolves.toMatchObject({ staged: 1 })
  })

  it('override 空 + 同目录多活跃 ⇒ 放行（去重后 size=1——D5 口径）', async () => {
    const repo = await scratchRepo('dshgit-wg-samedir-', cleanups, { name: 't', email: 't@example.com' })
    const { service, ctx } = await makeGuardWorld('')
    startTurn(ctx, 's-a', repo)
    startTurn(ctx, 's-b', repo)
    await writeFile(join(repo, 'a.txt'), 'a\n', 'utf8')
    await expect(service.stage(scopeOf(repo), ['a.txt'])).resolves.toMatchObject({ staged: 1 })
  })

  it('override 空 + 两个不同目录活跃 ⇒ git/scope-required（ambiguous-session-workspace）+ 零命令 + audit 失败出口', async () => {
    const dirA = await scratchDir('dshgit-wg-amb-a-', cleanups)
    const dirB = await scratchDir('dshgit-wg-amb-b-', cleanups)
    const { service, ctx, record } = await makeGuardWorld('')
    startTurn(ctx, 's-a', dirA)
    startTurn(ctx, 's-b', dirB)
    await writeFile(join(dirA, 'a.txt'), 'a\n', 'utf8')

    const error = await service.stage(scopeOf(dirA), ['a.txt']).then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    expect(remoteErrorOf(error)?.code).toBe('git/scope-required')
    expect(remoteErrorOf(error)?.details).toEqual({ reason: 'ambiguous-session-workspace' })
    // 零命令：守卫在 run() 之前——一次 git 子进程都没起。
    expect(record).toEqual([])
    // audit 失败出口入环（op 可辨、code=git/scope-required）。
    const log = await service.auditLog({})
    expect(log.entries[0]?.op).toBe('stage')
    expect(log.entries[0]?.ok).toBe(false)
    expect(log.entries[0]?.code).toBe('git/scope-required')
  })
})

describe('writeGuard=off —— 守卫关闭（过渡档）', () => {
  it('两个不同目录活跃也放行（off 不设防——stage 真落地）', async () => {
    const dirA = await scratchDir('dshgit-wg-off-a-', cleanups)
    const dirB = await scratchDir('dshgit-wg-off-b-', cleanups)
    const { service, ctx } = await makeGuardWorld('', { writeGuard: 'off' })
    startTurn(ctx, 's-a', dirA)
    startTurn(ctx, 's-b', dirB)
    // dirA 不是仓库——stage 走到引擎层面报 no-repository（守卫没拦 = 放行的证据）。
    await writeFile(join(dirA, 'a.txt'), 'a\n', 'utf8')
    const error = await service.stage(scopeOf(dirA), ['a.txt']).then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    expect(remoteErrorOf(error)?.code).toBe('git/no-repository')
  })

  it('启动 warn 一次（构造期 logger 拦截——ctx.logger 赋值覆盖 cordis 内置）', async () => {
    const warns: string[] = []
    const logger = {
      debug() {}, info() {},
      warn(message: string) { warns.push(message) },
      error() {},
    }
    await makeGuardWorld('', { writeGuard: 'off', logger })
    expect(warns).toHaveLength(1)
    expect(warns[0]).toContain('writeGuard=off')
    // 默认档（ambiguity）不 warn。
    const quiet: string[] = []
    await makeGuardWorld('', { logger: { ...logger, warn: (message: string) => quiet.push(message) } })
    expect(quiet).toEqual([])
  })
})
