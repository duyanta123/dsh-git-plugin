/**
 * workspace.ts 集成测试（spec §⑥ 范式：真实临时目录；断言 = 解析结果落盘真实路径）。
 * 覆盖：session→cwd 解析服务面（eligibleSessionCwd / observe 时机）、
 * Config.workspaceOverride 优先、git/session-workspace-unresolved 域码；
 * 0.4.1 Phase 0（docs/dsh-gitkit-会话级改造计划-v3.md §4 条目 1/§7.1）：per-session
 * 记忆 + activeWorkspaces（live 过滤/disposed 逐出/同目录去重）+ workspaceOfSession
 * （workingDirectory 权威源 → header.cwd 回退 → git/scope-unavailable 三态）+ overrideConfig。
 * 0.5.0 提交序列 1（§7.1 第 1 行）：ScopeResolver 表驱动——override 优先（即使 session
 * 无效）/ live 用 workingDirectory / 服务缺席回退 header / 归档走持久化+投影缓存 /
 * 无目录回退父会话（工具）与拒绝（UI）/ 目录消失 / 委托自己的目录优先 / 全失败
 * scope-unavailable + resolveForWire 的 RemoteError 契约。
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
import { WorkspaceResolver, eligibleSessionCwd } from '../src/workspace.ts'
import type { GitSessionEventFace, GitSessionFace, GitWorkspaceQueryHost } from '../src/workspace.ts'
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

describe('WorkspaceResolver（session → cwd + workspaceOverride）', () => {
  it('非 turn/start 事件不记忆（observe 时机 = workspace-changes index.ts:84-87）', async () => {
    const dir = await scratchDir('dshgit-ws-', cleanups)
    const resolver = new WorkspaceResolver('')
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/end' })
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'tool/result' })
    expect(resolver.observedSessionCwd).toBeUndefined()
    await expect(resolver.resolve()).rejects.toMatchObject({ code: 'git/session-workspace-unresolved' })
  })

  it('turn/start 记忆最近一个顶层会话 cwd，realpath 规范化（recorder.ts:136 语义）', async () => {
    const dir = await scratchDir('dshgit-ws-', cleanups)
    const resolver = new WorkspaceResolver('')
    resolver.observe({ id: 'session-1', header: header('D:/does-not-exist', 'user') }, { type: 'turn/start' })
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/start' })
    expect(resolver.observedSessionCwd).toBe(dir)
    const resolution = await resolver.resolve()
    expect(resolution.source).toBe('session')
    expect(resolution.root).toBe(await realpath(dir))
  })

  it('workspaceOverride 优先于已记忆的会话 cwd', async () => {
    const overrideDir = await scratchDir('dshgit-ws-ov-', cleanups)
    const sessionDir = await scratchDir('dshgit-ws-se-', cleanups)
    const resolver = new WorkspaceResolver(overrideDir)
    resolver.observe({ id: 'session-1', header: header(sessionDir, 'user') }, { type: 'turn/start' })
    const resolution = await resolver.resolve()
    expect(resolution.source).toBe('workspace-override')
    expect(resolution.root).toBe(await realpath(overrideDir))
  })

  it('workspaceOverride 指向不存在目录：解析失败且不回落会话（显式配置坏了要响）', async () => {
    const sessionDir = await scratchDir('dshgit-ws-se-', cleanups)
    const resolver = new WorkspaceResolver('D:/definitely/not/a/dir/dshgit')
    resolver.observe({ id: 'session-1', header: header(sessionDir, 'user') }, { type: 'turn/start' })
    const error = await resolver.resolve().then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    expect(remoteErrorOf(error)?.code).toBe('git/session-workspace-unresolved')
    expect((error as Error).message).toContain('workspaceOverride')
  })

  it('会话目录消失：git/session-workspace-unresolved', async () => {
    const dir = await scratchDir('dshgit-ws-gone-', cleanups)
    const resolver = new WorkspaceResolver('')
    resolver.observe({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/start' })
    await rmDir(dir)
    await expect(resolver.resolve()).rejects.toMatchObject({ code: 'git/session-workspace-unresolved' })
  })

  it('经宿主事件面自挂 session/event（构造期注册形态）', async () => {
    const dir = await scratchDir('dshgit-ws-ct-', cleanups)
    const registered: string[] = []
    const listeners: Array<(session: { id: string; header: Record<string, unknown> }, event: { type: string }) => void> = []
    const host = {
      on(event: string, listener: (session: { id: string; header: Record<string, unknown> }, event: { type: string }) => void) {
        registered.push(event)
        listeners.push(listener)
        return listener
      },
      // 0.4.1 Phase 0：GitWorkspaceQueryHost 的切片现读通道（本用例不提供 sessions/
      // workingDirectory ⇒ get 恒 undefined——切片缺席降级路径）。
      get(_key: string) { return undefined },
    }
    const resolver = new WorkspaceResolver('', host)
    // 0.4.1 Phase 0：session/event 与 session/disposed 双监听都注册（ disposed 是新面）。
    expect(registered).toContain('session/event')
    expect(registered).toContain('session/disposed')
    expect(listeners).toHaveLength(2)
    listeners[0]!({ id: 'session-1', header: header(dir, 'user') }, { type: 'turn/start' })
    const resolution = await resolver.resolve()
    expect(resolution.source).toBe('session')
    expect(resolution.root).toBe(await realpath(dir))
  })
})

async function rmDir(dir: string): Promise<void> {
  const { rm } = await import('node:fs/promises')
  await rm(dir, { recursive: true, force: true })
}

// ---------- 0.4.1 Phase 0：per-session 记忆 + activeWorkspaces + workspaceOfSession ----------

/**
 * 可编程宿主 stub：事件监听记录（fire 手动触发）+ sessions/workingDirectory 两个
 * 可选切片（缺省 = 缺席，get(key) 恒 undefined——降级路径的输入）。
 */
function hostStub(options: {
  sessions?: ReadonlyMap<string, GitSessionFace>
  workingDirectory?(session: GitSessionFace): string | undefined
} = {}): { host: GitWorkspaceQueryHost; fire(kind: 'session/event' | 'session/disposed', session: GitSessionFace, event?: GitSessionEventFace): void } {
  const listeners = new Map<string, Array<(session: GitSessionFace, event?: GitSessionEventFace) => void>>()
  return {
    host: {
      on(event: string, listener: (session: GitSessionFace, event?: GitSessionEventFace) => void) {
        const bucket = listeners.get(event) ?? []
        bucket.push(listener)
        listeners.set(event, bucket)
        return listener
      },
      get(key: string) {
        if (key === 'sessions') {
          return options.sessions === undefined ? undefined : { get: (id: string) => options.sessions!.get(id) }
        }
        if (key === 'workingDirectory') {
          return options.workingDirectory === undefined ? undefined : { get: (session: GitSessionFace) => options.workingDirectory!(session) }
        }
        return undefined
      },
    } as GitWorkspaceQueryHost,
    fire(event, session, eventFace) {
      for (const listener of listeners.get(event) ?? []) listener(session, eventFace)
    },
  }
}

function start(event: GitSessionEventFace = { type: 'turn/start' }): GitSessionEventFace {
  return event
}

describe('activeWorkspaces（0.4.1 Phase 0——写守卫歧义判据）', () => {
  it('turn/start 记忆 per-session 目录；不同目录去重计数', async () => {
    const dirA = await scratchDir('dshgit-ws-aw-a-', cleanups)
    const dirB = await scratchDir('dshgit-ws-aw-b-', cleanups)
    const { host } = hostStub()
    const resolver = new WorkspaceResolver('', host)
    resolver.observe({ id: 's-a', header: header(dirA, 'user') }, start())
    resolver.observe({ id: 's-b', header: header(dirB, 'user') }, start())
    const dirs = resolver.activeWorkspaces()
    expect(dirs.size).toBe(2)
    expect([...dirs]).toEqual([dirA, dirB])
  })

  it('同目录多会话去重（size=1 ⇒ 写不歧义——D5 判歧义口径）', async () => {
    const dir = await scratchDir('dshgit-ws-aw-same-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub().host)
    resolver.observe({ id: 's-a', header: header(dir, 'user') }, start())
    resolver.observe({ id: 's-b', header: header(dir, 'user') }, start())
    expect(resolver.activeWorkspaces().size).toBe(1)
  })

  it('session/disposed 逐出 + 计算时过滤 sessions.get(id)===undefined（live 才计入）', async () => {
    const dirA = await scratchDir('dshgit-ws-aw-lv-', cleanups)
    const dirB = await scratchDir('dshgit-ws-aw-gone-', cleanups)
    const sessions = new Map<string, GitSessionFace>([
      ['s-a', { id: 's-a', header: header(dirA, 'user') }],
      // s-b 不在 live 表（事件迟到兜底路径）。
    ])
    const stub = hostStub({ sessions })
    const resolver = new WorkspaceResolver('', stub.host)
    resolver.observe({ id: 's-a', header: header(dirA, 'user') }, start())
    resolver.observe({ id: 's-b', header: header(dirB, 'user') }, start())
    // s-b 不在 live 表 ⇒ 过滤；只剩 A。
    expect(resolver.activeWorkspaces().size).toBe(1)
    // 事件路径逐出：disposed 后 A 也退场（此时 face 里仍查得到也无效——记忆已删）。
    sessions.delete('s-a')
    stub.fire('session/disposed', { id: 's-a', header: header(dirA, 'user') })
    expect(resolver.activeWorkspaces().size).toBe(0)
  })

  it('sessions face 缺席 ⇒ 不过滤（保守——宁可误拒不误放）', async () => {
    const dir = await scratchDir('dshgit-ws-aw-noface-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub().host)
    resolver.observe({ id: 's-a', header: header(dir, 'user') }, start())
    expect(resolver.activeWorkspaces().size).toBe(1)
  })

  it('子代理/委托/无 cwd 会话不入记忆（eligibleSessionCwd 同口径）', async () => {
    const dir = await scratchDir('dshgit-ws-aw-sub-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub().host)
    resolver.observe({ id: 's-sub', header: header(dir, 'subagent') }, start())
    resolver.observe({ id: 's-del', header: header(dir, 'user', 1) }, start())
    resolver.observe({ id: 's-cwdless', header: header(undefined, 'user') }, start())
    expect(resolver.activeWorkspaces().size).toBe(0)
  })
})

describe('workspaceOfSession（0.4.1 Phase 0——live 会话目录解析）', () => {
  it('workingDirectory face 在场 ⇒ 投影值权威；face 缺席 ⇒ 回退 header.cwd（任务公式）', async () => {
    const dir = await scratchDir('dshgit-ws-os-wd-', cleanups)
    const projected = await scratchDir('dshgit-ws-os-proj-', cleanups)
    const session: GitSessionFace = { id: 's-1', header: header(dir, 'user') }
    const withFace = hostStub({
      sessions: new Map([['s-1', session]]),
      workingDirectory: () => projected,
    })
    const resolver = new WorkspaceResolver('', withFace.host)
    await expect(resolver.workspaceOfSession('s-1')).resolves.toBe(await realpath(projected))
    // face 缺席：回退 header.cwd。
    const withoutFace = hostStub({ sessions: new Map([['s-1', session]]) })
    const fallback = new WorkspaceResolver('', withoutFace.host)
    await expect(fallback.workspaceOfSession('s-1')).resolves.toBe(await realpath(dir))
  })

  it('live 缺席 ⇒ git/scope-unavailable（details.sessionId；0.4.1 无持久化回退）', async () => {
    const resolver = new WorkspaceResolver('', hostStub({ sessions: new Map() }).host)
    const error = await resolver.workspaceOfSession('s-missing').then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    const remote = remoteErrorOf(error)
    expect(remote?.code).toBe('git/scope-unavailable')
    expect(remote?.details).toEqual({ sessionId: 's-missing' })
  })

  it('会话目录消失 ⇒ git/scope-unavailable（realpath 失败不回落）', async () => {
    const dir = await scratchDir('dshgit-ws-os-gone-', cleanups)
    const resolver = new WorkspaceResolver('', hostStub({
      sessions: new Map([['s-1', { id: 's-1', header: header(dir, 'user') }]]),
    }).host)
    await rmDir(dir)
    const error = await resolver.workspaceOfSession('s-1').then(
      () => { throw new Error('expected rejection') },
      (cause: unknown) => cause,
    )
    expect(remoteErrorOf(error)?.code).toBe('git/scope-unavailable')
    expect(remoteErrorOf(error)?.details).toEqual({ sessionId: 's-1' })
  })

  it('overrideConfig：Config.workspaceOverride 原样透出（空串 = 自动）', () => {
    expect(new WorkspaceResolver('').overrideConfig).toBe('')
    expect(new WorkspaceResolver('D:/pinned').overrideConfig).toBe('D:/pinned')
  })
})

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
