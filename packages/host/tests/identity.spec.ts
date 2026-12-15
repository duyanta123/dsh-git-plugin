/**
 * `git/identity` 集成测试（spec §⑥：真实临时 git 仓库，断言纪律 = 验证世界而非自述——
 * 每个写场景后用独立 execFileSync `git config --get` 重读外部状态）。
 *
 * 退出码语义（本机 git 2.55.0.windows.2 实测，见实现注释）：--get 0=有值（空串值
 * 也是 0+空输出）、1=键未设置、128=--local 出仓等命令失败。
 * 全局配置用受控 GIT_CONFIG_GLOBAL（GIT_ENV 不墓碑该变量——正好验证继承链），
 * 隔离本机真实全局身份。
 */

import { execFileSync } from 'node:child_process'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { GitService } from '../src/index.ts'
import { makeGitService, scopeOf, scratchDir, scratchGlobalConfig, scratchRepo } from './support.ts'

const cleanups: Array<() => Promise<unknown>> = []
const globalCleanups: Array<() => Promise<unknown>> = []
let realGlobalConfig: string | undefined

beforeAll(async () => {
  // 受控全局配置：global.name/email 可预测，隔离本机 ~/.gitconfig。
  // 用独立清理数组（afterEach 只清每测试夹具，afterAll 才清全局夹具）。
  const file = await scratchGlobalConfig('dshgit-id-global-', globalCleanups, {
    'user.name': 'global-name',
    'user.email': 'global@example.com',
  })
  realGlobalConfig = process.env.GIT_CONFIG_GLOBAL
  process.env.GIT_CONFIG_GLOBAL = file
})

afterAll(async () => {
  if (realGlobalConfig === undefined) delete process.env.GIT_CONFIG_GLOBAL
  else process.env.GIT_CONFIG_GLOBAL = realGlobalConfig
  while (globalCleanups.length > 0) await globalCleanups.pop()!()
})

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!()
})

interface Harness {
  service: InstanceType<typeof GitService>
}

function makeService(workspaceOverride: string): Harness {
  // 装配去重：Context+subprocess 面经 support.makeGitService；差异键照旧逐键表达。
  return { service: makeGitService(workspaceOverride, { outputMaxBytes: 1_048_576 }).service }
}

describe('git/identity（带参 @Remote 方法；spec §1.4 前置校验 1 的查询面）', () => {
  it('本地身份齐全：返回生效值，且与 world 重读一致（override 来源 scope）', async () => {
    const repo = await scratchRepo('dshgit-id-ok-', cleanups, { name: 'repo-name', email: 'repo@example.com' })
    const { service } = makeService(repo)
    // c5 直连吃 scope：override 部署在真实 wire 上由 ScopeResolver 规则 1 解析出
    // source='workspace-override' 的 scope——夹具按该形态给（source 覆盖参数）。
    const result = await service.identity(scopeOf(repo, 'workspace-override'))
    expect(result.complete).toBe(true)
    expect(result.missing).toEqual([])
    expect(result.name).toBe('repo-name')
    expect(result.email).toBe('repo@example.com')
    // world 重读（独立 git 进程）
    expect(execFileSync('git', ['config', '--get', 'user.name'], { cwd: repo, encoding: 'utf8' }).trim()).toBe('repo-name')
    // workspace 解析：override 来源 + realpath
    expect(result.workspaceSource).toBe('workspace-override')
    expect(result.workspace).toBe(await (await import('node:fs/promises')).realpath(repo))
  })

  it('缺 user.email（exit 1）：missing 列出该键，complete=false，name 不受影响（local 视角）', async () => {
    const repo = await scratchRepo('dshgit-id-partial-', cleanups, { name: 'only-name' })
    const { service } = makeService(repo)
    // local 视角才有"键未设置"（合并视图会从全局配置按键回填，另案断言）。
    const result = await service.identity(scopeOf(repo), 'local')
    expect(result.name).toBe('only-name')
    expect(result.email).toBeNull()
    expect(result.missing).toEqual(['user.email'])
    expect(result.complete).toBe(false)
  })

  it('合并视图按键回填：本地只有 name 时 email 从全局回填', async () => {
    const repo = await scratchRepo('dshgit-id-fill-', cleanups, { name: 'only-name' })
    const { service } = makeService(repo)
    const result = await service.identity(scopeOf(repo))
    expect(result.name).toBe('only-name')
    expect(result.email).toBe('global@example.com')
    expect(result.complete).toBe(true)
  })

  it('空串值按缺失（exit 0 + 空输出 → null）', async () => {
    const repo = await scratchRepo('dshgit-id-empty-', cleanups, { name: 'named' })
    execFileSync('git', ['config', 'user.email', ''], { cwd: repo, encoding: 'utf8' })
    const { service } = makeService(repo)
    const result = await service.identity(scopeOf(repo))
    expect(result.email).toBeNull()
    expect(result.missing).toEqual(['user.email'])
  })

  it('scope=local 只读仓库本地配置（机器全局被受控文件隔离后仍互不干扰）', async () => {
    const repo = await scratchRepo('dshgit-id-local-', cleanups, null) // 无本地身份（显式 opt-out）
    const { service } = makeService(repo)
    const result = await service.identity(scopeOf(repo), 'local')
    expect(result.name).toBeNull()
    expect(result.email).toBeNull()
    expect(result.missing).toEqual(['user.name', 'user.email'])
  })

  it('scope=global 读受控全局文件', async () => {
    const repo = await scratchRepo('dshgit-id-glob-', cleanups, null) // 本地身份与 global 视角无关
    const { service } = makeService(repo)
    const result = await service.identity(scopeOf(repo), 'global')
    expect(result.name).toBe('global-name')
    expect(result.email).toBe('global@example.com')
  })

  it('合并视图本地覆盖全局', async () => {
    const repo = await scratchRepo('dshgit-id-merge-', cleanups, { name: 'local-wins' })
    const { service } = makeService(repo)
    const result = await service.identity(scopeOf(repo), 'merged')
    expect(result.name).toBe('local-wins')
  })

  it('--local 出仓（无 .git 目录）→ git/git-error，stderr 脱敏后进 details', async () => {
    const plain = await scratchDir('dshgit-id-plain-', cleanups)
    const { service } = makeService(plain)
    const error = await service.identity(scopeOf(plain), 'local').then(
      (value) => { throw new Error(`expected rejection, got ${JSON.stringify(value)}`) },
      (cause: unknown) => cause,
    )
    const remote = remoteErrorOf(error)
    expect(remote?.code).toBe('git/git-error')
    const details = remote?.details as { op: string; exitCode: number | null; stderr: string; truncated: boolean }
    expect(details.op).toContain('identity')
    expect(details.exitCode).toBe(128)
    expect(details.stderr).toContain('--local can only be used inside a git repository')
    expect(details.truncated).toBe(false)
  })

  it('workspaceSource 投影：scope.source 非 override ⇒ wire 两态的 session（c5 直连吃 scope）', async () => {
    const repo = await scratchRepo('dshgit-id-sess-', cleanups, { name: 'session-name', email: 'session@example.com' })
    const { service } = makeService('')
    // scopeOf 的 source = 'header-cwd'（会话解析三态的代表值）；wire 结果把
    // working-directory/header-cwd/projection-cache 三态收窄投影为 'session'。
    const result = await service.identity(scopeOf(repo))
    expect(result.workspaceSource).toBe('session')
    expect(result.workspace).toBe(repo)
    expect(result.name).toBe('session-name')
    expect(result.complete).toBe(true)
  })

  it('既无 override 也无会话：resolver 拒绝 git/scope-unavailable（不回落任何其他会话）', async () => {
    const { service } = makeService('')
    // c5 起 wire 方法的 scope 由 gateway lookup（resolveForWire）解析——本直连入口
    // 与 provider.resolve 同一失败语义；原来「无记忆时引擎报 unresolved」的路径已
    // 不存在（引擎只可能吃到已解析 scope）。
    const error = await service.resolveScopeOf('no-such-session').then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    expect(remoteErrorOf(error)?.code).toBe('git/scope-unavailable')
    expect(remoteErrorOf(error)?.details).toEqual({ sessionId: 'no-such-session' })
  })
})
