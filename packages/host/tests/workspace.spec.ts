/**
 * workspace.ts + scope.ts 集成测试（spec §⑥ 范式：真实临时目录；断言 = 解析结果落盘真实路径）。
 * 覆盖：workspace.ts 的会话资格判定（eligibleSessionCwd，dsh workspace-changes
 * index.ts:60-62 语义）；0.5.0 提交序列 1（§7.1 第 1 行）：ScopeResolver 表驱动——
 * override 优先（即使 session 无效）/ live 用 workingDirectory / 服务缺席回退 header /
 * 归档走持久化+投影缓存 / 无目录回退父会话（工具）与拒绝（UI）/ 目录消失 / 委托自己的
 * 目录优先 / 全失败 scope-unavailable + resolveForWire 的 RemoteError 契约。
 *
 * 0.5.0 收口：WorkspaceResolver 整类退役（解析逻辑全在 scope.ts），其用例随类删除。
 */

import { realpath } from 'node:fs/promises'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, describe, expect, it } from 'vitest'
import { ScopeResolver } from '../src/scope.ts'
import type {
  GitScopeSession,
  GitScopeSessionHeader,
  ScopeDeps,
  ScopeResolveOptions,
} from '../src/scope.ts'
import { eligibleSessionCwd } from '../src/workspace.ts'
import type { GitRepoScope } from '../src/types.ts'
import { scratchDir } from './support.ts'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!()
})

function header(cwd?: string, origin?: string, delegationDepth?: number) {
  // exactOptionalPropertyTypes：可选键只以「存在且为 string/number」或「缺键」出现。
  return {
    ...(cwd === undefined ? {} : { cwd }),
    ...(origin === undefined ? {} : { origin }),
    ...(delegationDepth === undefined ? {} : { delegationDepth }),
  }
}

describe('eligibleSessionCwd（dsh workspace-changes index.ts:60-62 资格语义）', () => {
  it('普通顶层会话：返回 header.cwd', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'user'))).toBe('D:/repo')
  })

  it('子代理来源：跳过（undefined）', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'subagent'))).toBeUndefined()
  })

  it('被委托回合（delegationDepth > 0）：跳过', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'user', 1))).toBeUndefined()
    expect(eligibleSessionCwd(header('D:/repo', 'user', 3))).toBeUndefined()
  })

  it('无 cwd（宿主进程外会话）与空串：跳过', () => {
    expect(eligibleSessionCwd(header(undefined, 'user'))).toBeUndefined()
    expect(eligibleSessionCwd(header('', 'user'))).toBeUndefined()
  })

  it('delegationDepth 缺省视为 0（?? 0）', () => {
    expect(eligibleSessionCwd(header('D:/repo', 'user', undefined))).toBe('D:/repo')
  })
})

async function rmDir(dir: string): Promise<void> {
  const { rm } = await import('node:fs/promises')
  await rm(dir, { recursive: true, force: true })
}

// ---------- 0.5.0 提交序列 1：ScopeResolver（§3.1 解析规则全量，表驱动） ----------

/**
 * ScopeResolver 的 deps stub：四个可选切片工厂按需装配（缺省缺键 = 服务缺席——
 * exactOptionalPropertyTypes 下以条件展开构造）。工厂闭包转调 options 上的注入函数。
 */
function scopeDeps(options: {
  override?: string
  sessions?: ReadonlyMap<string, GitScopeSession>
  workingDirectory?(session: GitScopeSession): string | undefined
  persistence?(id: string): Promise<{ header: GitScopeSessionHeader } | undefined>
  projectionCache?(header: GitScopeSessionHeader): { values: { workingDirectory?: string | null } } | undefined
} = {}): ScopeDeps {
  return {
    override: options.override ?? '',
    ...(options.sessions === undefined
      ? {}
      : { sessions: () => ({ get: (id: string) => options.sessions!.get(id) }) }),
    ...(options.workingDirectory === undefined
      ? {}
      : { workingDirectory: () => ({ get: (session: GitScopeSession) => options.workingDirectory!(session) }) }),
    ...(options.persistence === undefined
      ? {}
      : { persistence: () => ({ stat: (id: string) => options.persistence!(id) }) }),
    ...(options.projectionCache === undefined
      ? {}
      : { projectionCache: () => ({ cachedSnapshot: (header: GitScopeSessionHeader) => options.projectionCache!(header) }) }),
  }
}

/** 表驱动用例的 setup 产物：deps + sessionId + 可选旗标 + 断言辅助值（期望目录等）。 */
interface ScopeCaseContext {
  deps: ScopeDeps
  sessionId: string
  options?: ScopeResolveOptions
  /** assert 的期望 workspaceRoot（realpath 前的原目录——断言时再规范化比对）。 */
  expectedRoot?: string
}

const SCOPE_RESOLVE_CASES: ReadonlyArray<{
  readonly name: string
  readonly setup: () => Promise<ScopeCaseContext>
  readonly assert: (scope: GitRepoScope, ctx: ScopeCaseContext) => Promise<void> | void
}> = [
  {
    name: 'override 优先：会话不在 live 表也解析到 override（先于会话校验，§3.1 规则 1）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-ov-', cleanups)
      return { deps: scopeDeps({ override: dir, sessions: new Map() }), sessionId: 's-nothing', expectedRoot: dir }
    },
    async assert(scope, ctx) {
      expect(scope.sessionId).toBe(ctx.sessionId)
      expect(scope.source).toBe('workspace-override')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
      // override 钉死不读会话（规则 1 无会话校验）⇒ 诊断字段恒 false。
      expect(scope.delegated).toBe(false)
    },
  },
  {
    name: 'live 用 workingDirectory：服务在场时投影权威（≠ header.cwd，§3.1 规则 2.1）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-live-', cleanups)
      const projected = await scratchDir('dshgit-scope-proj-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        ['s-1', { id: 's-1', header: { cwd: dir } }],
      ])
      return {
        deps: scopeDeps({ sessions, workingDirectory: () => projected }),
        sessionId: 's-1',
        expectedRoot: projected,
      }
    },
    async assert(scope, ctx) {
      expect(scope.source).toBe('working-directory')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
      expect(scope.delegated).toBe(false)
    },
  },
  {
    name: 'workingDirectory 服务缺席回退 live.header.cwd（source header-cwd，§3.1 规则 2.2）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-hdr-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        ['s-1', { id: 's-1', header: { cwd: dir } }],
      ])
      // 不给 workingDirectory 切片 = 服务缺席。
      return { deps: scopeDeps({ sessions }), sessionId: 's-1', expectedRoot: dir }
    },
    async assert(scope, ctx) {
      expect(scope.source).toBe('header-cwd')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
    },
  },
  {
    name: 'workingDirectory 服务读失败按缺席降级 ⇒ 回退 header.cwd（0.4.1 workspaceOfSession 同纪律）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-wderr-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        ['s-1', { id: 's-1', header: { cwd: dir } }],
      ])
      return {
        deps: scopeDeps({
          sessions,
          workingDirectory: () => { throw new Error('working-directory face exploded') },
        }),
        sessionId: 's-1',
        expectedRoot: dir,
      }
    },
    async assert(scope, ctx) {
      expect(scope.source).toBe('header-cwd')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
    },
  },
  {
    name: '归档走持久化 + 投影缓存（source projection-cache，§3.1 规则 3）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-arc-', cleanups)
      const projected = await scratchDir('dshgit-scope-arcproj-', cleanups)
      return {
        deps: scopeDeps({
          sessions: new Map(),
          persistence: (id) => Promise.resolve(id === 's-arc' ? { header: { cwd: dir } } : undefined),
          projectionCache: () => ({ values: { workingDirectory: projected } }),
        }),
        sessionId: 's-arc',
        expectedRoot: projected,
      }
    },
    async assert(scope, ctx) {
      expect(scope.source).toBe('projection-cache')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
    },
  },
  {
    name: '归档投影缺席（无可用行）回退持久化 header.cwd（header-cwd，规则 3「否则」支）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-archo-', cleanups)
      return {
        deps: scopeDeps({
          sessions: new Map(),
          persistence: (id) => Promise.resolve(id === 's-arc' ? { header: { cwd: dir } } : undefined),
          // 缓存在场但该会话无可用行（平台 cachedSnapshot 契约：undefined）。
          projectionCache: () => undefined,
        }),
        sessionId: 's-arc',
        expectedRoot: dir,
      }
    },
    async assert(scope, ctx) {
      expect(scope.source).toBe('header-cwd')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
    },
  },
  {
    name: '归档投影值为 null（平台 init = header.cwd ?? null）回退 header.cwd',
    async setup() {
      const dir = await scratchDir('dshgit-scope-arcnull-', cleanups)
      return {
        deps: scopeDeps({
          sessions: new Map(),
          persistence: (id) => Promise.resolve(id === 's-arc' ? { header: { cwd: dir } } : undefined),
          projectionCache: () => ({ values: { workingDirectory: null } }),
        }),
        sessionId: 's-arc',
        expectedRoot: dir,
      }
    },
    async assert(scope, ctx) {
      expect(scope.source).toBe('header-cwd')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
    },
  },
  {
    name: '无目录回退父会话（工具 allowParent）沿 parentSession 上溯；sessionId 身份不变；delegated 按请求会话头',
    async setup() {
      const dir = await scratchDir('dshgit-scope-parent-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        // 子会话：origin=subagent、无 cwd（投影/头都无目录）。
        ['s-sub', { id: 's-sub', header: { origin: 'subagent', parentSession: 's-top' } }],
        // 父会话：live 且有目录（上溯目标 = 最近有目录祖先）。
        ['s-top', { id: 's-top', header: { cwd: dir } }],
      ])
      return {
        deps: scopeDeps({ sessions }),
        sessionId: 's-sub',
        options: { allowParent: true },
        expectedRoot: dir,
      }
    },
    async assert(scope, ctx) {
      // 上溯只决定 workspaceRoot——wire 身份仍回指请求会话（分片/失效/审计键）。
      expect(scope.sessionId).toBe('s-sub')
      expect(scope.source).toBe('header-cwd')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
      expect(scope.delegated).toBe(true)
    },
  },
  {
    name: '非委托会话工具上溯（origin/delegationDepth 缺省）delegated = false',
    async setup() {
      const dir = await scratchDir('dshgit-scope-kid-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        ['s-kid', { id: 's-kid', header: { parentSession: 's-top' } }],
        ['s-top', { id: 's-top', header: { cwd: dir } }],
      ])
      return {
        deps: scopeDeps({ sessions }),
        sessionId: 's-kid',
        options: { allowParent: true },
        expectedRoot: dir,
      }
    },
    async assert(scope, ctx) {
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
      expect(scope.delegated).toBe(false)
    },
  },
  {
    name: '委托自己的目录优先（D4：不特殊化拒绝/上溯），delegated 仅诊断字段',
    async setup() {
      const dir = await scratchDir('dshgit-scope-del-', cleanups)
      const projected = await scratchDir('dshgit-scope-delproj-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        // 委托会话：自己的 workingDirectory 投影可被自己的工具改成独立目录。
        ['s-del', { id: 's-del', header: { origin: 'subagent', delegationDepth: 1, cwd: dir } }],
      ])
      return {
        deps: scopeDeps({ sessions, workingDirectory: () => projected }),
        sessionId: 's-del',
        expectedRoot: projected,
      }
    },
    async assert(scope, ctx) {
      expect(scope.source).toBe('working-directory')
      expect(scope.workspaceRoot).toBe(await realpath(ctx.expectedRoot!))
      expect(scope.delegated).toBe(true)
    },
  },
]

const SCOPE_RESOLVE_FAILURE_CASES: ReadonlyArray<{
  readonly name: string
  readonly setup: () => Promise<ScopeCaseContext>
  readonly code: 'git/scope-unavailable' | 'git/session-workspace-unresolved'
  readonly messageContains?: string
  readonly assertDetails?: (details: unknown) => void
}> = [
  {
    name: 'override 失效：git/session-workspace-unresolved 且不回落 live 会话目录（§3.1 规则 1）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-ovbad-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        ['s-1', { id: 's-1', header: { cwd: dir } }],
      ])
      return { deps: scopeDeps({ override: 'D:/definitely/not/a/dir/dshgit-scope', sessions }), sessionId: 's-1' }
    },
    code: 'git/session-workspace-unresolved',
    messageContains: 'workspaceOverride',
  },
  {
    name: 'UI 路径（缺省 allowParent=false）无目录直接拒绝，即使父会话目录在手（不上溯）',
    async setup() {
      const dir = await scratchDir('dshgit-scope-uirej-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        ['s-sub', { id: 's-sub', header: { origin: 'subagent', parentSession: 's-top' } }],
        ['s-top', { id: 's-top', header: { cwd: dir } }],
      ])
      return { deps: scopeDeps({ sessions }), sessionId: 's-sub' }
    },
    code: 'git/scope-unavailable',
    assertDetails(details) {
      expect(details).toEqual({ sessionId: 's-sub' })
    },
  },
  {
    name: '目录消失：git/scope-unavailable——目录源给出过答案即 realpath 校验失败，不借机上溯',
    async setup() {
      const dir = await scratchDir('dshgit-scope-gone-', cleanups)
      const parentDir = await scratchDir('dshgit-scope-gonep-', cleanups)
      const sessions = new Map<string, GitScopeSession>([
        ['s-1', { id: 's-1', header: { cwd: dir, parentSession: 's-top' } }],
        ['s-top', { id: 's-top', header: { cwd: parentDir } }],
      ])
      await rmDir(dir)
      // allowParent: true 下仍拒绝——证明「目录消失」不是「无目录」，不触发回落。
      return { deps: scopeDeps({ sessions }), sessionId: 's-1', options: { allowParent: true } }
    },
    code: 'git/scope-unavailable',
    messageContains: 'no longer exists',
  },
  {
    name: '全失败（无 override、无会话、无 persistence）：git/scope-unavailable + details.sessionId，不回落',
    async setup() {
      return { deps: scopeDeps(), sessionId: 's-missing' }
    },
    code: 'git/scope-unavailable',
    assertDetails(details) {
      expect(details).toEqual({ sessionId: 's-missing' })
    },
  },
  {
    name: '工具路径链尽（祖先亦无目录无 parentSession）：git/scope-unavailable',
    async setup() {
      const sessions = new Map<string, GitScopeSession>([
        ['s-kid', { id: 's-kid', header: { parentSession: 's-top' } }],
        // 祖先 live 但无目录、无再上层——链尽。
        ['s-top', { id: 's-top', header: {} }],
      ])
      return { deps: scopeDeps({ sessions }), sessionId: 's-kid', options: { allowParent: true } }
    },
    code: 'git/scope-unavailable',
    assertDetails(details) {
      expect(details).toEqual({ sessionId: 's-kid' })
    },
  },
]

describe('ScopeResolver.resolve（0.5.0 提交序列 1——§3.1 解析规则表驱动）', () => {
  for (const testCase of SCOPE_RESOLVE_CASES) {
    it(testCase.name, async () => {
      const ctx = await testCase.setup()
      const scope = await new ScopeResolver(ctx.deps).resolve(ctx.sessionId, ctx.options)
      await testCase.assert(scope, ctx)
    })
  }

  for (const testCase of SCOPE_RESOLVE_FAILURE_CASES) {
    it(testCase.name, async () => {
      const ctx = await testCase.setup()
      const error = await new ScopeResolver(ctx.deps).resolve(ctx.sessionId, ctx.options).then(
        () => { throw new Error('expected rejection') },
        (cause: unknown) => cause,
      )
      const remote = remoteErrorOf(error)
      expect(remote?.code).toBe(testCase.code)
      if (testCase.messageContains !== undefined) expect((error as Error).message).toContain(testCase.messageContains)
      testCase.assertDetails?.(remote?.details)
    })
  }

  it('纯函数无记忆：同一 deps 连续两次解析结果一致（不变量 3——失败不缓存不回落）', async () => {
    const dir = await scratchDir('dshgit-scope-pure-', cleanups)
    const sessions = new Map<string, GitScopeSession>([['s-1', { id: 's-1', header: { cwd: dir } }]])
    const deps = scopeDeps({ sessions })
    const resolver = new ScopeResolver(deps)
    const first = await resolver.resolve('s-1')
    const second = await resolver.resolve('s-1')
    expect(second).toEqual(first)
    // 失败路径同样可重复：每次都同码（无「第一次失败后缓存成功/失败」的状态）。
    const missing = new ScopeResolver(scopeDeps({ sessions: new Map() }))
    await expect(missing.resolve('s-x')).rejects.toMatchObject({ code: 'git/scope-unavailable' })
    await expect(missing.resolve('s-x')).rejects.toMatchObject({ code: 'git/scope-unavailable' })
  })
})

describe('ScopeResolver.resolveForWire（lookup provider 契约——只抛 RemoteError，§3.2）', () => {
  it('成功：透传 resolve 结果（UI 路径，不上溯）', async () => {
    const dir = await scratchDir('dshgit-scope-wire-', cleanups)
    const sessions = new Map<string, GitScopeSession>([['s-1', { id: 's-1', header: { cwd: dir } }]])
    const scope = await new ScopeResolver(scopeDeps({ sessions })).resolveForWire('s-1')
    expect(scope.sessionId).toBe('s-1')
    expect(scope.source).toBe('header-cwd')
    expect(scope.workspaceRoot).toBe(await realpath(dir))
  })

  it('域错误原样透传：无会话 ⇒ git/scope-unavailable + details.sessionId（不折叠）', async () => {
    const error = await new ScopeResolver(scopeDeps()).resolveForWire('s-missing').then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    const remote = remoteErrorOf(error)
    expect(remote?.code).toBe('git/scope-unavailable')
    expect(remote?.details).toEqual({ sessionId: 's-missing' })
  })

  it('意外异常兜底包 git/scope-unavailable（网关对非 RemoteError 折叠 lookup-failed 丢诊断——§3.2）', async () => {
    const deps: ScopeDeps = {
      override: '',
      // 切片工厂本身抛错 = 构造方 bug——resolveForWire 兜底包域错误。
      sessions: () => { throw new Error('host face exploded') },
    }
    const error = await new ScopeResolver(deps).resolveForWire('s-1').then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    const remote = remoteErrorOf(error)
    expect(remote?.code).toBe('git/scope-unavailable')
    expect(remote?.details).toEqual({ sessionId: 's-1' })
    expect((error as Error).message).toContain('unexpectedly')
  })
})
